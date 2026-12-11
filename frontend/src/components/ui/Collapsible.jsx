import { useId, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '../../lib/cn.js'

// Wide screens: the section starts OPEN. Phones and small tablets: it starts closed, to keep the page short.
const DESKTOP = '(min-width: 1024px)'

// A titled section that can be folded away. Clicking the title opens or closes it.
// defaultOpen=true starts it open on every screen (the Report page shows everything).
export function Collapsible({ title, count, children, className, defaultOpen }) {
  const [open, setOpen] = useState(() => defaultOpen ?? window.matchMedia(DESKTOP).matches)
  const bodyId = useId()
  return (
    <section className={className}>
      <h4>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((value) => !value)}
          className="group flex min-h-10 w-full items-center justify-between gap-3 border-b border-hairline py-2 text-left"
        >
          <span className="caps text-[11px] text-fg-faint transition-colors group-hover:text-fg">
            {title}
            {count != null && <span className="ml-2 font-mono text-fg-faint">({count})</span>}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn('size-4 shrink-0 text-fg-faint transition-transform group-hover:text-fg print:hidden', open && 'rotate-180')}
          />
        </button>
      </h4>
      {/* Closed: the contents are not drawn at all (a chart cannot measure a hidden box). */}
      <div id={bodyId} hidden={!open} className="pt-3">
        {open && children}
      </div>
    </section>
  )
}
