import { useEffect, useRef, useState } from 'react'
import { StarField } from '../decor/StarField.jsx'
import { cn } from '../../lib/cn.js'

// The one background behind every page (fixed, full screen, behind everything, no clicks).
//
// On larger screens with WebGL it shows a slowly drifting 3D star field (spaceScene.js).
// Everywhere else it shows the 2D star field (StarField.jsx; still with "reduce motion",
// otherwise with a very light twinkle):
//   - phones (narrow screens), to save battery,
//   - "reduce motion" switched on in the operating system,
//   - no WebGL in this browser,
//   - the 3D file failed to download, its shader did not compile, or the graphics card
//     dropped the scene twice.
// The 2D stars show until the 3D field has REALLY drawn its first frames; the 3D field then
// fades in over them and only after that are the 2D stars removed. If the 3D field stops
// later, the 2D stars come straight back, so the page is never left without stars.
// A slow start (shader compiling, development mode) never counts as a failure, and pausing
// (hidden tab, canvas off screen) is not a failure either.
// The 3D code and three.js are downloaded only when needed, after the page has appeared.
// data-background / data-fallback-reason say which one is showing (used by the UI tests).
// In development, every switch is written to the browser console as "[background] ...".

const PHONE = '(max-width: 767px)'
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
const REBUILD_AFTER_MS = 2000 // after a lost graphics context, wait this long, then try a fresh scene
const MAX_REBUILDS = 1 // ...but only once; a second loss means 2D stars for good

// Notes for the browser console, in development only (removed from the production build).
const log = import.meta.env.DEV ? (message) => console.info(`[background] ${message}`) : () => {}

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const list = window.matchMedia(query)
    const onChange = () => setMatches(list.matches)
    list.addEventListener('change', onChange)
    return () => list.removeEventListener('change', onChange)
  }, [query])
  return matches
}

// Can this browser draw WebGL? (The test context is released right away.)
function hasWebGL() {
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return Boolean(gl)
  } catch {
    return false
  }
}

// Run `callback` when the browser is idle after the page has appeared (or after 1.5 s at most).
function whenIdle(callback) {
  if ('requestIdleCallback' in window) {
    const id = window.requestIdleCallback(callback, { timeout: 1500 })
    return () => window.cancelIdleCallback(id)
  }
  const id = setTimeout(callback, 300)
  return () => clearTimeout(id)
}

export function SpaceBackground() {
  const phone = useMediaQuery(PHONE)
  const reducedMotion = useMediaQuery(REDUCED_MOTION)
  // Why the 3D field is off for good: 'no-webgl' | 'load-failed' | 'webgl-error' | 'shader-error' | 'context-lost'
  const [failure, setFailure] = useState(null)
  const [ready, setReady] = useState(false) // the 3D field has really drawn its first frames
  const [recovering, setRecovering] = useState(false) // graphics context lost; a fresh scene comes soon
  const [hideStars2d, setHideStars2d] = useState(false) // after the 3D field has faded in
  const holderRef = useRef(null)

  const reason = phone ? 'phone' : reducedMotion ? 'reduced-motion' : failure
  const want3d = reason === null

  useEffect(() => {
    if (reason) log(`showing the 2D stars: ${reason}`)
  }, [reason])

  // Build the 3D scene when it is allowed; take it down when it no longer is.
  // Everything this effect starts, its cleanup stops, so React can safely run it, clean it up
  // and run it again (which React's StrictMode does on purpose in development).
  useEffect(() => {
    if (!want3d) return undefined
    let cancelled = false // this run of the effect has been cleaned up
    let scene = null
    let rebuilds = 0
    let rebuildTimer = 0

    function showStars2d() {
      setReady(false)
      setHideStars2d(false)
    }

    function build() {
      import('./spaceScene.js')
        .then(({ createSpaceScene }) => {
          if (cancelled || !holderRef.current) return
          try {
            scene = createSpaceScene(holderRef.current, {
              log,
              onReady: () => {
                if (cancelled) return
                log('3D stars are drawing')
                setRecovering(false)
                setReady(true)
              },
              onLost: () => {
                if (cancelled) return
                scene?.destroy()
                scene = null
                showStars2d() // never leave the page without stars
                if (rebuilds >= MAX_REBUILDS) {
                  setFailure('context-lost')
                  return
                }
                rebuilds += 1
                setRecovering(true)
                log(`showing the 2D stars; trying a fresh 3D scene in ${REBUILD_AFTER_MS / 1000} s`)
                rebuildTimer = setTimeout(() => !cancelled && build(), REBUILD_AFTER_MS)
              },
              onError: (why) => {
                if (cancelled) return
                scene?.destroy()
                scene = null
                showStars2d()
                setFailure(why)
              },
            })
          } catch (error) {
            log(`the 3D scene could not start: ${error?.message ?? error}`)
            setFailure('webgl-error')
          }
        })
        .catch((error) => {
          if (cancelled) return
          log(`the 3D file could not be downloaded: ${error?.message ?? error}`)
          setFailure('load-failed')
        })
    }

    const cancelIdle = whenIdle(() => {
      if (cancelled) return
      if (!hasWebGL()) {
        setFailure('no-webgl')
        return
      }
      build()
    })

    return () => {
      cancelled = true
      cancelIdle()
      clearTimeout(rebuildTimer)
      scene?.destroy()
      scene = null
      setRecovering(false)
      showStars2d()
    }
  }, [want3d])

  // Once the 3D field has faded in (1 s), stop showing the 2D stars underneath.
  useEffect(() => {
    if (!ready) return undefined
    const timer = setTimeout(() => setHideStars2d(true), 1200)
    return () => clearTimeout(timer)
  }, [ready])

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10"
      data-background={want3d && ready ? '3d' : '2d'}
      data-fallback-reason={reason ?? (ready ? '' : recovering ? 'recovering' : 'loading')}
    >
      {!(want3d && ready && hideStars2d) && <StarField twinkle={!reducedMotion} />}
      {want3d && (
        <div
          ref={holderRef}
          className={cn('absolute inset-0 transition-opacity duration-1000', ready ? 'opacity-100' : 'opacity-0')}
        />
      )}
    </div>
  )
}
