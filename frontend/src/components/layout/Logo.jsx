import { cn } from '../../lib/cn.js'

// The AstroLens mark (a lens with an orbit through it) and the name, in white.
export function Logo({ className }) {
  return (
    <span className={cn('flex items-center gap-3 text-fg', className)}>
      <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className="size-7 shrink-0">
        <circle cx="16" cy="16" r="8.5" stroke="currentColor" strokeWidth="1.6" />
        <ellipse
          cx="16"
          cy="16"
          rx="15"
          ry="5"
          transform="rotate(-20 16 16)"
          stroke="currentColor"
          strokeOpacity=".6"
          strokeWidth="1.2"
        />
        <circle cx="16" cy="16" r="2.2" fill="currentColor" />
      </svg>
      <span className="font-display text-[17px] font-bold tracking-[0.22em] uppercase">AstroLens</span>
    </span>
  )
}
