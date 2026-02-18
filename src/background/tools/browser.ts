import { registerTool } from './registry'
import type { ContentMessage, ContentResponse } from '../../types/messages'

async function getActiveTabId(): Promise<number> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.id) throw new Error('No active tab found')
  return tab.id
}

async function sendToContent(
  tabId: number,
  message: ContentMessage
): Promise<ContentResponse> {
  return chrome.tabs.sendMessage(tabId, message)
}

// ── read_page ────────────────────────────────────────────────────────────────
registerTool(
  {
    name: 'read_page',
    description: 'Read the current page content as accessibility text. Returns the page title, URL, and main text content.',
    input_schema: {
      type: 'object',
      properties: {},
    },
  },
  async () => {
    const tabId = await getActiveTabId()
    const response = await sendToContent(tabId, { action: 'read_page', payload: {} })
    if (!response.success) throw new Error(response.error ?? 'Failed to read page')
    return response.result
  }
)

// ── take_screenshot ──────────────────────────────────────────────────────────
registerTool(
  {
    name: 'take_screenshot',
    description: 'Capture a screenshot of the current visible tab viewport.',
    input_schema: {
      type: 'object',
      properties: {},
    },
  },
  async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    const windowId = tab?.windowId
    const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' })
    return { type: 'screenshot', dataUrl }
  }
)

// ── click_element ────────────────────────────────────────────────────────────
registerTool(
  {
    name: 'click_element',
    description: 'Click an element on the page identified by a CSS selector.',
    input_schema: {
      type: 'object',
      properties: {
        selector: {
          type: 'string',
          description: 'CSS selector for the element to click',
        },
      },
      required: ['selector'],
    },
  },
  async (input) => {
    const tabId = await getActiveTabId()
    const response = await sendToContent(tabId, {
      action: 'click_element',
      payload: { selector: input.selector },
    })
    if (!response.success) throw new Error(response.error ?? 'Click failed')
    return response.result
  }
)

// ── type_text ────────────────────────────────────────────────────────────────
registerTool(
  {
    name: 'type_text',
    description: 'Type text into an input element on the page.',
    input_schema: {
      type: 'object',
      properties: {
        selector: {
          type: 'string',
          description: 'CSS selector for the input element (optional, uses focused element if omitted)',
        },
        text: {
          type: 'string',
          description: 'Text to type',
        },
        clearFirst: {
          type: 'string',
          description: 'Set to "true" to clear the field before typing',
        },
      },
      required: ['text'],
    },
  },
  async (input) => {
    const tabId = await getActiveTabId()
    const response = await sendToContent(tabId, {
      action: 'type_text',
      payload: input,
    })
    if (!response.success) throw new Error(response.error ?? 'Type failed')
    return response.result
  }
)

// ── scroll_page ──────────────────────────────────────────────────────────────
registerTool(
  {
    name: 'scroll_page',
    description: 'Scroll the page to a position or element.',
    input_schema: {
      type: 'object',
      properties: {
        selector: {
          type: 'string',
          description: 'CSS selector of element to scroll into view (optional)',
        },
        x: {
          type: 'string',
          description: 'Horizontal scroll position in pixels (optional)',
        },
        y: {
          type: 'string',
          description: 'Vertical scroll position in pixels (optional)',
        },
      },
    },
  },
  async (input) => {
    const tabId = await getActiveTabId()
    const response = await sendToContent(tabId, {
      action: 'scroll_page',
      payload: input,
    })
    if (!response.success) throw new Error(response.error ?? 'Scroll failed')
    return response.result
  }
)

// ── navigate ─────────────────────────────────────────────────────────────────
registerTool(
  {
    name: 'navigate',
    description: 'Navigate the current tab to a URL.',
    input_schema: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          description: 'The URL to navigate to',
        },
      },
      required: ['url'],
    },
  },
  async (input) => {
    const tabId = await getActiveTabId()
    await chrome.tabs.update(tabId, { url: input.url as string })
    // Wait briefly for navigation to start
    await new Promise(r => setTimeout(r, 500))
    return { navigated: true, url: input.url }
  }
)

// ── get_tabs ──────────────────────────────────────────────────────────────────
registerTool(
  {
    name: 'get_tabs',
    description: 'List all currently open browser tabs with their title, URL, and ID.',
    input_schema: {
      type: 'object',
      properties: {},
    },
  },
  async () => {
    const tabs = await chrome.tabs.query({})
    return tabs.map(t => ({
      id: t.id,
      title: t.title,
      url: t.url,
      active: t.active,
      windowId: t.windowId,
    }))
  }
)

// ── new_tab ───────────────────────────────────────────────────────────────────
registerTool(
  {
    name: 'new_tab',
    description: 'Open a URL in a new browser tab.',
    input_schema: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          description: 'The URL to open in a new tab',
        },
      },
      required: ['url'],
    },
  },
  async (input) => {
    const tab = await chrome.tabs.create({ url: input.url as string })
    return { tabId: tab.id, url: input.url }
  }
)

// ── switch_tab ────────────────────────────────────────────────────────────────
registerTool(
  {
    name: 'switch_tab',
    description: 'Switch focus to a tab by its ID.',
    input_schema: {
      type: 'object',
      properties: {
        tabId: {
          type: 'string',
          description: 'The ID of the tab to switch to',
        },
      },
      required: ['tabId'],
    },
  },
  async (input) => {
    const tabId = parseInt(String(input.tabId), 10)
    await chrome.tabs.update(tabId, { active: true })
    return { switched: true, tabId }
  }
)

// ── run_js ────────────────────────────────────────────────────────────────────
registerTool(
  {
    name: 'run_js',
    description: 'Execute JavaScript code in the context of the current page and return the result.',
    input_schema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: 'JavaScript code to execute',
        },
      },
      required: ['code'],
    },
  },
  async (input) => {
    const tabId = await getActiveTabId()
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: (code: string) => {
        try {
          // Using Function constructor intentionally for run_js tool
          // biome-ignore lint: intentional dynamic code execution
          const fn = new Function(`return (${code})`)
          const result = fn()
          return { success: true, result: typeof result === 'object' ? JSON.stringify(result) : String(result) }
        } catch (e) {
          return { success: false, error: String(e) }
        }
      },
      args: [input.code as string],
    })
    const result = results[0]?.result
    if (result && !result.success) throw new Error(result.error)
    return result?.result
  }
)
