import { registerTool } from './registry'

async function getActiveTabId(): Promise<number> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.id) throw new Error('No active tab found')
  return tab.id
}

// Attach the debugger, run fn, then always detach — even on error.
async function withDebugger<T>(
  tabId: number,
  fn: (target: chrome.debugger.Debuggee) => Promise<T>
): Promise<T> {
  const target: chrome.debugger.Debuggee = { tabId }
  try {
    await chrome.debugger.attach(target, '1.3')
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    throw new Error(
      msg.includes('already attached')
        ? 'Chrome DevTools is already open on this tab. Close DevTools and try again.'
        : `Could not attach debugger: ${msg}`
    )
  }
  try {
    return await fn(target)
  } finally {
    await chrome.debugger.detach(target).catch(() => { /* already detached */ })
  }
}

// ── get_console_errors ───────────────────────────────────────────────────────

registerTool(
  {
    name: 'get_console_errors',
    description:
      'Capture console errors, warnings, and unhandled JavaScript exceptions from the current tab. ' +
      'Attaches the Chrome debugger for a short window and collects all Log and Runtime events.',
    input_schema: {
      type: 'object',
      properties: {
        duration_ms: {
          type: 'number',
          description: 'How many milliseconds to listen (default: 3000)',
        },
      },
    },
  },
  async (input) => {
    const tabId = await getActiveTabId()
    const duration = (input.duration_ms as number | undefined) ?? 3000

    interface Entry {
      level: string
      source: string
      text: string
      url?: string
      lineNumber?: number
      stackTrace?: string
    }

    const entries: Entry[] = []

    await withDebugger(tabId, async (target) => {
      const onEvent = (
        src: chrome.debugger.Debuggee,
        method: string,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        params: any
      ) => {
        if (src.tabId !== tabId) return

        if (method === 'Log.entryAdded') {
          const e = params.entry
          entries.push({
            level: e.level,
            source: e.source,
            text: e.text,
            url: e.url,
            lineNumber: e.lineNumber,
          })
        } else if (method === 'Runtime.exceptionThrown') {
          const ex = params.exceptionDetails
          entries.push({
            level: 'error',
            source: 'exception',
            text: ex.exception?.description ?? ex.text ?? 'Unknown exception',
            url: ex.url,
            lineNumber: ex.lineNumber,
            stackTrace: ex.stackTrace?.callFrames
              ?.map(
                (f: { functionName: string; url: string; lineNumber: number; columnNumber: number }) =>
                  `  at ${f.functionName || '(anonymous)'} (${f.url}:${f.lineNumber}:${f.columnNumber})`
              )
              .join('\n'),
          })
        }
      }

      chrome.debugger.onEvent.addListener(onEvent)
      try {
        await chrome.debugger.sendCommand(target, 'Log.enable', {})
        await chrome.debugger.sendCommand(target, 'Runtime.enable', {})
        await new Promise(resolve => setTimeout(resolve, duration))
      } finally {
        chrome.debugger.onEvent.removeListener(onEvent)
      }
    })

    const errors = entries.filter(e => e.level === 'error' || e.source === 'exception')
    const warnings = entries.filter(e => e.level === 'warning')

    return {
      total: entries.length,
      errors: errors.length,
      warnings: warnings.length,
      summary:
        errors.length === 0 && warnings.length === 0
          ? 'No errors or warnings detected.'
          : `Found ${errors.length} error(s) and ${warnings.length} warning(s).`,
      entries,
    }
  }
)

// ── get_network_log ──────────────────────────────────────────────────────────

registerTool(
  {
    name: 'get_network_log',
    description:
      'Capture network requests and failures from the current tab. ' +
      'Shows URLs, HTTP status codes, failed requests, and timing. ' +
      'Set reload=true to reload the page first and capture every request from the start.',
    input_schema: {
      type: 'object',
      properties: {
        duration_ms: {
          type: 'number',
          description: 'How many milliseconds to capture (default: 5000)',
        },
        reload: {
          type: 'boolean',
          description: 'Reload the page before capturing to see all requests from page load (default: false)',
        },
        failures_only: {
          type: 'boolean',
          description: 'Only return failed or errored requests (default: false)',
        },
      },
    },
  },
  async (input) => {
    const tabId = await getActiveTabId()
    const duration = (input.duration_ms as number | undefined) ?? 5000
    const reload = (input.reload as boolean | undefined) ?? false
    const failuresOnly = (input.failures_only as boolean | undefined) ?? false

    interface NetEntry {
      requestId: string
      url: string
      method: string
      type?: string
      status?: number
      mimeType?: string
      timing_ms?: number
      failed: boolean
      errorText?: string
    }

    const requests = new Map<string, NetEntry>()

    await withDebugger(tabId, async (target) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const onEvent = (src: chrome.debugger.Debuggee, method: string, params: any) => {
        if (src.tabId !== tabId) return

        if (method === 'Network.requestWillBeSent') {
          requests.set(params.requestId, {
            requestId: params.requestId,
            url: params.request.url,
            method: params.request.method,
            type: params.type,
            failed: false,
          })
        } else if (method === 'Network.responseReceived') {
          const entry = requests.get(params.requestId)
          if (entry) {
            entry.status = params.response.status
            entry.mimeType = params.response.mimeType
            if (params.response.timing) {
              entry.timing_ms = Math.round(params.response.timing.receiveHeadersEnd)
            }
          }
        } else if (method === 'Network.loadingFailed') {
          const entry = requests.get(params.requestId)
          if (entry) {
            entry.failed = true
            entry.errorText = params.errorText
          }
        }
      }

      chrome.debugger.onEvent.addListener(onEvent)
      try {
        await chrome.debugger.sendCommand(target, 'Network.enable', {})

        if (reload) {
          // Wait for page load complete or duration, whichever comes first
          await new Promise<void>(resolve => {
            const fallback = setTimeout(resolve, duration)
            const onUpdated = (changedTabId: number, info: chrome.tabs.TabChangeInfo) => {
              if (changedTabId === tabId && info.status === 'complete') {
                chrome.tabs.onUpdated.removeListener(onUpdated)
                clearTimeout(fallback)
                resolve()
              }
            }
            chrome.tabs.onUpdated.addListener(onUpdated)
            chrome.tabs.reload(tabId)
          })
        } else {
          await new Promise(resolve => setTimeout(resolve, duration))
        }
      } finally {
        chrome.debugger.onEvent.removeListener(onEvent)
      }
    })

    const all = Array.from(requests.values())
    const failed = all.filter(r => r.failed || (r.status !== undefined && r.status >= 400))
    const displayed = failuresOnly ? failed : all

    return {
      total: all.length,
      failed: failed.length,
      summary:
        failed.length === 0
          ? `All ${all.length} requests succeeded.`
          : `${failed.length} of ${all.length} requests failed or returned errors.`,
      requests: displayed.map(r => ({
        method: r.method,
        url: r.url,
        status: r.status ?? 'pending',
        type: r.type,
        timing_ms: r.timing_ms,
        failed: r.failed,
        error: r.errorText,
      })),
    }
  }
)
