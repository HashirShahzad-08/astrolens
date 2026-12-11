import { useEffect, useRef } from 'react'

// A very subtle 2D star layer behind every page (fixed, pointer-events: none). It is used on
// phones, with "reduce motion", without WebGL, or while the 3D star field is loading.
// Colours are neutral and warm whites only (the UI has no blue tint).
//
// The drawing code lives in stars2d.js, a small separate file (so the first page load stays
// small). Its download starts as soon as the app's code runs; until the stars are drawn the
// canvas is simply transparent (no fade, so the stars appear together with the page).
// The sky is drawn once (and again after resizing). With twinkle={true}, about one star in
// five twinkles very lightly on a second canvas; with twinkle={false} ("reduce motion")
// nothing moves at all. If stars2d.js cannot be downloaded, the page simply stays black.

const CANVAS_CLASS = 'pointer-events-none fixed inset-0 -z-10 h-full w-full opacity-70'

// Start downloading the drawing code right away (once), not only when the stars first mount.
// (The empty catch only stops a failed download being reported as an error; each user of the
// download still sees the failure and simply shows no stars.)
const stars2d = import('./stars2d.js')
stars2d.catch(() => {})

export function StarField({ twinkle = false }) {
  const canvasRef = useRef(null)
  const twinkleRef = useRef(null)

  useEffect(() => {
    let stopTwinkle = () => {}
    let paint = null
    let active = true
    const draw = () => {
      stopTwinkle()
      if (canvasRef.current) stopTwinkle = paint(canvasRef.current, twinkle ? twinkleRef.current : null)
    }
    stars2d
      .then(({ paintSky }) => {
        if (!active) return
        paint = paintSky
        draw()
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

  return (
    <>
      <canvas ref={canvasRef} aria-hidden="true" className={CANVAS_CLASS} />
      {twinkle && <canvas ref={twinkleRef} aria-hidden="true" data-twinkle="" className={CANVAS_CLASS} />}
    </>
  )
}
