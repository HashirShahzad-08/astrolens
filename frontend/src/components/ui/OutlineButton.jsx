import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { cn } from '../../lib/cn.js'

// The main AstroLens button: soft rounded fill (no outline), small uppercase label with an
// arrow. The look comes from the shared btn classes in index.css ("SOFT LOOK").
//   variant: "secondary" (default, soft fill) | "primary" (solid white, the one main action)
//            | "ghost" (no fill until hovered, e.g. "Back to home")
//   <OutlineButton to="/space-explorer">Explore</OutlineButton>            -> a link to a page
//   <OutlineButton type="submit" variant="primary">Investigate</OutlineButton> -> a real <button>
//   <OutlineButton to="/" back variant="ghost">Back to home</OutlineButton> -> arrow pointing left
const VARIANTS = { primary: 'btn-primary', secondary: 'btn-secondary', ghost: 'btn-ghost' }

export function OutlineButton({ to, back = false, variant = 'secondary', className, children, ...props }) {
  // A ghost back link has narrower side padding (12 px) and is pulled left by that padding, its
  // border (1 px) and the arrow's own inset (3 px), so its arrow lines up with the page heading.
  // It stays 48 px tall, and on phones its box stays inside the screen.
  const pulledLeft = back && variant === 'ghost'
  const STYLE = cn('caps btn h-12 gap-3', VARIANTS[variant], pulledLeft ? '-ml-4 px-3' : 'px-6')
  const Arrow = back ? ArrowLeft : ArrowRight
  const content = (
    <>
      {back && <Arrow aria-hidden="true" className="size-4" strokeWidth={1.5} />}
      <span>{children}</span>
      {!back && <Arrow aria-hidden="true" className="size-4" strokeWidth={1.5} />}
    </>
  )

  if (to) {
    return (
      <Link to={to} className={cn(STYLE, className)} {...props}>
        {content}
      </Link>
    )
  }
  return (
    <button type="button" className={cn(STYLE, className)} {...props}>
      {content}
    </button>
  )
}
