import { motion } from 'motion/react'
import { cn } from '../../lib/cn.js'

const EASE = [0.22, 1, 0.36, 1]

// The big uppercase page title style, shared by every page.
export const PAGE_TITLE_CLASS =
  'max-w-3xl font-display text-[clamp(2.25rem,5vw,4rem)] leading-[0.95] font-bold tracking-[0.04em] uppercase'

// The top of a page, on plain black (only the star layer behind it):
// a large uppercase title, one line, and an action (usually outlined buttons).
//   fill = true  -> the header fills the whole screen with the text at the bottom-left
//                   (for pages that have nothing else on them yet)
//   fill = false -> a compact header; the page content follows straight after it
export function PageHeader({ title, line, action, fill = false }) {
  return (
    <header
      className={cn(
        'mx-auto flex w-full max-w-content flex-col px-gutter',
        fill
          ? 'min-h-svh justify-end pt-[calc(var(--spacing-nav)+2rem)] pb-20 sm:pb-28'
          : 'pt-[calc(var(--spacing-nav)+3.5rem)] sm:pt-[calc(var(--spacing-nav)+5.5rem)]',
      )}
    >
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }}>
        <h1 className={PAGE_TITLE_CLASS}>{title}</h1>
        {line && <p className="mt-4 max-w-md text-base leading-relaxed text-fg-muted sm:text-lg">{line}</p>}
        {action && <div className="mt-8">{action}</div>}
      </motion.div>
    </header>
  )
}
