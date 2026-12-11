import { motion } from 'motion/react'
import { cn } from '../../lib/cn.js'

const EASE = [0.22, 1, 0.36, 1]

// Slide in sideways (from x pixels away) and fade in, once, when scrolled into view.
// For people who turned on "reduce motion", Motion skips the slide and only fades.
function slideIn(x, delay = 0) {
  return {
    initial: { opacity: 0, x },
    whileInView: { opacity: 1, x: 0 },
    viewport: { once: true, amount: 0.25 },
    transition: { duration: 0.5, ease: EASE, delay },
  }
}

// A two-column section on black: short text on one side, media (an animation) on the other.
//   label      = small grey text above the title (optional)
//   title      = uppercase heading
//   children   = one short line (or two on feature pages)
//   action     = e.g. an outlined EXPLORE button (optional)
//   media      = the animation shown next to the text
//   mediaSide  = 'right' or 'left' (Home alternates them); the media slides in from its
//                own side and the text from the other side
//   fullScreen = true on Home: the section fills the screen and, on phones, the media
//                comes first (above the text); otherwise the text comes first on phones
// The media column is the wider one (7 of 12 parts).
// mediaBelowOnPhones = keep the media under the text on phones (full-screen sections otherwise show it first).
export function FeatureSplit({ label, title, children, action, media, mediaSide = 'right', fullScreen = false, mediaBelowOnPhones = false }) {
  const mediaLeft = mediaSide === 'left'
  const slide = 48 // pixels

  return (
    // overflow-x-clip: while sliding in, the columns start outside the screen; this hides
    // that part instead of letting the page scroll sideways.
    <section className={cn('relative overflow-x-clip', fullScreen && 'flex min-h-svh items-center')}>
      <div
        className={cn(
          'mx-auto grid w-full max-w-content items-center gap-x-16 gap-y-10 px-gutter',
          fullScreen ? 'py-24 lg:pt-[calc(var(--spacing-nav)+2rem)] lg:pb-20' : 'py-20 sm:py-28',
          mediaLeft ? 'lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]' : 'lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]',
        )}
      >
        <motion.div {...slideIn(mediaLeft ? slide : -slide)}>
          {label && <p className="mb-4 caps text-fg-faint">{label}</p>}
          <h2 className="font-display text-[clamp(1.75rem,3.2vw,2.75rem)] leading-none font-bold tracking-[0.04em] uppercase">
            {title}
          </h2>
          <div className="mt-5 max-w-md space-y-4 leading-relaxed text-fg-muted">{children}</div>
          {action && <div className="mt-8">{action}</div>}
        </motion.div>

        {/* The text comes first in the page (for screen readers); `order` only moves the media on screen. */}
        <motion.div
          {...slideIn(mediaLeft ? -slide : slide, 0.1)}
          className={cn(fullScreen && !mediaBelowOnPhones && 'order-first', mediaLeft ? 'lg:order-first' : 'lg:order-last')}
        >
          {media}
        </motion.div>
      </div>
    </section>
  )
}
