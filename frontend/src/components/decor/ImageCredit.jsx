import { cn } from '../../lib/cn.js'
import { CreditLink, MediaCredit } from '../ui/MediaCredit.jsx'

// A NASA image's credit: one short line under it, with the full title, mission, credit and
// NASA page in the (i) popover. The full credits are also in the Home footer and CREDITS.md.
// title = optional text to use instead of the image's own title (e.g. to say how it is shown).
export function ImageCredit({ image, title, className }) {
  return (
    <MediaCredit short={image.short} label={`Image credit: ${image.title}`} className={cn('[text-shadow:0_1px_6px_rgb(0_0_0/0.95)]', className)}>
      <p className="text-fg">{title ?? image.title}</p>
      <p className="mt-1">
        {image.mission} · {image.credit}
      </p>
      <p className="mt-2">
        <CreditLink href={image.nasaPage}>View on NASA Images</CreditLink>
      </p>
    </MediaCredit>
  )
}
