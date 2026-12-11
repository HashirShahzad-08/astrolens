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
//   - the 3D file failed to download, or the graphics card dropped the scene.
// The 2D stars also show while the 3D file loads; the 3D field then fades in over them.
// The 3D code and three.js are downloaded only when needed, after the page has appeared.
// data-background / data-fallback-reason say which one is showing (used by the UI tests).

const PHONE = '(max-width: 767px)'
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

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
  const [failure, setFailure] = useState(null) // 'no-webgl' | 'load-failed' | 'context-lost'
  const [ready, setReady] = useState(false) // the first 3D frame is drawn
  const [hideStars2d, setHideStars2d] = useState(false) // after the 3D field has faded in
  const holderRef = useRef(null)

  const reason = phone ? 'phone' : reducedMotion ? 'reduced-motion' : failure
  const want3d = reason === null

  // Build the 3D scene when it is allowed; take it down when it no longer is.
  useEffect(() => {
    if (!want3d) return undefined
    let cancelled = false
    let destroy = () => {}

    const cancelIdle = whenIdle(() => {
      if (cancelled) return
      if (!hasWebGL()) {
        setFailure('no-webgl')
        return
      }
      import('./spaceScene.js')
        .then(({ createSpaceScene }) => {
          if (cancelled || !holderRef.current) return
          const scene = createSpaceScene(holderRef.current, { onFail: (why) => setFailure(why) })
          destroy = scene.destroy
          setReady(true)
        })
        .catch(() => {
          if (!cancelled) setFailure('load-failed')
        })
    })

    return () => {
      cancelled = true
      cancelIdle()
      destroy()
      setReady(false)
      setHideStars2d(false)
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
      data-fallback-reason={reason ?? (ready ? '' : 'loading')}
    >
      {!(want3d && hideStars2d) && <StarField twinkle={!reducedMotion} />}
      {want3d && (
        <div
          ref={holderRef}
          className={cn('absolute inset-0 transition-opacity duration-1000', ready ? 'opacity-100' : 'opacity-0')}
        />
      )}
    </div>
  )
}
