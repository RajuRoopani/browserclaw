import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock the openai SDK so no network/key validation happens
vi.mock('openai', () => {
  return {
    default: class {
      constructor() {}
    },
  }
})

import { OpenAIProvider } from './openai'
import type { ChatMessage } from './types'

// Access the private convertMessage method via casting
function convert(msgs: ChatMessage[]) {
  const provider = new OpenAIProvider('test-key', 'gpt-4o')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return msgs.flatMap((m) => (provider as any).convertMessage(m))
}

describe('OpenAIProvider.convertMessage — multi-tool turn', () => {
  it('emits one tool message per tool result (not just the first)', () => {
    const msgs: ChatMessage[] = [
      // Assistant calls two tools
      {
        role: 'assistant',
        content: [
          { type: 'tool_use', id: 'call_A', name: 'read_page', input: {} },
          { type: 'tool_use', id: 'call_B', name: 'get_tabs', input: {} },
        ],
      },
      // Agent bundles both results into one user message
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'call_A', content: 'page content' },
          { type: 'tool_result', tool_use_id: 'call_B', content: '[{"id":1}]' },
        ],
      },
    ]

    const openaiMsgs = convert(msgs)

    // Should produce: 1 assistant msg + 2 tool msgs (not 1+1)
    expect(openaiMsgs).toHaveLength(3)

    const [assistantMsg, toolMsg1, toolMsg2] = openaiMsgs

    expect(assistantMsg.role).toBe('assistant')

    expect(toolMsg1.role).toBe('tool')
    expect((toolMsg1 as any).tool_call_id).toBe('call_A')
    expect((toolMsg1 as any).content).toBe('page content')

    expect(toolMsg2.role).toBe('tool')
    expect((toolMsg2 as any).tool_call_id).toBe('call_B')
    expect((toolMsg2 as any).content).toBe('[{"id":1}]')
  })

  it('single tool result still works', () => {
    const msgs: ChatMessage[] = [
      {
        role: 'assistant',
        content: [{ type: 'tool_use', id: 'call_X', name: 'read_page', input: {} }],
      },
      {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: 'call_X', content: 'hello' }],
      },
    ]

    const openaiMsgs = convert(msgs)

    expect(openaiMsgs).toHaveLength(2)
    expect(openaiMsgs[1].role).toBe('tool')
    expect((openaiMsgs[1] as any).tool_call_id).toBe('call_X')
  })

  it('assistant tool_calls are serialised correctly', () => {
    const msgs: ChatMessage[] = [
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'Let me check that.' },
          { type: 'tool_use', id: 'call_C', name: 'navigate', input: { url: 'https://example.com' } },
        ],
      },
    ]

    const [assistantMsg] = convert(msgs)

    expect(assistantMsg.role).toBe('assistant')
    const tc = (assistantMsg as any).tool_calls[0]
    expect(tc.id).toBe('call_C')
    expect(tc.function.name).toBe('navigate')
    expect(JSON.parse(tc.function.arguments)).toEqual({ url: 'https://example.com' })
  })

  it('plain user text message is preserved', () => {
    const msgs: ChatMessage[] = [
      { role: 'user', content: [{ type: 'text', text: 'What is 2+2?' }] },
    ]

    const [userMsg] = convert(msgs)

    expect(userMsg.role).toBe('user')
    expect((userMsg as any).content).toBe('What is 2+2?')
  })
})
