import { registerTool } from './registry'

// ── web_fetch ──────────────────────────────────────────────────────────────
registerTool(
  {
    name: 'web_fetch',
    description: 'Fetch the content of a URL and return it as text. Useful for reading web pages or APIs without CORS restrictions.',
    input_schema: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          description: 'The URL to fetch',
        },
        format: {
          type: 'string',
          description: 'Response format: "text" (default) or "json"',
          enum: ['text', 'json'],
        },
      },
      required: ['url'],
    },
  },
  async (input) => {
    const url = input.url as string
    const format = (input.format as string) ?? 'text'

    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; BrowserClaw/1.0)',
      },
    })

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`)
    }

    if (format === 'json') {
      const data = await response.json()
      return { url, data }
    }

    const text = await response.text()

    // Strip HTML tags for a cleaner text representation
    const cleaned = text
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim()

    // Truncate to avoid huge responses
    const truncated = cleaned.length > 20000
      ? cleaned.slice(0, 20000) + '\n\n[... content truncated ...]'
      : cleaned

    return { url, content: truncated, truncated: cleaned.length > 20000 }
  }
)
