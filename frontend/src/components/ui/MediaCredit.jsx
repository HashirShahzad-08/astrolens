import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Info } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { ErrorBoundary } from './ErrorBoundary.jsx'

// One short credit line under an image or 3D model (a few words), plus a small (i) button.
// The button opens a popover with the full text: title, credit, source and links.
// Keyboard: Tab to the (i) button, Enter or Space opens it, Tab moves on into its links,
// Escape closes it and puts the focus back on the button. A click elsewhere also closes it.
//   short    = the short visible line, e.g. "M51 · NASA/ESA/Hubble"
//   label    = what the (i) button says to screen readers
//   children = the full credit shown in the popover
function MediaCreditBase({ short, label = 'Show full credit', className, children }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)
  const buttonRef = useRef(null)
  const panelRef = useRef(null)
  const panelId = useId()

  // Close when the user clicks or taps anywhere outside.
  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event) => {
      if (!wrapRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  // The popover is centred above the button; nudge it sideways if it would leave the screen.
  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!open || !panel) return
    const centred = -panel.offsetWidth / 2
    panel.style.marginLeft = `${centred}px`
    const rect = panel.getBoundingClientRect()
    const margin = 8
    const shift = Math.max(margin - rect.left, Math.min(0, window.innerWidth - margin - rect.right))
    panel.style.marginLeft = `${centred + shift}px`
  }, [open])

  function onKeyDown(event) {
    if (event.key === 'Escape' && open) {
      event.stopPropagation()
      setOpen(false)
      buttonRef.current?.focus()
    }
  }

  // Tabbing out of the button and the popover closes it.
  function onBlur(event) {
    if (open && !wrapRef.current?.contains(event.relatedTarget)) setOpen(false)
  }

  return (
    <div ref={wrapRef} onKeyDown={onKeyDown} onBlur={onBlur} className={cn('font-mono text-[11px] tracking-[0.04em] text-fg-faint', className)}>
      <span className="relative inline-flex items-center gap-0.5">
        <span>{short}</span>
        {/* The visible circle is small; the button itself is 40 px so it is easy to tap. */}
        <button
          ref={buttonRef}
          type="button"
          aria-label={label}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          className="-my-3 -mr-3 grid size-10 shrink-0 place-items-center rounded-full transition-colors hover:text-fg aria-expanded:text-fg"
        >
          <Info aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
        </button>
        <div
          ref={panelRef}
          id={panelId}
          hidden={!open}
          tabIndex={-1}
          className="panel absolute bottom-full left-1/2 z-30 mb-1 w-72 max-w-[calc(100vw-1rem)] bg-ink-950 p-4 text-left font-sans text-xs leading-relaxed tracking-normal text-fg-muted normal-case [text-shadow:none]"
        >
          {children}
        </div>
      </span>
    </div>
  )
}

// A link inside a popover (underlined, so it is clearly a link).
export function CreditLink({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="text-fg underline decoration-hairline-strong underline-offset-4 hover:decoration-fg">
      {children}
    </a>
  )
}

// Safety net: if this picture fails to draw, the rest of the page keeps working.
export function MediaCredit(props) {
  return (
    <ErrorBoundary variant="media" fallback={<div className={props.className}>{props.short}</div>}>
      <MediaCreditBase {...props} />
    </ErrorBoundary>
  )
}
