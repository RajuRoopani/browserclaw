import type { ContentMessage, ContentResponse } from '../types/messages'

chrome.runtime.onMessage.addListener(
  (message: ContentMessage, _sender, sendResponse) => {
    handleMessage(message)
      .then((result) => sendResponse({ success: true, result }))
      .catch((err) => sendResponse({ success: false, error: String(err) }))
    return true // async response
  }
)

async function handleMessage(message: ContentMessage): Promise<unknown> {
  switch (message.action) {
    case 'read_page':
      return readPage()

    case 'click_element': {
      const { selector } = message.payload as { selector: string }
      return clickElement(selector)
    }

    case 'type_text': {
      const { selector, text, clearFirst } = message.payload as {
        selector?: string
        text: string
        clearFirst?: string
      }
      return typeText(text, selector, clearFirst === 'true')
    }

    case 'scroll_page': {
      const { selector, x, y } = message.payload as {
        selector?: string
        x?: string
        y?: string
      }
      return scrollPage(selector, x ? parseInt(x, 10) : undefined, y ? parseInt(y, 10) : undefined)
    }

    case 'run_js': {
      // run_js is handled via chrome.scripting.executeScript in background
      throw new Error('run_js should not reach content script directly')
    }

    default:
      throw new Error(`Unknown action: ${(message as ContentMessage).action}`)
  }
}

function readPage() {
  const title = document.title
  const url = location.href

  // Walk the document body to extract meaningful text
  function extractText(el: Element, depth = 0): string {
    if (depth > 10) return ''

    const tag = el.tagName?.toLowerCase()
    const skip = ['script', 'style', 'noscript', 'iframe', 'svg']
    if (skip.includes(tag)) return ''

    let text = ''

    for (const child of el.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const t = child.textContent?.trim()
        if (t) text += t + ' '
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        text += extractText(child as Element, depth + 1)
      }
    }

    // Add newlines around block elements
    const block = ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'tr', 'br']
    if (block.includes(tag)) text += '\n'

    return text
  }

  const rawText = extractText(document.body)
  const cleaned = rawText.replace(/\n{3,}/g, '\n\n').trim()

  // Truncate to keep LLM context manageable
  const maxChars = 15000
  const content = cleaned.length > maxChars
    ? cleaned.slice(0, maxChars) + '\n\n[... content truncated ...]'
    : cleaned

  // Also collect all links
  const links = Array.from(document.querySelectorAll('a[href]')).slice(0, 50).map(a => ({
    text: a.textContent?.trim().slice(0, 100),
    href: (a as HTMLAnchorElement).href,
  }))

  // Collect form inputs
  const inputs = Array.from(document.querySelectorAll('input, textarea, select')).slice(0, 20).map(el => ({
    tag: el.tagName.toLowerCase(),
    type: (el as HTMLInputElement).type,
    name: (el as HTMLInputElement).name,
    placeholder: (el as HTMLInputElement).placeholder,
    id: el.id,
  }))

  return { title, url, content, links, inputs }
}

function clickElement(selector: string) {
  const el = document.querySelector(selector)
  if (!el) throw new Error(`Element not found: ${selector}`)
  ;(el as HTMLElement).click()
  return { clicked: true, selector }
}

function typeText(text: string, selector?: string, clearFirst = false) {
  let el: HTMLElement | null = null

  if (selector) {
    el = document.querySelector<HTMLElement>(selector)
    if (!el) throw new Error(`Input not found: ${selector}`)
    el.focus()
  } else {
    el = document.activeElement as HTMLElement
    if (!el || !['INPUT', 'TEXTAREA'].includes(el.tagName)) {
      // Try to find first visible input
      el = document.querySelector<HTMLElement>('input:not([type="hidden"]):not([type="submit"]), textarea')
      if (el) el.focus()
    }
  }

  if (!el) throw new Error('No input element found')

  if (clearFirst && ('value' in el)) {
    ;(el as HTMLInputElement).value = ''
  }

  // Simulate native input events
  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, 'value'
  )?.set

  if (nativeInputValueSetter && ('value' in el)) {
    const current = (el as HTMLInputElement).value
    nativeInputValueSetter.call(el, clearFirst ? text : current + text)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  } else {
    // Fallback for contenteditable
    el.textContent = text
  }

  return { typed: true, text }
}

function scrollPage(selector?: string, x?: number, y?: number) {
  if (selector) {
    const el = document.querySelector(selector)
    if (!el) throw new Error(`Element not found: ${selector}`)
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    return { scrolled: true, to: 'element', selector }
  }

  window.scrollTo({
    left: x ?? window.scrollX,
    top: y ?? window.scrollY,
    behavior: 'smooth',
  })

  return { scrolled: true, x: x ?? window.scrollX, y: y ?? window.scrollY }
}
