import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { motion } from 'motion/react'
import { BackendHealthContext, useBackendHealth } from '../../hooks/useBackendHealth.js'
import { CursorSparkles } from '../decor/CursorSparkles.jsx'
import { SpaceBackground } from '../space/SpaceBackground.jsx'
import { ErrorBoundary } from '../ui/ErrorBoundary.jsx'
import { TopNav } from './TopNav.jsx'

// The frame around every page: space background, top navigation, the page, cursor sparkles.
export function AppLayout() {
  const location = useLocation()
  const health = useBackendHealth() // one shared backend check for the whole app

  // Start each new page at the top.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [location.pathname])

  return (
    // "app-shell": the print stylesheet (index.css) hides everything here except <main>.
    <BackendHealthContext.Provider value={health}>
    <div className="app-shell min-h-dvh">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[80] focus:rounded-full focus:bg-ink-800 focus:px-4 focus:py-2 focus:text-sm"
      >
        Skip to content
      </a>

      {/* 3D star field on larger screens, the still 2D star field elsewhere (see SpaceBackground.jsx) */}
      <ErrorBoundary variant="media">
        <SpaceBackground />
      </ErrorBoundary>
      <TopNav health={health} />

      <main id="main-content">
        {/* Fade each page in. "isolate" keeps each page's background photo behind its own content. */}
        <motion.div
          key={location.pathname}
          className="relative isolate"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
        >
          {/* Safety net: a drawing error on a page shows a message here; the navigation stays usable. */}
          <ErrorBoundary resetKey={location.pathname}>
            <Outlet />
          </ErrorBoundary>
        </motion.div>
      </main>

      <ErrorBoundary variant="media">
        <CursorSparkles />
      </ErrorBoundary>
    </div>
    </BackendHealthContext.Provider>
  )
}
