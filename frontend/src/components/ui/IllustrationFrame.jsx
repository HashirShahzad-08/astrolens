import { cn } from '../../lib/cn.js'

// The box around every animated example on the feature pages.
// The ILLUSTRATION tag makes it clear that the box shows HOW a feature works,
// not real results: nothing inside it is data.
//   title   = short name shown in the box header
//   summary = the same steps described in words, for screen readers (the moving
//             part changes every few seconds, so it is hidden from them)
// The background is almost-solid black (no blur), so it stays cheap to draw even when
// something moves behind it (on Home it partly covers the rotating galaxy).
export function IllustrationFrame({ title, summary, className, children }) {
  return (
    <figure className={cn('border border-hairline bg-black/85', className)}>
      <div className="flex items-center justify-between gap-4 border-b border-hairline px-4 py-3 sm:px-5">
        <span className="caps text-[10.5px] text-fg-muted">{title}</span>
        <span className="border border-hairline-strong px-2 py-1 font-mono text-[9.5px] tracking-[0.16em] text-fg-faint uppercase">
          Illustration
        </span>
      </div>
      <div aria-hidden="true" className="p-4 sm:p-6">
        {children}
      </div>
      <figcaption className="sr-only">Illustration, not real data. {summary}</figcaption>
    </figure>
  )
}
