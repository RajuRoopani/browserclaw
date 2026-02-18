import './keepalive'
import { runAgent, stopAgent } from './agent'
import type { ChatMessage, LLMSettings } from '../llm/types'
import type { BackgroundMessage } from '../types/messages'

// Persist conversation history per conversationId
const conversationHistory = new Map<string, ChatMessage[]>()

// Open side panel when extension icon is clicked
chrome.action.onClicked.addListener((tab) => {
  if (tab.windowId) {
    chrome.sidePanel.open({ windowId: tab.windowId })
  }
})

// Message router
chrome.runtime.onMessage.addListener(
  (message: BackgroundMessage, _sender, sendResponse) => {
    if (!message?.action) return false

    if (message.action === 'keepalive') {
      sendResponse({ pong: true })
      return true
    }

    if (message.action === 'user_turn') {
      const { text, conversationId } = message

      chrome.storage.local.get(['llmSettings'], async (result) => {
        const settings = result.llmSettings as LLMSettings | undefined

        if (!settings?.apiKey) {
          chrome.runtime.sendMessage({
            source: 'background',
            event: {
              type: 'agent_error',
              error: 'No API key configured. Please open Settings and add your API key.',
            },
          }).catch(() => {})
          return
        }

        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
        const tabUrl = activeTab?.url

        const history = conversationHistory.get(conversationId) ?? []
        const updatedHistory = await runAgent(text, history, settings, conversationId, tabUrl)

        // Strip base64 image data before storing — screenshots can be 1-5 MB each
        // and accumulate across turns, causing OOM crashes.
        const strippedHistory = updatedHistory.map(msg => ({
          ...msg,
          content: Array.isArray(msg.content)
            ? msg.content.map(block => {
                const b = block as Record<string, unknown>
                return b.type === 'image'
                  ? { type: 'text', text: '[screenshot — removed from history to save memory]' }
                  : block
              })
            : msg.content,
        }))
        conversationHistory.set(conversationId, strippedHistory)
      })

      sendResponse({ received: true })
      return true
    }

    if (message.action === 'stop_agent') {
      stopAgent(message.conversationId)
      sendResponse({ stopped: true })
      return true
    }

    return false
  }
)
