import { useEffect, useRef, useState } from 'react'

// A very subtle 2D star layer behind every page (fixed, pointer-events: none). It is used on
// phones, with "reduce motion", without WebGL, or while the 3D star field is loading.
// Colours are neutral and warm whites only (the UI has no blue tint).
//
// The drawing code lives in stars2d.js, downloaded right after the page appears (a small
// separate file, so the first page load stays small); the stars then fade in.
// The sky is drawn once (and again after resizing). With twinkle={true}, about one star in
// five twinkles very lightly on a second canvas; with twinkle={false} ("reduce motion")
// nothing moves at all. If stars2d.js cannot be downloaded, the page simply stays black.

const CANVAS_CLASS = 'pointer-events-none fixed inset-0 -z-10 h-full w-full opacity-70 transition-opacity duration-700'

export function StarField({ twinkle = false }) {
  const canvasRef = useRef(null)
  const twinkleRef = useRef(null)
  const [drawn, setDrawn] = useState(false)

  useEffect(() => {
    let stopTwinkle = () => {}
    let paint = null
    let active = true
    const draw = () => {
      stopTwinkle()
      if (canvasRef.current) stopTwinkle = paint(canvasRef.current, twinkle ? twinkleRef.current : null)
    }
    import('./stars2d.js')
      .then(({ paintSky }) => {
        if (!active) return
        paint = paintSky
        draw()
        setDrawn(true)
      })
      .catch(() => {}) // no stars: the page stays plain black, everything else still works

    // Redraw after resizing has stopped for a moment.
    let timer
    const onResize = () => {
      clearTimeout(timer)
      timer = setTimeout(() => paint && draw(), 150)
    }
    window.addEventListener('resize', onResize)
    return () => {
      active = false
      clearTimeout(timer)
      stopTwinkle()
      window.removeEventListener('resize', onResize)
    }
  }, [twinkle])

  // Hidden (opacity 0) until the first drawing, then fades in to the usual 70%.
  const style = drawn ? undefined : { opacity: 0 }
  return (
    <>
      <canvas ref={canvasRef} aria-hidden="true" className={CANVAS_CLASS} style={style} />
      {twinkle && <canvas ref={twinkleRef} aria-hidden="true" data-twinkle="" className={CANVAS_CLASS} style={style} />}
    </>
  )
}
