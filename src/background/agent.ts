import { AnthropicProvider } from '../llm/anthropic'
import { OpenAIProvider } from '../llm/openai'
import { GithubProvider } from '../llm/github'
import type { LLMProvider, ChatMessage } from '../llm/types'
import type { LLMSettings } from '../llm/types'
import { getToolDefinitions, executeTool } from './tools/registry'
import type { SidepanelEvent } from '../types/messages'

// Import tool registrations (side effects)
import './tools/browser'
import './tools/web'
import './tools/github'
import './tools/devtools'

type StopCallback = () => void

const abortControllers = new Map<string, AbortController>()

function buildProvider(settings: LLMSettings): LLMProvider {
  if (settings.provider === 'anthropic') return new AnthropicProvider(settings.apiKey, settings.model)
  if (settings.provider === 'github') return new GithubProvider(settings.apiKey, settings.model)
  return new OpenAIProvider(settings.apiKey, settings.model)
}

function sendToSidepanel(event: SidepanelEvent) {
  chrome.runtime.sendMessage({ source: 'background', event }).catch(() => {
    // Sidepanel may not be open — ignore
  })
}

function parseGithubContext(url?: string): string | null {
  if (!url) return null
  const m = url.match(/github\.com\/([^/]+)\/([^/?#]+)/)
  if (!m) return null
  const [, owner, repo] = m
  const prMatch = url.match(/\/pull\/(\d+)/)
  const issueMatch = url.match(/\/issues\/(\d+)/)
  const blobMatch = url.match(/\/blob\/[^/]+\/(.+)/)
  let ctx = `Active GitHub repo: ${owner}/${repo}`
  if (prMatch) ctx += ` — PR #${prMatch[1]}`
  else if (issueMatch) ctx += ` — Issue #${issueMatch[1]}`
  else if (blobMatch) ctx += ` — file: ${blobMatch[1]}`
  return ctx
}

export async function runAgent(
  userText: string,
  history: ChatMessage[],
  settings: LLMSettings,
  conversationId: string,
  tabUrl?: string
): Promise<ChatMessage[]> {
  const controller = new AbortController()
  abortControllers.set(conversationId, controller)

  const provider = buildProvider(settings)
  const tools = getToolDefinitions()

  // Append user turn
  const messages: ChatMessage[] = [
    ...history,
    {
      role: 'user',
      content: [{ type: 'text', text: userText }],
    },
  ]

  const githubContext = parseGithubContext(tabUrl)

  const SYSTEM_PROMPT = `You are BrowserClaw, an AI agent running inside a Chrome browser extension. You have full access to the user's browser through a set of tools.

Be concise and action-oriented. When the user asks you to do something in the browser, use the appropriate tools. Always tell the user what you're doing before doing it.

Available tools:
- read_page: Read the current page content
- take_screenshot: Capture the current viewport
- click_element: Click an element by CSS selector
- type_text: Type text into an input field
- scroll_page: Scroll the page
- navigate: Go to a URL
- get_tabs: List all open tabs
- new_tab: Open a new tab
- switch_tab: Switch to a tab
- run_js: Execute JavaScript in the page
- web_fetch: Fetch a URL (bypasses CORS)
- github_get_repo: Get repository info (stars, language, topics)
- github_list_issues: List issues in a repo
- github_get_issue: Get issue details and comments
- github_create_issue: Create a new issue
- github_add_comment: Add a comment to an issue or PR
- github_list_prs: List pull requests
- github_get_pr: Get PR details and changed files
- github_create_pr: Create a new pull request
- github_get_file: Read a file from a repo
- github_search_code: Search code within a repo
- get_console_errors: Capture console errors, warnings, and JS exceptions from the current tab (uses Chrome debugger)
- get_network_log: Capture network requests and failures from the current tab; set reload=true to see every request from page load${githubContext ? `\n\n## Current GitHub Context\n${githubContext}\nUse github_* tools to interact with this repository.` : ''}`

  try {
    let continueLoop = true
    let iterations = 0
    const MAX_ITERATIONS = 20

    while (continueLoop) {
      if (controller.signal.aborted) break
      if (++iterations > MAX_ITERATIONS) {
        sendToSidepanel({ type: 'agent_error', error: 'Agent stopped after 20 iterations to prevent a runaway loop.' })
        break
      }

      const llmMessages: ChatMessage[] = messages

      // Inject system as first user message for providers that need it
      const withSystem: ChatMessage[] = [
        { role: 'user', content: [{ type: 'text', text: SYSTEM_PROMPT }] },
        { role: 'assistant', content: [{ type: 'text', text: 'Understood! I am BrowserClaw, ready to help you navigate and interact with the web.' }] },
        ...llmMessages,
      ]

      const response = await provider.complete(
        withSystem,
        tools,
        (event) => {
          if (event.type === 'text_delta') {
            sendToSidepanel({ type: 'text_delta', delta: event.delta })
          }
        },
        controller.signal
      )

      // Build assistant message from response
      const assistantContent: ChatMessage['content'] = []
      if (response.textContent) {
        assistantContent.push({ type: 'text', text: response.textContent })
      }
      for (const tc of response.toolCalls) {
        assistantContent.push({
          type: 'tool_use',
          id: tc.id,
          name: tc.name,
          input: tc.input,
        })
      }
      messages.push({ role: 'assistant', content: assistantContent })

      if (response.stopReason !== 'tool_use' || response.toolCalls.length === 0) {
        continueLoop = false
        break
      }

      // Execute each tool
      const toolResultContent: ChatMessage['content'] = []

      for (const tc of response.toolCalls) {
        sendToSidepanel({
          type: 'tool_start',
          toolName: tc.name,
          input: tc.input,
        })

        const result = await executeTool(tc.name, tc.input as Record<string, unknown>)

        sendToSidepanel({
          type: 'tool_done',
          toolName: tc.name,
          result,
        })

        // Handle screenshot specially — include image in next message
        if (result.status === 'done' && tc.name === 'take_screenshot') {
          const output = result.output as { dataUrl: string }
          const base64 = output.dataUrl.replace(/^data:image\/png;base64,/, '')
          toolResultContent.push({
            type: 'tool_result',
            tool_use_id: tc.id,
            content: '[Screenshot captured — see image in conversation]',
          })
          // Add image as next user message content (Anthropic style)
          messages.push({
            role: 'user',
            content: [
              ...toolResultContent,
              { type: 'image', data: base64, mediaType: 'image/png' },
            ],
          })
          toolResultContent.length = 0
          break
        } else {
          const content = result.error
            ? `Error: ${result.error}`
            : JSON.stringify(result.output, null, 2)

          toolResultContent.push({
            type: 'tool_result',
            tool_use_id: tc.id,
            content,
            is_error: result.status === 'error',
          })
        }
      }

      if (toolResultContent.length > 0) {
        messages.push({ role: 'user', content: toolResultContent })
      }
    }

    sendToSidepanel({ type: 'agent_done' })
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      sendToSidepanel({ type: 'agent_done' })
    } else {
      const error = err instanceof Error ? err.message : String(err)
      sendToSidepanel({ type: 'agent_error', error })
    }
  } finally {
    abortControllers.delete(conversationId)
  }

  return messages
}

export function stopAgent(conversationId: string) {
  abortControllers.get(conversationId)?.abort()
  abortControllers.delete(conversationId)
}
