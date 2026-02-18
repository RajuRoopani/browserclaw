import OpenAI from 'openai'
import type { LLMProvider, ChatMessage, LLMResponse, StreamEvent } from './types'
import type { ToolDefinition } from '../types/tools'

export class OpenAIProvider implements LLMProvider {
  private client: OpenAI

  constructor(apiKey: string, private model: string) {
    this.client = new OpenAI({ apiKey, dangerouslyAllowBrowser: true })
  }

  async complete(
    messages: ChatMessage[],
    tools: ToolDefinition[],
    onEvent: (event: StreamEvent) => void,
    signal?: AbortSignal
  ): Promise<LLMResponse> {
    const openaiMessages = messages.map(this.convertMessage)

    const stream = await this.client.chat.completions.create(
      {
        model: this.model,
        messages: openaiMessages,
        tools: tools.map(t => ({
          type: 'function' as const,
          function: {
            name: t.name,
            description: t.description,
            parameters: t.input_schema,
          },
        })),
        stream: true,
      },
      { signal }
    )

    let textContent = ''
    const toolCallAccumulator: Record<number, { id: string; name: string; args: string }> = {}

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta
      if (!delta) continue

      if (delta.content) {
        textContent += delta.content
        onEvent({ type: 'text_delta', delta: delta.content })
      }

      if (delta.tool_calls) {
        for (const tc of delta.tool_calls) {
          const idx = tc.index
          if (!toolCallAccumulator[idx]) {
            toolCallAccumulator[idx] = { id: tc.id ?? '', name: tc.function?.name ?? '', args: '' }
          }
          if (tc.id) toolCallAccumulator[idx].id = tc.id
          if (tc.function?.name) toolCallAccumulator[idx].name = tc.function.name
          if (tc.function?.arguments) toolCallAccumulator[idx].args += tc.function.arguments
        }
      }
    }

    const toolCalls: LLMResponse['toolCalls'] = []

    for (const tc of Object.values(toolCallAccumulator)) {
      let input: unknown = {}
      try {
        input = JSON.parse(tc.args)
      } catch {
        input = { raw: tc.args }
      }
      toolCalls.push({ id: tc.id, name: tc.name, input })
      onEvent({ type: 'tool_call', id: tc.id, name: tc.name, input })
    }

    onEvent({ type: 'done' })

    const stopReason = toolCalls.length > 0 ? 'tool_use' : 'end_turn'
    return { stopReason, toolCalls, textContent }
  }

  private convertMessage(msg: ChatMessage): OpenAI.Chat.ChatCompletionMessageParam {
    if (msg.role === 'user') {
      const content: OpenAI.Chat.ChatCompletionContentPart[] = []

      // Collect tool results and text/images
      const toolResults: Array<{ tool_use_id: string; content: string; is_error?: boolean }> = []

      for (const part of msg.content) {
        if (part.type === 'text') {
          content.push({ type: 'text', text: part.text })
        } else if (part.type === 'image') {
          content.push({
            type: 'image_url',
            image_url: { url: `data:${part.mediaType};base64,${part.data}` },
          })
        } else if (part.type === 'tool_result') {
          toolResults.push(part)
        }
      }

      // If we have tool results, return them as tool messages separately
      // OpenAI requires tool results as separate messages; we handle this by
      // including them as text if mixed, or returning the first tool result format
      if (toolResults.length > 0 && content.length === 0) {
        // Pure tool result message — return as tool role
        return {
          role: 'tool',
          tool_call_id: toolResults[0].tool_use_id,
          content: toolResults[0].content,
        } as OpenAI.Chat.ChatCompletionToolMessageParam
      }

      if (content.length === 1 && content[0].type === 'text') {
        return { role: 'user', content: (content[0] as OpenAI.Chat.ChatCompletionContentPartText).text }
      }

      return { role: 'user', content }
    } else {
      // assistant
      const toolCalls: OpenAI.Chat.ChatCompletionMessageToolCall[] = []
      let text = ''

      for (const part of msg.content) {
        if (part.type === 'text') {
          text += part.text
        } else if (part.type === 'tool_use') {
          toolCalls.push({
            id: part.id,
            type: 'function',
            function: {
              name: part.name,
              arguments: JSON.stringify(part.input),
            },
          })
        }
      }

      return {
        role: 'assistant',
        content: text || null,
        tool_calls: toolCalls.length > 0 ? toolCalls : undefined,
      }
    }
  }
}
