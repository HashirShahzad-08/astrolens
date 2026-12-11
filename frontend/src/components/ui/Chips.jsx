// Labels that make facts and AI text look clearly different everywhere in the app.
// No colour (the interface is black and white), so they differ by fill, line style, brightness and icon.
// All are soft rounded pills (on paper they print with square outlines, see index.css):
//
//   <RetrievedChip source="NASA Exoplanet Archive" href="https://..." />
//       -> BRIGHT white fill, bright text, database icon: data from a real, named source.
//   <AIInterpretationChip />
//       -> no fill, thin DASHED grey outline, dimmer text, sparkle icon: text written by Gemini.
//   <UnavailableChip />
//       -> amber tint (the only colour, used for warnings): the source has no value, so we show none.
import { CircleAlert, Database, Sparkles } from 'lucide-react'
import { cn } from '../../lib/cn.js'

const BASE =
  'pill inline-flex items-center gap-1.5 border px-2.5 py-1.5 font-mono text-[10px] font-medium uppercase leading-none tracking-[0.14em] whitespace-nowrap'

export function RetrievedChip({ source, href, className }) {
  const classes = cn(BASE, 'max-w-full border-transparent bg-white/[0.13] text-fg', className)
  const content = (
    <>
      <Database aria-hidden="true" className="size-3 shrink-0" strokeWidth={2} />
      <span>Retrieved</span>
      <span aria-hidden="true" className="text-fg-faint">
        ·
      </span>
      <span className="min-w-0 truncate normal-case tracking-normal" title={source}>
        {source}
      </span>
    </>
  )

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        title={`Open the source: ${source}`}
        className={cn(classes, 'transition-colors hover:bg-white/[0.2]')}
      >
        {content}
      </a>
    )
  }
  return <span className={classes}>{content}</span>
}

export function AIInterpretationChip({ className }) {
  return (
    <span className={cn(BASE, 'border-dashed border-fg/40 text-fg-muted', className)}>
      <Sparkles aria-hidden="true" className="size-3 shrink-0" strokeWidth={2} />
      <span>AI interpretation</span>
    </span>
  )
}

// compact: narrower spacing, for tight tables (same look otherwise).
const COMPACT_BASE =
  'pill inline-flex items-center gap-1 border px-1.5 py-1 font-mono text-[9px] font-medium uppercase leading-none tracking-[0.06em] whitespace-nowrap'

export function UnavailableChip({ label = 'Unavailable', className, compact = false }) {
  return (
    <span className={cn(compact ? COMPACT_BASE : BASE, 'border-transparent bg-warn-400/[0.14] text-warn-300', className)}>
      <CircleAlert aria-hidden="true" className="size-3 shrink-0" strokeWidth={2} />
      <span>{label}</span>
    </span>
  )
}
