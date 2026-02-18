import Anthropic from '@anthropic-ai/sdk'
import type { LLMProvider, ChatMessage, LLMResponse, StreamEvent } from './types'
import type { ToolDefinition } from '../types/tools'

export class AnthropicProvider implements LLMProvider {
  private client: Anthropic

  constructor(apiKey: string, private model: string) {
    this.client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true })
  }

  async complete(
    messages: ChatMessage[],
    tools: ToolDefinition[],
    onEvent: (event: StreamEvent) => void,
    signal?: AbortSignal
  ): Promise<LLMResponse> {
    const anthropicMessages = messages.map(this.convertMessage)

    const stream = await this.client.messages.stream(
      {
        model: this.model,
        max_tokens: 8192,
        messages: anthropicMessages,
        tools: tools.map(t => ({
          name: t.name,
          description: t.description,
          input_schema: t.input_schema,
        })),
      },
      { signal }
    )

    let textContent = ''
    const toolCalls: LLMResponse['toolCalls'] = []

    for await (const event of stream) {
      if (event.type === 'content_block_delta') {
        if (event.delta.type === 'text_delta') {
          textContent += event.delta.text
          onEvent({ type: 'text_delta', delta: event.delta.text })
        } else if (event.delta.type === 'input_json_delta') {
          // Tool input streaming — handled at block stop
        }
      } else if (event.type === 'content_block_stop') {
        // Nothing to do here; tool calls collected at message_stop
      }
    }

    const finalMessage = await stream.finalMessage()

    for (const block of finalMessage.content) {
      if (block.type === 'tool_use') {
        const tc = { id: block.id, name: block.name, input: block.input }
        toolCalls.push(tc)
        onEvent({ type: 'tool_call', id: block.id, name: block.name, input: block.input })
      }
    }

    onEvent({ type: 'done' })

    const stopReason =
      finalMessage.stop_reason === 'tool_use' ? 'tool_use'
      : finalMessage.stop_reason === 'end_turn' ? 'end_turn'
      : 'stop'

    return { stopReason, toolCalls, textContent }
  }

  private convertMessage(msg: ChatMessage): Anthropic.MessageParam {
    const content: Anthropic.ContentBlockParam[] = []

    for (const part of msg.content) {
      if (part.type === 'text') {
        content.push({ type: 'text', text: part.text })
      } else if (part.type === 'image') {
        content.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: part.mediaType,
            data: part.data.replace(/^data:[^;]+;base64,/, ''),
          },
        })
      } else if (part.type === 'tool_use') {
        content.push({
          type: 'tool_use',
          id: part.id,
          name: part.name,
          input: part.input as Record<string, unknown>,
        })
      } else if (part.type === 'tool_result') {
        content.push({
          type: 'tool_result',
          tool_use_id: part.tool_use_id,
          content: part.content,
          is_error: part.is_error,
        })
      }
    }

    return { role: msg.role, content }
  }
}
