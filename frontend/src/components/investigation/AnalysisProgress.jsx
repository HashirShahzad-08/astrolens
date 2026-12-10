import { useEffect, useState } from 'react'
import { Check, LoaderCircle } from 'lucide-react'
import { cn } from '../../lib/cn.js'

// What happens after pressing Analyze. Only the upload step is really tracked (the browser knows
// when the file has been sent). After that the server works through its steps in one go and does
// not report which step it is on, so they are listed honestly as "on the server", with the elapsed
// time — no made-up percentages.
const SERVER_STEPS = [
  'Gemini Vision analyses what is visible in the image',
  'Looking up the suggested object names in SIMBAD',
  'Searching the NASA Image and Video Library',
]

export function AnalysisProgress({ uploaded, startedAt }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.round((now - startedAt) / 1000))

  return (
    <section aria-live="polite" aria-label="Analysis in progress" className="border border-hairline bg-black/70 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="caps text-[11px] text-fg-muted">Investigating</h2>
        <span className="font-mono text-[11px] text-fg-faint">{seconds} s</span>
      </div>

      <ol className="mt-5 space-y-4">
        <Step state={uploaded ? 'done' : 'active'} text="Uploading the image to the AstroLens backend" />
        <li className="pt-1 font-mono text-[10.5px] tracking-[0.1em] text-fg-faint uppercase">
          {uploaded ? 'Now on the server, in this order:' : 'Then, on the server:'}
        </li>
        {SERVER_STEPS.map((text, index) => (
          <Step key={text} state={uploaded ? 'server' : 'waiting'} text={text} parallel={index > 0} />
        ))}
      </ol>

      <p className="mt-6 border-t border-hairline pt-4 text-xs leading-relaxed text-fg-faint">
        SIMBAD and the NASA image search run at the same time, after Gemini. SIMBAD can be slow: the whole
        investigation can take up to about a minute. This page cannot see which server step is running, so it does
        not guess a percentage.
      </p>
    </section>
  )
}

function Step({ state, text, parallel }) {
  return (
    <li className={cn('flex items-start gap-3 text-sm', state === 'waiting' ? 'text-fg-faint' : 'text-fg-muted')}>
      {state === 'done' ? (
        <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fg" />
      ) : state === 'waiting' ? (
        <span aria-hidden="true" className="mt-1.5 ml-1 size-2 shrink-0 border border-fg-faint" />
      ) : (
        <LoaderCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 animate-spin text-fg-muted" />
      )}
      <span>
        {text}
        {parallel && <span className="ml-2 font-mono text-[10px] text-fg-faint">(same time)</span>}
        <span className="sr-only">{state === 'done' ? ' (done)' : state === 'waiting' ? ' (waiting)' : ' (on the server)'}</span>
      </span>
    </li>
  )
}
