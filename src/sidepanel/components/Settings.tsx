import { useState, useEffect } from 'react'
import type { LLMSettings, ProviderName } from '../../llm/types'
import { DEFAULT_MODELS } from '../../llm/types'

interface Props {
  onClose: () => void
}

export default function Settings({ onClose }: Props) {
  const [settings, setSettings] = useState<LLMSettings>({
    provider: 'anthropic',
    apiKey: '',
    model: DEFAULT_MODELS.anthropic[0],
  })
  const [githubToken, setGithubToken] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    chrome.storage.local.get(['llmSettings', 'githubToken'], (result) => {
      if (result.llmSettings) {
        setSettings(result.llmSettings as LLMSettings)
      }
      if (result.githubToken) {
        setGithubToken(result.githubToken as string)
      }
    })
  }, [])

  const handleProviderChange = (provider: ProviderName) => {
    setSettings(s => ({
      ...s,
      provider,
      model: DEFAULT_MODELS[provider][0],
      apiKey: provider === 'github' ? (githubToken || s.apiKey) : s.apiKey,
    }))
  }

  const handleSave = () => {
    chrome.storage.local.set({ llmSettings: settings, githubToken }, () => {
      setSaved(true)
      setTimeout(() => {
        setSaved(false)
        onClose()
      }, 800)
    })
  }

  return (
    <div className="flex flex-col h-full bg-slate-900">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700">
        <h2 className="font-semibold text-slate-100">Settings</h2>
        <button
          onClick={onClose}
          className="text-slate-400 hover:text-slate-200 transition-colors text-lg leading-none"
        >
          ✕
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {/* Provider */}
        <div>
          <label className="block text-xs text-slate-400 uppercase tracking-wider mb-2">
            Provider
          </label>
          <div className="flex gap-2">
            {(['anthropic', 'openai', 'github'] as ProviderName[]).map(p => (
              <button
                key={p}
                onClick={() => handleProviderChange(p)}
                className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-colors border ${
                  settings.provider === p
                    ? 'bg-sky-600 border-sky-500 text-white'
                    : 'bg-slate-800 border-slate-600 text-slate-300 hover:border-slate-500'
                }`}
              >
                {p === 'anthropic' ? 'Anthropic' : p === 'openai' ? 'OpenAI' : 'GitHub'}
              </button>
            ))}
          </div>
        </div>

        {/* API Key */}
        <div>
          <label className="block text-xs text-slate-400 uppercase tracking-wider mb-2">
            API Key
          </label>
          <input
            type="password"
            value={settings.apiKey}
            onChange={e => setSettings(s => ({ ...s, apiKey: e.target.value }))}
            placeholder={settings.provider === 'anthropic' ? 'sk-ant-...' : settings.provider === 'github' ? 'ghp_...' : 'sk-...'}
            className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-sky-500 transition-colors"
          />
          {settings.provider === 'github' && (
            <p className="text-xs text-slate-400 mt-1">
              Uses your GitHub PAT — same token as the GitHub Integration section below.
            </p>
          )}
          <p className="text-xs text-slate-500 mt-1">
            Stored locally, never sent anywhere except your chosen LLM provider.
          </p>
        </div>

        {/* Model */}
        <div>
          <label className="block text-xs text-slate-400 uppercase tracking-wider mb-2">
            Model
          </label>
          <select
            value={settings.model}
            onChange={e => setSettings(s => ({ ...s, model: e.target.value }))}
            className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500 transition-colors"
          >
            {DEFAULT_MODELS[settings.provider].map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>

        {/* Info box */}
        <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-3 text-xs text-slate-400 space-y-1">
          <p>🔒 Your API key is stored in <code className="text-slate-300">chrome.storage.local</code> and only sent to {settings.provider === 'anthropic' ? 'api.anthropic.com' : settings.provider === 'github' ? 'models.inference.ai.azure.com' : 'api.openai.com'}.</p>
          <p>🦀 BrowserClaw never proxies your requests through any third-party server.</p>
        </div>

        {/* Divider */}
        <div className="flex items-center gap-2">
          <div className="flex-1 border-t border-slate-700" />
          <span className="text-xs text-slate-500 whitespace-nowrap">GitHub Integration</span>
          <div className="flex-1 border-t border-slate-700" />
        </div>

        {/* GitHub PAT */}
        <div>
          <label className="block text-xs text-slate-400 uppercase tracking-wider mb-2">
            Personal Access Token
          </label>
          <input
            type="password"
            value={githubToken}
            onChange={e => setGithubToken(e.target.value)}
            placeholder="ghp_..."
            className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-sky-500 transition-colors"
          />
          <div className="flex items-center justify-between mt-1">
            <p className="text-xs text-slate-500">
              Scopes needed: <code className="text-slate-400">repo</code>, <code className="text-slate-400">read:user</code>
            </p>
            <button
              type="button"
              onClick={() => chrome.tabs.create({ url: 'https://github.com/settings/tokens/new' })}
              className="text-xs text-sky-500 hover:text-sky-400 transition-colors whitespace-nowrap ml-2"
            >
              Generate token ↗
            </button>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Optional — public repos work without a token. Required for private repos and write operations.
          </p>
        </div>
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t border-slate-700">
        <button
          onClick={handleSave}
          disabled={!settings.apiKey}
          className="w-full py-2.5 rounded-lg text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed bg-sky-600 hover:bg-sky-500 text-white"
        >
          {saved ? '✓ Saved!' : 'Save Settings'}
        </button>
      </div>
    </div>
  )
}
