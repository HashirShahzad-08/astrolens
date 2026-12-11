import { ShieldCheck } from 'lucide-react'

// The backend's notes about an image result (written by the AstroLens backend, not by Gemini).
export function ImageNotes({ notes }) {
  if (!notes?.length) return null
  return (
    <section aria-labelledby="notes-title" className="panel p-4 sm:p-6">
      <h2 id="notes-title" className="caps text-[11px] text-fg-muted">
        Notes from the backend checks
      </h2>
      <p className="mt-2 text-xs text-fg-faint">Written by the AstroLens backend, not by Gemini.</p>
      <ul className="mt-4 space-y-2">
        {notes.map((note, index) => (
          <li key={`${index}-${note}`} className="flex gap-2 text-sm leading-relaxed text-fg-muted [overflow-wrap:anywhere]">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fg-faint" />
            {note}
          </li>
        ))}
      </ul>
    </section>
  )
}

// What cannot be concluded: the backend's limitations plus Gemini's own (each once).
export function ImageLimitations({ result }) {
  const items = [...new Set([...(result?.limitations ?? []), ...(result?.ai_interpretation?.limitations ?? [])])]
  return (
    <section aria-labelledby="limits-title" className="panel p-4 sm:p-6">
      <h2 id="limits-title" className="font-display text-xl font-bold tracking-[0.04em] uppercase">
        Limitations
      </h2>
      <p className="mt-1 text-xs text-fg-faint">What cannot be concluded from this image and these results.</p>
      <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-fg-muted marker:text-fg-faint">
        {items.map((item, index) => (
          <li key={`${index}-${item}`} className="[overflow-wrap:anywhere]">
            {item}
          </li>
        ))}
      </ul>
    </section>
  )
}
