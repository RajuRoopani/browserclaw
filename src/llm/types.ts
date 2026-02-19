import type { ToolDefinition } from '../types/tools'

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: MessageContent[]
}

export type MessageContent =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mediaType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' }
  | { type: 'tool_use'; id: string; name: string; input: unknown }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean }

export type StreamEvent =
  | { type: 'text_delta'; delta: string }
  | { type: 'tool_call'; id: string; name: string; input: unknown }
  | { type: 'done' }

export interface LLMResponse {
  stopReason: 'end_turn' | 'tool_use' | 'stop'
  toolCalls: Array<{ id: string; name: string; input: unknown }>
  textContent: string
}

export interface LLMProvider {
  complete(
    messages: ChatMessage[],
    tools: ToolDefinition[],
    onEvent: (event: StreamEvent) => void,
    signal?: AbortSignal
  ): Promise<LLMResponse>
}

export type ProviderName = 'anthropic' | 'openai' | 'github'

export interface LLMSettings {
  provider: ProviderName
  apiKey: string
  model: string
}

export const DEFAULT_MODELS: Record<ProviderName, string[]> = {
  anthropic: ['claude-opus-4-6', 'claude-sonnet-4-6', 'claude-haiku-4-5-20251001'],
  openai: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo'],
  github: ['gpt-4o', 'gpt-4o-mini', 'Meta-Llama-3.1-405B-Instruct', 'Meta-Llama-3.1-70B-Instruct', 'Mistral-large-2407'],
}
