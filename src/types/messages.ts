import type { ToolResult } from './tools'

// Chrome extension message types (background ↔ content ↔ sidepanel)

export type ContentAction =
  | 'read_page'
  | 'click_element'
  | 'type_text'
  | 'scroll_page'
  | 'run_js'

export interface ContentMessage {
  action: ContentAction
  payload: Record<string, unknown>
}

export interface ContentResponse {
  success: boolean
  result?: unknown
  error?: string
}

// Messages from background → sidepanel (stream events)
export type SidepanelEvent =
  | { type: 'text_delta'; delta: string }
  | { type: 'tool_start'; toolName: string; input: unknown }
  | { type: 'tool_done'; toolName: string; result: ToolResult }
  | { type: 'agent_done' }
  | { type: 'agent_error'; error: string }

// Messages from sidepanel → background
export interface UserTurnMessage {
  action: 'user_turn'
  text: string
  conversationId: string
}

export interface StopAgentMessage {
  action: 'stop_agent'
  conversationId: string
}

export interface KeepaliveMessage {
  action: 'keepalive'
}

export type BackgroundMessage =
  | UserTurnMessage
  | StopAgentMessage
  | KeepaliveMessage
