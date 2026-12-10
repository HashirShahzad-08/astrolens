import { useState } from 'react'
import { ExternalLink, Eye, EyeOff } from 'lucide-react'

// Settings: the user's OWN Gemini key (optional) and the server's "calls left today" counter.
// The key lives only in this tab's sessionStorage (see lib/geminiKey.js). It is never shown
// again after saving (only "saved"), never logged, and only sent in the X-Gemini-Key header.
export function SettingsPanel({
  userKey,
  onSaveKey,
  geminiStatus,
  usageNote = 'One question uses about 3 to 5 calls (at most 8).',
}) {
  const [draft, setDraft] = useState('')
  const [show, setShow] = useState(false)

  function save(event) {
    event.preventDefault()
    const key = draft.trim()
    if (!key) return
    onSaveKey(key)
    setDraft('')
    setShow(false)
  }

  return (
    <div id="ai-settings" className="grid gap-6 border border-hairline bg-black/70 p-4 sm:p-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <form onSubmit={save}>
        <label htmlFor="gemini-key" className="caps text-[11px] text-fg-muted">
          Your own Gemini API key (optional)
        </label>
        {userKey ? (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span className="border border-fg/60 px-3 py-2 font-mono text-xs text-fg">Your key is saved in this tab</span>
            <button
              type="button"
              onClick={() => onSaveKey('')}
              className="caps border border-hairline-strong px-3 py-2 text-[10.5px] text-fg-muted transition-colors hover:border-fg hover:text-fg"
            >
              Remove key
            </button>
          </div>
        ) : (
          <div className="mt-3 flex gap-2">
            <div className="relative min-w-0 flex-1">
              <input
                id="gemini-key"
                type={show ? 'text' : 'password'}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Paste your key"
                autoComplete="off"
                spellCheck="false"
                className="h-11 w-full border border-hairline-strong bg-black px-3 pr-10 font-mono text-sm text-fg placeholder:text-fg-faint focus:border-fg focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShow((value) => !value)}
                aria-label={show ? 'Hide the key' : 'Show the key'}
                className="absolute top-1/2 right-2 -translate-y-1/2 p-1 text-fg-faint hover:text-fg"
              >
                {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            <button
              type="submit"
              disabled={!draft.trim()}
              className="caps h-11 border border-fg px-4 text-[10.5px] text-fg transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Save
            </button>
          </div>
        )}
        <p className="mt-3 text-xs leading-relaxed text-fg-faint">
          The key stays in this browser tab (sessionStorage) and is forgotten when you close it. It is sent only to the
          AstroLens backend, which uses it for your questions and never stores or logs it. Get a free key at{' '}
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-fg-muted underline underline-offset-4 hover:text-fg"
          >
            aistudio.google.com/apikey
            <ExternalLink aria-hidden="true" className="size-3" />
          </a>
          .
        </p>
      </form>

      <div className="border-t border-hairline pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
        <p className="caps text-[11px] text-fg-muted">Gemini calls left today</p>
        {geminiStatus ? (
          <p className="mt-3 font-mono text-3xl text-fg">
            {geminiStatus.calls_left_today}
            <span className="text-base text-fg-faint"> / {geminiStatus.daily_budget}</span>
          </p>
        ) : (
          <p className="mt-3 text-sm text-warn-300">Unavailable (backend not connected)</p>
        )}
        <p className="mt-2 text-xs leading-relaxed text-fg-faint">
          For the server&apos;s own key. {usageNote}
          {userKey && ' You are using your own key, so this counter does not go down.'}
        </p>
      </div>
    </div>
  )
}
