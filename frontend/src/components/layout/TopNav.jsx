import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Menu, X } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { BackendStatusBadge } from './BackendStatusBadge.jsx'
import { Logo } from './Logo.jsx'
import { NAV_ITEMS } from './navItems.js'

// Top navigation, fixed to the top of every page.
//   At the top of a page: fully transparent, floating over the photo.
//   After scrolling (or with the phone menu open): a solid black, blurred bar.
//   Large screens (1024px+): logo | uppercase links in the centre | backend status box.
//   Smaller screens: logo | backend status | menu button with a drop-down.
export function TopNav({ health }) {
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const close = () => setOpen(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Close the drop-down with the Escape key.
  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => event.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const solid = scrolled || open

  return (
    <header className="fixed inset-x-0 top-0 z-50">
      <div
        className={cn(
          'border-b transition-colors duration-300',
          solid ? 'border-hairline bg-black/85 backdrop-blur-md' : 'border-transparent bg-transparent',
        )}
      >
        <nav aria-label="Main" className="mx-auto flex h-nav max-w-content items-center gap-6 px-gutter">
          <NavLink to="/" onClick={close} aria-label="AstroLens home" className="shrink-0">
            <Logo />
          </NavLink>

          {/* Desktop links. Centred in the free space, but the empty right padding (xl+) moves
              them about 80 px to the left, clear of the Home planet and the status badge. */}
          <ul className="mx-auto hidden items-center gap-1 lg:flex xl:pr-40">
            {NAV_ITEMS.map((item) => (
              <li key={item.to}>
                <DesktopLink item={item} />
              </li>
            ))}
          </ul>

          <div className="ml-auto flex items-center gap-3 lg:ml-0">
            <BackendStatusBadge status={health} compact />
            <button
              type="button"
              onClick={() => setOpen((isOpen) => !isOpen)}
              aria-expanded={open}
              aria-controls="mobile-nav"
              aria-label={open ? 'Close menu' : 'Open menu'}
              className="flex size-10 items-center justify-center border border-hairline-strong text-fg transition-colors hover:bg-white/10 lg:hidden"
            >
              {open ? <X className="size-5" strokeWidth={1.5} /> : <Menu className="size-5" strokeWidth={1.5} />}
            </button>
          </div>
        </nav>
      </div>

      {/* Phone / tablet drop-down */}
      <AnimatePresence>
        {open && (
          <motion.nav
            id="mobile-nav"
            aria-label="Main"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="border-b border-hairline bg-black/95 backdrop-blur-md lg:hidden"
          >
            <ul className="mx-auto max-w-content px-gutter py-3">
              {NAV_ITEMS.map((item) => (
                <li key={item.to} className="border-b border-hairline last:border-b-0">
                  <NavLink
                    to={item.to}
                    end={item.end}
                    onClick={close}
                    className={({ isActive }) =>
                      cn(
                        'caps flex items-center justify-between py-4 text-[13px] transition-colors',
                        isActive ? 'text-fg' : 'text-fg-muted hover:text-fg',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {item.label}
                        {isActive && <span className="h-px w-6 bg-fg" />}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  )
}

function DesktopLink({ item }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        cn(
          'caps relative block px-3 py-3 text-[11.5px] transition-colors xl:px-4',
          isActive ? 'text-fg' : 'text-fg/65 hover:text-fg',
        )
      }
    >
      {({ isActive }) => (
        <>
          {item.label}
          {/* A thin white line under the active link; it slides between links (Motion "layoutId"). */}
          {isActive && (
            <motion.span
              layoutId="nav-active"
              className="absolute inset-x-3 bottom-1 h-px bg-fg xl:inset-x-4"
              transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            />
          )}
        </>
      )}
    </NavLink>
  )
}
