import { useEffect, useRef } from 'react'

// A very subtle, STILL star layer behind every page (fixed, pointer-events: none).
// Colours are neutral and warm whites only (the UI has no blue tint).
// The stars are drawn once on a canvas (and again when the window is resized). There is
// no animation loop, so it costs nothing while scrolling.
// To look real, stars vary in size, brightness and colour (white to warm white), and a
// few bright ones get a soft glow and faint diffraction spikes, like in telescope photos.

const STAR_COLOURS = ['255,255,255', '255,255,255', '242,242,242', '255,244,228', '255,230,200']

// Simple seeded random numbers, so the sky looks the same after every resize.
function seededRandom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function drawSky(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const width = window.innerWidth
  const height = window.innerHeight
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)

  const random = seededRandom(20260712)
  const count = Math.min(700, Math.round((width * height) / 2600))

  for (let i = 0; i < count; i++) {
    const x = random() * width
    const y = random() * height
    const colour = STAR_COLOURS[Math.floor(random() * STAR_COLOURS.length)]
    const kind = random()

    if (kind < 0.86) {
      // most stars: tiny and faint
      const r = 0.25 + random() * 0.55
      ctx.fillStyle = `rgba(${colour},${0.18 + random() * 0.4})`
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    } else if (kind < 0.985) {
      // some medium stars with a small halo
      const r = 0.7 + random() * 0.7
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 4)
      glow.addColorStop(0, `rgba(${colour},0.55)`)
      glow.addColorStop(1, `rgba(${colour},0)`)
      ctx.fillStyle = glow
      ctx.fillRect(x - r * 4, y - r * 4, r * 8, r * 8)
      ctx.fillStyle = `rgba(${colour},0.85)`
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    } else {
      // a few bright stars: glow + faint 4-point spikes
      const r = 1.3 + random() * 0.9
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 7)
      glow.addColorStop(0, `rgba(${colour},0.6)`)
      glow.addColorStop(0.35, `rgba(${colour},0.12)`)
      glow.addColorStop(1, `rgba(${colour},0)`)
      ctx.fillStyle = glow
      ctx.fillRect(x - r * 7, y - r * 7, r * 14, r * 14)
      const spike = r * (7 + random() * 6)
      ctx.strokeStyle = `rgba(${colour},0.22)`
      ctx.lineWidth = 0.6
      ctx.beginPath()
      ctx.moveTo(x - spike, y)
      ctx.lineTo(x + spike, y)
      ctx.moveTo(x, y - spike)
      ctx.lineTo(x, y + spike)
      ctx.stroke()
      ctx.fillStyle = `rgba(${colour},1)`
      ctx.beginPath()
      ctx.arc(x, y, r * 0.8, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

export function StarField() {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    drawSky(canvas)

    // Redraw after resizing has stopped for a moment.
    let timer
    const onResize = () => {
      clearTimeout(timer)
      timer = setTimeout(() => drawSky(canvas), 150)
    }
    window.addEventListener('resize', onResize)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 h-full w-full opacity-70"
    />
  )
}
