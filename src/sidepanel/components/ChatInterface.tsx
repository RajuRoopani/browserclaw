import { useState, useRef, useEffect, useCallback } from 'react'
import Message from './Message'
import type { ChatMessage } from './Message'
import type { SidepanelEvent } from '../../types/messages'
import type { ToolResult } from '../../types/tools'

const CONVERSATION_ID = crypto.randomUUID()

export default function ChatInterface() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [isRunning, setIsRunning] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const currentAssistantIdRef = useRef<string | null>(null)

  // Keepalive ping every 20 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      chrome.runtime.sendMessage({ action: 'keepalive' }).catch(() => {})
    }, 20_000)
    return () => clearInterval(interval)
  }, [])

  // Listen for background stream events
  useEffect(() => {
    const listener = (message: { source?: string; event?: SidepanelEvent }) => {
      if (message?.source !== 'background' || !message.event) return
      const event = message.event

      if (event.type === 'text_delta') {
        const delta = event.delta
        setMessages(prev => {
          const last = prev[prev.length - 1]
          if (last?.id === currentAssistantIdRef.current) {
            return [...prev.slice(0, -1), { ...last, text: last.text + delta }]
          }
          // Create new streaming message
          const newId = crypto.randomUUID()
          currentAssistantIdRef.current = newId
          return [...prev, {
            id: newId,
            role: 'assistant',
            text: delta,
            isStreaming: true,
            toolCalls: [],
          }]
        })
      } else if (event.type === 'tool_start') {
        const { toolName, input: toolInput } = event
        setMessages(prev => {
          // Find or create the current assistant message
          const last = prev[prev.length - 1]
          if (last?.id === currentAssistantIdRef.current) {
            return [...prev.slice(0, -1), {
              ...last,
              toolCalls: [
                ...(last.toolCalls ?? []),
                { name: toolName, input: toolInput, status: 'running' as const },
              ],
            }]
          }
          // Create assistant message with tool call
          const newId = crypto.randomUUID()
          currentAssistantIdRef.current = newId
          return [...prev, {
            id: newId,
            role: 'assistant',
            text: '',
            isStreaming: true,
            toolCalls: [{ name: toolName, input: toolInput, status: 'running' as const }],
          }]
        })
      } else if (event.type === 'tool_done') {
        const { toolName, result } = event
        setMessages(prev => {
          const last = prev[prev.length - 1]
          if (last?.id !== currentAssistantIdRef.current) return prev

          const updatedToolCalls = (last.toolCalls ?? []).map(tc =>
            tc.name === toolName && tc.status === 'running'
              ? { ...tc, result, status: result.status }
              : tc
          )

          // Handle screenshot
          let screenshotUrl = last.screenshotUrl
          if (toolName === 'take_screenshot' && result.status === 'done') {
            const output = result.output as { dataUrl?: string }
            if (output?.dataUrl) screenshotUrl = output.dataUrl
          }

          return [...prev.slice(0, -1), {
            ...last,
            toolCalls: updatedToolCalls,
            screenshotUrl,
          }]
        })
      } else if (event.type === 'agent_done') {
        setIsRunning(false)
        setMessages(prev => {
          const last = prev[prev.length - 1]
          if (last?.id === currentAssistantIdRef.current) {
            return [...prev.slice(0, -1), { ...last, isStreaming: false }]
          }
          return prev
        })
        currentAssistantIdRef.current = null
      } else if (event.type === 'agent_error') {
        setIsRunning(false)
        currentAssistantIdRef.current = null
        const errId = crypto.randomUUID()
        setMessages(prev => [
          ...prev,
          {
            id: errId,
            role: 'assistant',
            text: `⚠️ Error: ${event.error}`,
            isStreaming: false,
          },
        ])
      }
    }

    chrome.runtime.onMessage.addListener(listener)
    return () => chrome.runtime.onMessage.removeListener(listener)
  }, [])

  // Auto-scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const sendMessage = useCallback(() => {
    const text = input.trim()
    if (!text || isRunning) return

    const userMsgId = crypto.randomUUID()
    setMessages(prev => [...prev, {
      id: userMsgId,
      role: 'user',
      text,
    }])
    setInput('')
    setIsRunning(true)
    currentAssistantIdRef.current = null

    chrome.runtime.sendMessage({
      action: 'user_turn',
      text,
      conversationId: CONVERSATION_ID,
    })

    // Resize textarea back
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }
  }, [input, isRunning])

  const stopAgent = () => {
    chrome.runtime.sendMessage({
      action: 'stop_agent',
      conversationId: CONVERSATION_ID,
    })
    setIsRunning(false)
    setMessages(prev => {
      const last = prev[prev.length - 1]
      if (last?.isStreaming) {
        return [...prev.slice(0, -1), { ...last, isStreaming: false }]
      }
      return prev
    })
    currentAssistantIdRef.current = null
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      sendMessage()
    }
  }

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value)
    // Auto-resize
    e.target.style.height = 'auto'
    e.target.style.height = Math.min(e.target.scrollHeight, 160) + 'px'
  }

  const isEmpty = messages.length === 0

  return (
    <div className="flex flex-col h-full">
      {/* Message list */}
      <div className="flex-1 overflow-y-auto px-3 py-3">
        {isEmpty && (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
            <span className="text-5xl">🦀</span>
            <h3 className="text-slate-300 font-semibold">BrowserClaw</h3>
            <p className="text-slate-500 text-sm max-w-[200px]">
              Your AI browser agent. Ask me to navigate, read pages, click things, or take screenshots.
            </p>
            <div className="grid grid-cols-1 gap-1.5 w-full max-w-[240px]">
              {[
                'What tabs do I have open?',
                'Navigate to github.com',
                'Read this page and summarize it',
                'Take a screenshot',
              ].map(s => (
                <button
                  key={s}
                  onClick={() => { setInput(s) ; textareaRef.current?.focus() }}
                  className="text-left px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition-colors border border-slate-700"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map(msg => (
          <Message key={msg.id} message={msg} />
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* Input area */}
      <div className="flex-shrink-0 border-t border-slate-700 px-3 py-2.5">
        <div className="flex items-end gap-2">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={handleInput}
            onKeyDown={handleKeyDown}
            placeholder="Ask BrowserClaw to do something..."
            rows={1}
            className="flex-1 bg-slate-800 border border-slate-600 rounded-xl px-3 py-2 text-sm text-slate-100 placeholder-slate-500 resize-none focus:outline-none focus:border-sky-500 transition-colors min-h-[40px]"
            disabled={isRunning}
          />

          {isRunning ? (
            <button
              onClick={stopAgent}
              className="flex-shrink-0 w-9 h-9 bg-red-600 hover:bg-red-500 rounded-xl flex items-center justify-center transition-colors"
              title="Stop"
            >
              <span className="text-white text-sm">■</span>
            </button>
          ) : (
            <button
              onClick={sendMessage}
              disabled={!input.trim()}
              className="flex-shrink-0 w-9 h-9 bg-sky-600 hover:bg-sky-500 disabled:opacity-40 disabled:cursor-not-allowed rounded-xl flex items-center justify-center transition-colors"
              title="Send (⌘↵)"
            >
              <span className="text-white text-sm">↑</span>
            </button>
          )}
        </div>
        <p className="text-[10px] text-slate-600 mt-1 text-center">
          ⌘↵ to send
        </p>
      </div>
    </div>
  )
}
