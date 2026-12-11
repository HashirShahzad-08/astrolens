import { useEffect, useRef, useState } from 'react'
import { usePlayWhenVisible } from '../../hooks/usePlayWhenVisible.js'
import { SPACE_IMAGES, imageSrc } from '../../lib/spaceImages.js'
import { cn } from '../../lib/cn.js'
import { ErrorBoundary } from '../ui/ErrorBoundary.jsx'

const MAP = SPACE_IMAGES.jupiterMap

// The canvas is a little bigger than the planet (the glow needs room around it).
// The planet's diameter is 1 / 1.09 of the canvas, so the canvas overflows its box by
// 4.54% on each side; the box itself is then exactly the planet's size.
const CANVAS_OVERFLOW = '-4.54%'

// Jupiter as a real 3D ball (three.js), with the real Cassini map wrapped on it.
//   - The scene itself is in planetScene.js. It (and three.js) is downloaded only when this
//     component is used, as a separate file, so the rest of the site loads as fast as before.
//   - It draws frames only while it is on screen and the tab is visible (and, like the
//     illustrations, only if no bigger animation is on screen).
//   - Everything is freed from the graphics card when the component goes away.
// textureWidth = which map file to load (3600 px on large screens, 1920 on smaller ones)
// onReady      = called once the first frame is drawn (the parent fades it in)
// onFail       = called if WebGL or the map fails (the parent then shows the CSS planet)
function Planet3DBase({ className, textureWidth, onReady, onFail }) {
  const [ref, playing] = usePlayWhenVisible({ exclusive: true })
  const holderRef = useRef(null)
  const sceneRef = useRef(null) // { start, stop } once the scene is built
  const [ready, setReady] = useState(false)

  // Keep the latest callbacks in a ref, so the scene is not rebuilt when they change.
  const callbacks = useRef({ onReady, onFail })
  useEffect(() => {
    callbacks.current = { onReady, onFail }
  })

  // Build the scene once (and again only if the texture size changes).
  useEffect(() => {
    let cancelled = false
    let destroy = () => {}

    import('./planetScene.js')
      .then(async ({ buildScene }) => {
        if (cancelled) return
        const scene = await buildScene(holderRef.current, imageSrc(MAP, textureWidth), () =>
          callbacks.current.onFail?.(),
        )
        if (cancelled) {
          scene.destroy()
          return
        }
        destroy = scene.destroy
        sceneRef.current = scene
        setReady(true)
        callbacks.current.onReady?.()
      })
      .catch(() => {
        if (!cancelled) callbacks.current.onFail?.()
      })

    return () => {
      cancelled = true
      sceneRef.current = null
      setReady(false)
      destroy()
    }
  }, [textureWidth])

  // Start or stop drawing frames when visibility changes.
  useEffect(() => {
    const scene = sceneRef.current
    if (!ready || !scene) return undefined
    if (playing) scene.start()
    return () => scene.stop()
  }, [playing, ready])

  return (
    <div
      ref={ref}
      role="img"
      aria-label="Jupiter turning slowly: a real Cassini map of the planet wrapped onto a 3D sphere"
      data-animation="rotating planet (3D)"
      data-playing={ready && playing}
      className={cn('relative aspect-square transition-opacity duration-700', ready ? 'opacity-100' : 'opacity-0', className)}
    >
      <div ref={holderRef} className="absolute" style={{ inset: CANVAS_OVERFLOW }} />
    </div>
  )
}

// Safety net: if this picture fails to draw, the rest of the page keeps working.
export function Planet3D(props) {
  return (
    <ErrorBoundary variant="media" fallback={null} onError={props.onFail}>
      <Planet3DBase {...props} />
    </ErrorBoundary>
  )
}
