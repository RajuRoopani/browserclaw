import { useState } from 'react'
import ChatInterface from './components/ChatInterface'
import Settings from './components/Settings'

export default function App() {
  const [showSettings, setShowSettings] = useState(false)

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <header className="flex-shrink-0 flex items-center justify-between px-3 py-2.5 border-b border-slate-700 bg-slate-900">
        <div className="flex items-center gap-2">
          <span className="text-lg">🦀</span>
          <span className="font-bold text-sky-400 text-sm tracking-wide">BrowserClaw</span>
        </div>
        <button
          onClick={() => setShowSettings(s => !s)}
          className={`p-1.5 rounded-lg transition-colors ${
            showSettings
              ? 'bg-sky-600 text-white'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700'
          }`}
          title="Settings"
        >
          ⚙️
        </button>
      </header>

      {/* Main content */}
      <main className="flex-1 min-h-0">
        {showSettings ? (
          <Settings onClose={() => setShowSettings(false)} />
        ) : (
          <ChatInterface />
        )}
      </main>
    </div>
  )
}
