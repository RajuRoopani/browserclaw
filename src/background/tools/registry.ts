import type { ToolDefinition, ToolResult } from '../../types/tools'

export type ToolHandler = (input: Record<string, unknown>) => Promise<unknown>

const handlers = new Map<string, ToolHandler>()
const definitions: ToolDefinition[] = []

export function registerTool(definition: ToolDefinition, handler: ToolHandler) {
  definitions.push(definition)
  handlers.set(definition.name, handler)
}

export function getToolDefinitions(): ToolDefinition[] {
  return definitions
}

export async function executeTool(
  name: string,
  input: Record<string, unknown>
): Promise<ToolResult> {
  const handler = handlers.get(name)
  if (!handler) {
    return {
      toolName: name,
      input,
      output: null,
      error: `Unknown tool: ${name}`,
      status: 'error',
    }
  }

  try {
    const output = await handler(input)
    return { toolName: name, input, output, status: 'done' }
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err)
    return { toolName: name, input, output: null, error, status: 'error' }
  }
}
