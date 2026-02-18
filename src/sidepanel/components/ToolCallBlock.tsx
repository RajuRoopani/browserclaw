import { useState } from 'react'
import type { ToolResult } from '../../types/tools'

interface ToolCall {
  name: string
  input: unknown
  result?: ToolResult
  status: 'running' | 'done' | 'error'
}

interface Props {
  toolCall: ToolCall
}

const TOOL_ICONS: Record<string, string> = {
  read_page: '📄',
  take_screenshot: '📸',
  click_element: '🖱️',
  type_text: '⌨️',
  scroll_page: '↕️',
  navigate: '🧭',
  get_tabs: '📑',
  new_tab: '➕',
  switch_tab: '🔀',
  run_js: '⚡',
  web_fetch: '🌐',
}

export default function ToolCallBlock({ toolCall }: Props) {
  const [expanded, setExpanded] = useState(false)
  const icon = TOOL_ICONS[toolCall.name] ?? '🔧'

  const statusIcon =
    toolCall.status === 'running' ? (
      <span className="animate-spin inline-block">⚡</span>
    ) : toolCall.status === 'error' ? (
      <span className="text-red-400">✗</span>
    ) : (
      <span className="text-green-400">✓</span>
    )

  const inputStr = JSON.stringify(toolCall.input, null, 2)
  const outputStr = toolCall.result
    ? toolCall.result.error
      ? `Error: ${toolCall.result.error}`
      : JSON.stringify(toolCall.result.output, null, 2)
    : null

  return (
    <div className="bg-slate-800 border border-slate-600/50 rounded-lg overflow-hidden text-xs">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center gap-2 px-3 py-2 hover:bg-slate-700/50 transition-colors text-left"
      >
        <span>{icon}</span>
        <span className="font-mono text-sky-300 flex-1">{toolCall.name}</span>
        <span>{statusIcon}</span>
        <span className="text-slate-400">{expanded ? '▲' : '▼'}</span>
      </button>

      {expanded && (
        <div className="border-t border-slate-600/50">
          <div className="px-3 py-2">
            <div className="text-slate-400 text-[10px] uppercase tracking-wider mb-1">Input</div>
            <pre className="text-slate-300 overflow-x-auto whitespace-pre-wrap break-words max-h-32">
              {inputStr}
            </pre>
          </div>

          {outputStr && (
            <div className="px-3 py-2 border-t border-slate-600/30">
              <div className="text-slate-400 text-[10px] uppercase tracking-wider mb-1">Result</div>
              <pre
                className={`overflow-x-auto whitespace-pre-wrap break-words max-h-48 ${
                  toolCall.result?.error ? 'text-red-300' : 'text-green-300'
                }`}
              >
                {outputStr.length > 2000 ? outputStr.slice(0, 2000) + '\n[...truncated]' : outputStr}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
