import { cn } from '../../lib/cn.js'

// Small caption naming a NASA image, the mission and the credit, linking to its NASA page.
// title = optional text to use instead of the image's own title (e.g. to say how it is shown).
export function ImageCredit({ image, title, className }) {
  return (
    <p className={cn('font-mono text-[10px] tracking-[0.06em] text-fg-faint [text-shadow:0_1px_6px_rgb(0_0_0/0.95)]', className)}>
      <a href={image.nasaPage} target="_blank" rel="noreferrer" className="transition-colors hover:text-fg-muted">
        {title ?? image.title} · {image.mission} · {image.credit}
      </a>
    </p>
  )
}
