import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'motion/react'
import { useMediaQuery } from '../../hooks/useMediaQuery.js'

// Small glowing star-like sparkles that follow the mouse and quickly fade and shrink.
//
// Performance rules:
//   - ONE full-screen canvas with pointer-events: none (never blocks clicks; normal cursor stays).
//   - requestAnimationFrame, and the loop STOPS as soon as no sparkles are left.
//   - At most 60 sparkles at a time.
//   - Paused when the tab is hidden.
//   - Not rendered at all on touch devices or when "reduce motion" is on.

const MAX_SPARKLES = 60
const SPAWN_DISTANCE = 7 // px the mouse must move before a new sparkle appears

// Draw the glow and the 4-point twinkle once on small hidden canvases ("sprites"),
// then just copy them each frame. Much cheaper than building gradients every frame.
function makeGlowSprite() {
  const size = 64
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = size
  const ctx = sprite.getContext('2d')
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.12, 'rgba(255,248,236,0.95)')
  g.addColorStop(0.35, 'rgba(255,226,190,0.3)')
  g.addColorStop(1, 'rgba(255,214,170,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return sprite
}

function makeTwinkleSprite() {
  const size = 64
  const c = size / 2
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = size
  const ctx = sprite.getContext('2d')
  ctx.fillStyle = 'rgba(255,246,232,0.9)'
  // a thin 4-point star: two long, narrow diamonds crossing
  ctx.beginPath()
  ctx.moveTo(c, 0)
  ctx.lineTo(c + 1.6, c)
  ctx.lineTo(c, size)
  ctx.lineTo(c - 1.6, c)
  ctx.closePath()
  ctx.moveTo(0, c)
  ctx.lineTo(c, c - 1.6)
  ctx.lineTo(size, c)
  ctx.lineTo(c, c + 1.6)
  ctx.closePath()
  ctx.fill()
  return sprite
}

function SparkleCanvas() {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const glow = makeGlowSprite()
    const twinkle = makeTwinkleSprite()
    const sparkles = []
    let raf = 0
    let last = { x: -999, y: -999 }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(window.innerWidth * dpr)
      canvas.height = Math.round(window.innerHeight * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    const frame = (now) => {
      raf = 0
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight)
      ctx.globalCompositeOperation = 'lighter' // overlapping glows add up like light

      for (let i = sparkles.length - 1; i >= 0; i--) {
        const s = sparkles[i]
        const t = (now - s.born) / s.life // 0 = new, 1 = gone
        if (t >= 1) {
          sparkles.splice(i, 1)
          continue
        }
        s.x += s.vx
        s.y += s.vy
        s.vy += 0.015 // a gentle downward drift
        const fade = (1 - t) * (1 - t)
        const size = s.size * (1 - t * 0.7)

        ctx.globalAlpha = fade
        const glowSize = size * 7
        ctx.drawImage(glow, s.x - glowSize / 2, s.y - glowSize / 2, glowSize, glowSize)
        if (s.twinkle) {
          const twinkleSize = size * 9 * (1 - t)
          ctx.drawImage(twinkle, s.x - twinkleSize / 2, s.y - twinkleSize / 2, twinkleSize, twinkleSize)
        }
      }
      ctx.globalAlpha = 1

      if (sparkles.length > 0) raf = requestAnimationFrame(frame)
    }

    const onMove = (event) => {
      if (event.pointerType !== 'mouse' || document.hidden) return
      const dx = event.clientX - last.x
      const dy = event.clientY - last.y
      if (dx * dx + dy * dy < SPAWN_DISTANCE * SPAWN_DISTANCE) return
      last = { x: event.clientX, y: event.clientY }

      if (sparkles.length >= MAX_SPARKLES) sparkles.shift() // drop the oldest
      sparkles.push({
        x: event.clientX + (Math.random() - 0.5) * 6,
        y: event.clientY + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 0.5,
        vy: (Math.random() - 0.5) * 0.5,
        size: 1.4 + Math.random() * 1.8,
        life: 420 + Math.random() * 380, // milliseconds
        born: performance.now(),
        twinkle: Math.random() < 0.14, // the occasional 4-point twinkle
      })
      if (!raf) raf = requestAnimationFrame(frame)
    }

    const onVisibility = () => {
      if (!document.hidden) return
      // tab hidden: stop and clear everything
      cancelAnimationFrame(raf)
      raf = 0
      sparkles.length = 0
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight)
    }

    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[70] h-full w-full" />
}

export function CursorSparkles() {
  // "hover: hover" + "pointer: fine" = a real mouse or trackpad (not a touch screen).
  const hasMouse = useMediaQuery('(hover: hover) and (pointer: fine)')
  const reduceMotion = useReducedMotion()
  if (!hasMouse || reduceMotion) return null
  return <SparkleCanvas />
}
