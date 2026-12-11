import { cn } from '../../lib/cn.js'
import { OutlineButton } from './OutlineButton.jsx'

// "Back to home" button plus a small "In development" note, used on pages that are not finished.
export function PageActions({ className }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-6', className)}>
      <OutlineButton to="/" back variant="ghost">
        Back to home
      </OutlineButton>
      <span className="flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-fg-faint uppercase">
        <span className="size-1.5 bg-fg-faint" />
        In development
      </span>
    </div>
  )
}
