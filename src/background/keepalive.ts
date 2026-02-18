// Keep the service worker alive while the side panel is open
// The side panel pings every 20 seconds; we respond with pong

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.action === 'keepalive') {
    sendResponse({ pong: true })
    return true
  }
})
