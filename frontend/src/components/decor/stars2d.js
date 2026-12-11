// The 2D star field's drawing code (used by StarField.jsx). It is downloaded right after the
// page appears, as its own small file, so the first page load stays small.
//
// To look real, stars vary in size, brightness and colour (white to warm white): most are
// tiny, some medium with a small halo, and a few bright ones get a soft glow and faint
// diffraction spikes, like in telescope photos.
// Twinkle (not with "reduce motion"): about one star in five sits on a second canvas that is
// redrawn a few times per second, each star a little brighter or dimmer (a slow, soft pulse
// with its own speed and starting point). Browsers pause this by themselves in hidden tabs.

// ======== SETTINGS: change these to tune the 2D stars ========
const MEDIUM_SHARE = 0.17 // 17% medium stars
const LARGE_SHARE = 0.03 // 3% bright stars (the rest, 80%, are tiny)
const TWINKLE_SHARE = { small: 0.15, medium: 0.25, large: 0.6 } // share of each kind that twinkles
const TWINKLE_STRENGTH = 0.4 // 0 = no twinkle, 1 = fades out completely at its dimmest
const TWINKLE_SECONDS = [3, 9] // one soft pulse takes between these many seconds
const TWINKLE_FPS = 12 // redraws per second (the pulse is slow, so this is plenty)
// ==============================================================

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

// The list of stars for this window size (always the same for the same size).
function makeStars(width, height) {
  const random = seededRandom(20260712)
  const count = Math.min(700, Math.round((width * height) / 2600))
  const stars = []
  for (let i = 0; i < count; i++) {
    const roll = random()
    const kind = roll < LARGE_SHARE ? 'large' : roll < LARGE_SHARE + MEDIUM_SHARE ? 'medium' : 'small'
    const star = {
      kind,
      x: random() * width,
      y: random() * height,
      colour: STAR_COLOURS[Math.floor(random() * STAR_COLOURS.length)],
      r: kind === 'small' ? 0.25 + random() * 0.55 : kind === 'medium' ? 0.7 + random() * 0.7 : 1.3 + random() * 0.9,
      alpha: 0.18 + random() * 0.4, // only used by small stars
      spike: 7 + random() * 6, // only used by large stars
      twinkle: null,
    }
    if (random() < TWINKLE_SHARE[kind]) {
      const seconds = TWINKLE_SECONDS[0] + random() * (TWINKLE_SECONDS[1] - TWINKLE_SECONDS[0])
      star.twinkle = { strength: TWINKLE_STRENGTH * (0.6 + random() * 0.4), speed: (Math.PI * 2) / seconds, phase: random() * Math.PI * 2 }
    }
    stars.push(star)
  }
  return stars
}

// Draws one star. `light` (0..1) dims it, for the twinkle.
function drawStar(ctx, star, light = 1) {
  const { x, y, r, colour } = star
  ctx.globalAlpha = light
  if (star.kind === 'small') {
    // most stars: tiny and faint
    ctx.fillStyle = `rgba(${colour},${star.alpha})`
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  } else if (star.kind === 'medium') {
    // some medium stars with a small halo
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
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 7)
    glow.addColorStop(0, `rgba(${colour},0.6)`)
    glow.addColorStop(0.35, `rgba(${colour},0.12)`)
    glow.addColorStop(1, `rgba(${colour},0)`)
    ctx.fillStyle = glow
    ctx.fillRect(x - r * 7, y - r * 7, r * 14, r * 14)
    const spike = r * star.spike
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
  ctx.globalAlpha = 1
}

// Makes the canvas the size of the window (sharp, at most 2x pixels) and returns its pen.
function prepareCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(window.innerWidth * dpr)
  canvas.height = Math.round(window.innerHeight * dpr)
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  return ctx
}

// Draws the sky on `canvas`. With `twinkleCanvas`, the twinkling stars go there and start
// twinkling; without it, every star is drawn still. Returns a function that stops the twinkle.
export function paintSky(canvas, twinkleCanvas) {
  const stars = makeStars(window.innerWidth, window.innerHeight)
  const ctx = prepareCanvas(canvas)
  for (const star of stars) if (!twinkleCanvas || !star.twinkle) drawStar(ctx, star)
  if (!twinkleCanvas) return () => {}

  const twinkling = stars.filter((star) => star.twinkle)
  const tctx = prepareCanvas(twinkleCanvas)
  let frame = 0
  let last = -Infinity
  function tick(time) {
    frame = requestAnimationFrame(tick)
    if (time - last < 1000 / TWINKLE_FPS - 4) return
    last = time
    const seconds = time / 1000
    tctx.clearRect(0, 0, window.innerWidth, window.innerHeight)
    for (const star of twinkling) {
      const { strength, speed, phase } = star.twinkle
      drawStar(tctx, star, 1 - strength * (0.5 + 0.5 * Math.sin(seconds * speed + phase)))
    }
  }
  frame = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(frame)
}
