export interface ToolDefinition {
  name: string
  description: string
  input_schema: {
    type: 'object'
    properties: Record<string, {
      type: string
      description: string
      enum?: string[]
    }>
    required?: string[]
  }
}

export interface ToolResult {
  toolName: string
  input: unknown
  output: unknown
  error?: string
  status: 'running' | 'done' | 'error'
}
