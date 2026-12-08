import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { cn } from '../../lib/cn.js'

// The only button style in AstroLens: 1px white outline, square corners,
// small uppercase label with an arrow, subtle white fill on hover. A faint black backing
// keeps the label readable when the button sits on a bright photo.
//   <OutlineButton to="/space-explorer">Explore</OutlineButton>       -> a link to a page
//   <OutlineButton type="submit">Investigate</OutlineButton>          -> a real <button>
//   <OutlineButton to="/" back>Back to home</OutlineButton>           -> arrow pointing left
const STYLE =
  'caps inline-flex h-12 shrink-0 items-center justify-center gap-3 border border-fg bg-black/35 px-6 text-fg backdrop-blur-sm transition-colors duration-200 hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent'

export function OutlineButton({ to, back = false, className, children, ...props }) {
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
