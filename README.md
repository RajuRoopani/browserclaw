# BrowserClaw 🦀

An AI agent runtime embedded directly in Chrome. Talk to Claude or GPT-4o to navigate, read pages, click elements, run JavaScript, and take screenshots — all without leaving your browser.

## Quick Start

```bash
npm install
npm run build   # builds to dist/
```

Then in Chrome:
1. Go to `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** → select the `dist/` folder
4. Click the 🦀 icon → **Open Agent Panel**
5. Hit ⚙️ Settings → enter your API key → Save
6. Start chatting!

## Development

```bash
npm run dev   # Vite with HMR; reload extension after changes
```

## Stack

| Layer | Tech |
|---|---|
| Build | Vite + @crxjs/vite-plugin |
| UI | React 18 + TypeScript |
| Styling | Tailwind CSS |
| LLM | Anthropic SDK / OpenAI SDK (model-agnostic) |
| Storage | chrome.storage.local |

## Tools

| Tool | What it does |
|---|---|
| `read_page` | Extract text content + links + inputs from active tab |
| `take_screenshot` | Capture viewport as PNG |
| `click_element` | Click by CSS selector |
| `type_text` | Type into input field |
| `scroll_page` | Scroll to position or element |
| `navigate` | Navigate active tab to URL |
| `get_tabs` | List all open tabs |
| `new_tab` | Open URL in new tab |
| `switch_tab` | Focus a tab by ID |
| `run_js` | Execute JavaScript in page context |
| `web_fetch` | Fetch any URL (CORS-free from background) |

## Security

- API keys stored in `chrome.storage.local` only
- Never proxied through any third-party server
- Requests go directly to Anthropic or OpenAI APIs
