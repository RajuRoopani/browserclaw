import { createRoot } from 'react-dom/client'

function Popup() {
  const openSidePanel = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (tab?.windowId) {
      await chrome.sidePanel.open({ windowId: tab.windowId })
      window.close()
    }
  }

  return (
    <div style={{
      padding: '16px',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: '12px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span style={{ fontSize: '20px' }}>🦀</span>
        <span style={{ fontWeight: 700, fontSize: '16px', color: '#38bdf8' }}>BrowserClaw</span>
      </div>
      <button
        onClick={openSidePanel}
        style={{
          width: '100%',
          padding: '10px',
          background: '#0ea5e9',
          color: 'white',
          border: 'none',
          borderRadius: '8px',
          cursor: 'pointer',
          fontSize: '14px',
          fontWeight: 600,
        }}
      >
        Open Agent Panel
      </button>
      <p style={{ margin: 0, fontSize: '11px', color: '#94a3b8', textAlign: 'center' }}>
        AI agent for your browser
      </p>
    </div>
  )
}

const root = createRoot(document.getElementById('root')!)
root.render(<Popup />)
