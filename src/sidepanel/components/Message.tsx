import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import ToolCallBlock from './ToolCallBlock'
import type { ToolResult } from '../../types/tools'

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  isStreaming?: boolean
  toolCalls?: Array<{
    name: string
    input: unknown
    result?: ToolResult
    status: 'running' | 'done' | 'error'
  }>
  screenshotUrl?: string
}

interface Props {
  message: ChatMessage
}

export default function Message({ message }: Props) {
  const isUser = message.role === 'user'

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-3`}>
      {!isUser && (
        <div className="flex-shrink-0 w-7 h-7 rounded-full bg-sky-500 flex items-center justify-center text-sm mr-2 mt-0.5">
          🦀
        </div>
      )}

      <div className={`max-w-[85%] ${isUser ? 'order-first' : ''}`}>
        {/* Tool call blocks */}
        {message.toolCalls && message.toolCalls.length > 0 && (
          <div className="mb-2 space-y-1">
            {message.toolCalls.map((tc, i) => (
              <ToolCallBlock key={i} toolCall={tc} />
            ))}
          </div>
        )}

        {/* Text content */}
        {(message.text || message.isStreaming) && (
          <div
            className={`rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
              isUser
                ? 'bg-sky-600 text-white rounded-tr-sm'
                : 'bg-slate-700/60 text-slate-100 rounded-tl-sm'
            } ${message.isStreaming && !message.text ? 'cursor-blink' : ''}`}
          >
            {isUser ? (
              <p className="whitespace-pre-wrap">{message.text}</p>
            ) : (
              <div className={`prose prose-sm prose-invert max-w-none ${message.isStreaming ? 'cursor-blink' : ''}`}>
                {message.text ? (
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {message.text}
                  </ReactMarkdown>
                ) : (
                  <span className="text-slate-400 italic">Thinking...</span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Screenshot */}
        {message.screenshotUrl && (
          <div className="mt-2">
            <img
              src={message.screenshotUrl}
              alt="Screenshot"
              className="rounded-lg border border-slate-600 max-w-full"
            />
          </div>
        )}
      </div>

      {isUser && (
        <div className="flex-shrink-0 w-7 h-7 rounded-full bg-violet-500 flex items-center justify-center text-xs ml-2 mt-0.5 font-bold">
          U
        </div>
      )}
    </div>
  )
}
