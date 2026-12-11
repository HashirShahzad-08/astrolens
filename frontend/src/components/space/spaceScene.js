// The 3D star field behind every page (used by SpaceBackground.jsx), drawn with three.js.
//
// This file (and three.js) is downloaded only on larger screens with WebGL, after the page
// has appeared, as its own separate file, so the first page load is not slower.
//
// How it works, in simple words:
//   - A few thousand stars are spread through a deep box of space in front of the camera.
//     They are ONE object (Points) drawn in ONE draw call by a tiny shader program.
//   - The camera glides forward very slowly. Instead of moving thousands of stars every frame,
//     the shader moves them all at once (one number, uTravel) and stars that pass the camera
//     reappear far away, so the field never runs out.
//   - Near stars move more than far ones when the camera shifts (real parallax). The mouse and
//     scrolling shift the camera a little, smoothly.
//   - Frames are drawn only when needed: up to 60 per second while the view is easing after a
//     mouse move or scroll, 30 per second for the slow drift, and NONE while the tab is hidden
//     or the canvas is off screen.
//   - destroy() frees the geometry, the shader and the renderer from the graphics card.
// Decorative only: it shows no data.
import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
} from 'three'

// ---- Settings (simple numbers, easy to tweak) ----
const DEPTH = 140 // how deep the box of stars is (scene units)
const SPREAD = 70 // how far the stars reach left/right and up/down
const DRIFT_SPEED = 0.35 // scene units per second the camera glides forward (very slow)
const SWAY = 0.8 // how far the camera sways sideways over time
const POINTER_SHIFT = 1.2 // how far the camera follows the mouse
const SCROLL_SHIFT = 0.0025 // camera moves this much per scrolled pixel...
const SCROLL_LIMIT = 4 // ...but never more than this
const EASE_PER_SECOND = 3 // how quickly the camera catches up with the mouse/scroll
const DRIFT_FPS = 30 // frames per second when only the slow drift is moving
// Star colours: neutral and warm whites only, like the 2D star field (no blue tint).
const COLOURS = [
  [1, 1, 1],
  [1, 1, 1],
  [0.95, 0.95, 0.95],
  [1, 0.96, 0.89],
  [1, 0.9, 0.78],
]

const VERTEX = /* glsl */ `
  uniform float uTravel;     // how far the camera has glided forward
  uniform float uDepth;
  uniform float uPixelRatio;
  attribute float aSize;     // star size (bigger = brighter star)
  attribute float aBright;   // star brightness 0..1
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec3 p = position;
    // Wrap around: a star that passes the camera reappears at the far end of the box.
    p.z = mod(p.z + uTravel, uDepth) - uDepth;
    vec4 viewPosition = modelViewMatrix * vec4(p, 1.0);
    float distance = -viewPosition.z;
    // Nearer stars look a little bigger, but never become blobs.
    gl_PointSize = clamp(aSize * uPixelRatio * (60.0 / max(distance, 1.0)), 1.5 * uPixelRatio, 3.5 * uPixelRatio);
    // Fade in at the far end and out very close, so wrapping never "pops".
    // (smoothstep needs its low edge first, so "1.0 - smoothstep" is used to fade OUT.)
    float fade = (1.0 - smoothstep(uDepth * 0.75, uDepth, distance)) * smoothstep(1.0, 6.0, distance);
    vAlpha = aBright * fade;
    vColor = aColor;
    gl_Position = projectionMatrix * viewPosition;
  }
`
const FRAGMENT = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    // A soft round dot instead of a square.
    float d = length(gl_PointCoord - 0.5);
    float a = vAlpha * pow(1.0 - smoothstep(0.0, 0.5, d), 1.6);
    if (a < 0.004) discard;
    gl_FragColor = vec4(vColor * a, a); // colour already multiplied by alpha
  }
`

// Simple seeded random numbers, so the sky is the same on every visit.
function seededRandom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function makeStars(count) {
  const random = seededRandom(20261211)
  const positions = new Float32Array(count * 3)
  const sizes = new Float32Array(count)
  const brightness = new Float32Array(count)
  const colours = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (random() * 2 - 1) * SPREAD
    positions[i * 3 + 1] = (random() * 2 - 1) * SPREAD * 0.65
    positions[i * 3 + 2] = -random() * DEPTH
    // Like the real sky: most stars faint, some medium, a few bright.
    const kind = random()
    sizes[i] = kind < 0.85 ? 0.8 + random() * 0.8 : kind < 0.98 ? 1.6 + random() * 1.0 : 2.6 + random() * 1.2
    brightness[i] = kind < 0.85 ? 0.4 + random() * 0.35 : kind < 0.98 ? 0.75 + random() * 0.2 : 1
    const colour = COLOURS[Math.floor(random() * COLOURS.length)]
    colours.set(colour, i * 3)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('aSize', new Float32BufferAttribute(sizes, 1))
  geometry.setAttribute('aBright', new Float32BufferAttribute(brightness, 1))
  geometry.setAttribute('aColor', new Float32BufferAttribute(colours, 3))
  return geometry
}

// Builds the scene inside `holder` (a full-screen box).
//   onFail(reason) is called if the graphics card drops the scene ("WebGL context lost");
//   the page then shows the 2D star field instead.
// Returns { destroy }. Throws if WebGL cannot start.
export function createSpaceScene(holder, { onFail } = {}) {
  const canvas = document.createElement('canvas')
  canvas.style.display = 'block'
  canvas.style.width = '100%'
  canvas.style.height = '100%'

  // alpha: transparent, so the page's own black (index.css) shows through.
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'low-power' })
  renderer.setClearColor(0x000000, 0)

  const scene = new Scene()
  const camera = new PerspectiveCamera(60, 1, 0.5, DEPTH + 10)

  // A few thousand stars (fewer on smaller windows), one draw call.
  const area = window.innerWidth * window.innerHeight
  const count = Math.round(Math.min(4000, Math.max(1800, area / 400)))
  const geometry = makeStars(count)
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uTravel: { value: 0 }, uDepth: { value: DEPTH }, uPixelRatio: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    premultipliedAlpha: true, // the shader already multiplies the colour by alpha (do not do it twice)
  })
  const stars = new Points(geometry, material)
  stars.frustumCulled = false // the shader moves the stars, so three.js cannot know where they are
  scene.add(stars)
  holder.appendChild(canvas)

  // ---- Size: sharp, but at most 2x pixels (1.5x on smaller screens) ----
  function resize() {
    const width = window.innerWidth
    const height = window.innerHeight
    const ratio = Math.min(window.devicePixelRatio || 1, width < 1024 ? 1.5 : 2)
    renderer.setPixelRatio(ratio)
    renderer.setSize(width, height, false)
    material.uniforms.uPixelRatio.value = ratio
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    needsDraw = true
  }

  // ---- What the camera follows (mouse and scroll), and where it is now ----
  const target = { x: 0, y: 0, scroll: 0 }
  const now = { x: 0, y: 0, scroll: 0 }
  function onPointerMove(event) {
    target.x = (event.clientX / window.innerWidth) * 2 - 1
    target.y = (event.clientY / window.innerHeight) * 2 - 1
    wake()
  }
  function onScroll() {
    target.scroll = Math.min(window.scrollY * SCROLL_SHIFT, SCROLL_LIMIT)
    wake()
  }

  // ---- The frame loop (paused when nothing can be seen) ----
  let frame = 0
  let running = false
  let tabVisible = !document.hidden
  let onScreen = true
  let needsDraw = true
  let lastTime = 0
  let lastDraw = 0
  let travel = 0
  let clock = 0
  const stats = { frames: 0, renderMs: 0 } // for testing: frames drawn and time spent drawing

  function shouldRun() {
    return tabVisible && onScreen
  }
  function wake() {
    if (!running && shouldRun()) start()
  }
  function start() {
    if (running) return
    running = true
    lastTime = performance.now()
    frame = requestAnimationFrame(tick)
  }
  function stop() {
    running = false
    cancelAnimationFrame(frame)
  }

  function tick(time) {
    if (!running) return
    frame = requestAnimationFrame(tick)
    const dt = Math.min((time - lastTime) / 1000, 0.1) // seconds since the last tick (capped after a pause)
    lastTime = time
    clock += dt
    travel += DRIFT_SPEED * dt

    // Ease the camera towards the mouse and scroll position.
    const ease = 1 - Math.exp(-EASE_PER_SECOND * dt)
    let easing = false
    for (const key of ['x', 'y', 'scroll']) {
      const gap = target[key] - now[key]
      if (Math.abs(gap) > 0.0005) easing = true
      now[key] += gap * ease
    }

    // While easing: every frame (smooth). Drift only: 30 frames per second is plenty.
    if (!easing && !needsDraw && time - lastDraw < 1000 / DRIFT_FPS) return
    draw(time)
  }

  function draw(time) {
    camera.position.x = Math.sin(clock * 0.05) * SWAY + now.x * POINTER_SHIFT
    camera.position.y = Math.cos(clock * 0.037) * SWAY * 0.6 - now.y * POINTER_SHIFT * 0.6 - now.scroll
    camera.position.z = 0
    camera.lookAt(camera.position.x * 0.3, camera.position.y * 0.3, -DEPTH)
    material.uniforms.uTravel.value = travel % DEPTH
    const started = performance.now()
    renderer.render(scene, camera)
    stats.renderMs += performance.now() - started
    stats.frames += 1
    lastDraw = time
    needsDraw = false
    // Every 30 frames, write the numbers on the canvas (cheap; read by the UI tests).
    if (stats.frames % 30 === 0) {
      canvas.dataset.frames = String(stats.frames)
      canvas.dataset.avgRenderMs = (stats.renderMs / stats.frames).toFixed(3)
    }
  }

  // ---- Pause when the tab is hidden or the canvas is off screen ----
  function onVisibility() {
    tabVisible = !document.hidden
    if (shouldRun()) start()
    else stop()
  }
  const observer = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting
    if (shouldRun()) start()
    else stop()
  })
  observer.observe(canvas)

  // ---- Resize (after resizing has stopped for a moment) ----
  let resizeTimer
  function onResize() {
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => {
      resize()
      wake()
    }, 150)
  }

  // ---- The graphics card can drop the scene (driver reset, too many 3D pages) ----
  function onContextLost(event) {
    event.preventDefault()
    stop()
    onFail?.('context-lost')
  }

  canvas.addEventListener('webglcontextlost', onContextLost)
  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onResize)
  document.addEventListener('visibilitychange', onVisibility)

  resize()
  onScroll()
  now.scroll = target.scroll // start where the page already is, without a swoop
  draw(performance.now()) // the first frame right away
  if (shouldRun()) start()

  function destroy() {
    stop()
    clearTimeout(resizeTimer)
    observer.disconnect()
    canvas.removeEventListener('webglcontextlost', onContextLost)
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('scroll', onScroll)
    window.removeEventListener('resize', onResize)
    document.removeEventListener('visibilitychange', onVisibility)
    scene.remove(stars)
    geometry.dispose()
    material.dispose()
    renderer.dispose()
    canvas.remove()
  }

  return { destroy }
}
