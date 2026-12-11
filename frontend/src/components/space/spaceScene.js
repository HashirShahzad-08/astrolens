// The 3D star field behind every page (used by SpaceBackground.jsx), drawn with three.js.
//
// This file (and three.js) is downloaded only on larger screens with WebGL, after the page
// has appeared, as its own separate file, so the first page load is not slower.
//
// How it works, in simple words:
//   - A few thousand stars are spread through a deep box of space in front of the camera.
//     They are ONE object (Points) drawn in ONE draw call by a tiny shader program.
//   - Like the real sky, most stars are tiny, some are medium and a few are big and bright
//     (with a soft glow). About one star in five twinkles gently; the shader works out the
//     twinkle from the time, so JavaScript never touches the stars one by one.
//   - The camera glides forward very slowly. Instead of moving thousands of stars every frame,
//     the shader moves them all at once (one number, uTravel) and stars that pass the camera
//     reappear far away, so the field never runs out.
//   - Near stars move more than far ones when the camera shifts (real parallax). The mouse and
//     scrolling shift the camera a little, smoothly.
//   - At most 30 frames per second while visible, and NONE while the tab is hidden or the
//     canvas is off screen. (With "reduce motion" switched on, this file is not used at all:
//     SpaceBackground shows the still 2D stars instead.)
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

// ======================= SETTINGS: change these to tune the sky =======================
// Star sizes, in screen pixels for a star at middle distance (nearer stars look a bit
// bigger, farther ones a bit smaller). Bigger numbers = bigger stars.
const SMALL_STAR_SIZE = [0.9, 1.5] // [smallest, largest] for the many tiny stars
const MEDIUM_STAR_SIZE = [1.8, 2.6]
const LARGE_STAR_SIZE = [3.0, 4.2] // the few big ones; these also get a soft glow
// How many stars of each kind (the rest, here 80%, are small).
const MEDIUM_SHARE = 0.17 // 17% medium
const LARGE_SHARE = 0.03 // 3% large
// Overall brightness of all stars (0.5 = half as bright, 1 = normal).
const STAR_BRIGHTNESS = 1
// Twinkle: which share of each kind twinkles (about 18% of all stars with these numbers)...
const TWINKLE_SHARE = { small: 0.15, medium: 0.25, large: 0.6 }
// ...how strongly (0 = not at all, 1 = fades out completely at its dimmest moment)...
const TWINKLE_STRENGTH = 0.55
// ...and how slowly: one soft pulse takes between these many seconds.
const TWINKLE_SECONDS = [3, 9]
// Motion
const DRIFT_SPEED = 0.35 // scene units per second the camera glides forward (very slow)
const SWAY = 0.8 // how far the camera sways sideways over time
const POINTER_SHIFT = 1.2 // how far the camera follows the mouse
const SCROLL_SHIFT = 0.0025 // camera moves this much per scrolled pixel...
const SCROLL_LIMIT = 4 // ...but never more than this
const EASE_PER_SECOND = 3 // how quickly the camera catches up with the mouse/scroll
const FPS = 30 // frames per second while visible (never more)
// The box of space the stars live in
const DEPTH = 140 // how deep the box of stars is (scene units)
const SPREAD = 70 // how far the stars reach left/right and up/down
// Star colours: almost all pure white; a few very slightly warm or cool (the sky stays black).
const COLOURS = [
  [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1],
  [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1],
  [1, 0.95, 0.88], // slightly warm
  [0.93, 0.96, 1], // slightly cool
]
// =======================================================================================

const VERTEX = /* glsl */ `
  uniform float uTravel;     // how far the camera has glided forward
  uniform float uTime;       // seconds since start (for the twinkle)
  uniform float uDepth;
  uniform float uPixelRatio;
  attribute float aSize;     // star size in screen pixels at middle distance
  attribute float aBright;   // star brightness 0..1
  attribute float aGlow;     // 0 = plain dot, 1 = big star with a soft glow
  attribute vec3 aTwinkle;   // x: strength (0 = steady), y: speed, z: phase (its own start point)
  attribute vec3 aColor;
  varying float vAlpha;
  varying float vSize;       // the point's size on screen, in pixels
  varying float vSigma;      // how wide the star's soft dot is, in pixels
  varying float vGlow;
  varying vec3 vColor;
  void main() {
    vec3 p = position;
    // Wrap around: a star that passes the camera reappears at the far end of the box.
    p.z = mod(p.z + uTravel, uDepth) - uDepth;
    vec4 viewPosition = modelViewMatrix * vec4(p, 1.0);
    float dist = -viewPosition.z; // how far the star is from the camera
    // Perspective: nearer stars a little bigger, farther ones a little smaller (within limits).
    float depthScale = clamp(40.0 / max(dist, 1.0), 0.6, 1.4);
    float diameter = aSize * depthScale * uPixelRatio; // how big the star looks, in pixels
    // Each star is a soft dot that fades smoothly from its centre (never smaller than about
    // one pixel). Its light is spread over a few pixels, so as it drifts across the pixel grid
    // it does not flicker; only the stars that are meant to twinkle change brightness.
    vSigma = max(diameter * 0.4, 0.45);
    // The point must hold the whole soft dot, and the glow around big stars.
    gl_PointSize = max(diameter * (1.0 + 1.5 * aGlow), vSigma * 6.0) + 2.0;
    vSize = gl_PointSize;
    vGlow = aGlow;
    // Fade in at the far end and out very close, so wrapping never "pops".
    // (smoothstep needs its low edge first, so "1.0 - smoothstep" is used to fade OUT.)
    float fade = (1.0 - smoothstep(uDepth * 0.75, uDepth, dist)) * smoothstep(1.0, 6.0, dist);
    // Twinkle: a slow, soft pulse in brightness only (steady stars have strength 0).
    float twinkle = 1.0 - aTwinkle.x * (0.5 + 0.5 * sin(uTime * aTwinkle.y + aTwinkle.z));
    vAlpha = aBright * fade * twinkle;
    vColor = aColor;
    gl_Position = projectionMatrix * viewPosition;
  }
`
const FRAGMENT = /* glsl */ `
  varying float vAlpha;
  varying float vSize;
  varying float vSigma;
  varying float vGlow;
  varying vec3 vColor;
  void main() {
    float r = length(gl_PointCoord - 0.5) * vSize; // distance from the star's centre, in pixels
    // The star: a round, soft dot (bright centre, smooth fade outwards).
    float star = exp(-0.5 * r * r / (vSigma * vSigma));
    // The glow: only on big stars (vGlow = 1), gentle and fading to nothing at the edge.
    float glow = vGlow * 0.3 * pow(max(1.0 - r / (0.5 * vSize), 0.0), 2.0);
    float a = vAlpha * max(star, glow);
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
  const between = ([low, high]) => low + random() * (high - low)
  const positions = new Float32Array(count * 3)
  const sizes = new Float32Array(count)
  const brightness = new Float32Array(count)
  const glows = new Float32Array(count)
  const twinkles = new Float32Array(count * 3)
  const colours = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (random() * 2 - 1) * SPREAD
    positions[i * 3 + 1] = (random() * 2 - 1) * SPREAD * 0.65
    positions[i * 3 + 2] = -random() * DEPTH
    // Like the real sky: most stars small and faint, some medium, a few big and bright.
    const roll = random()
    const kind = roll < LARGE_SHARE ? 'large' : roll < LARGE_SHARE + MEDIUM_SHARE ? 'medium' : 'small'
    if (kind === 'large') {
      sizes[i] = between(LARGE_STAR_SIZE)
      brightness[i] = 1
      glows[i] = 1
    } else if (kind === 'medium') {
      sizes[i] = between(MEDIUM_STAR_SIZE)
      brightness[i] = between([0.7, 0.95])
    } else {
      sizes[i] = between(SMALL_STAR_SIZE)
      brightness[i] = between([0.4, 0.75])
    }
    brightness[i] *= STAR_BRIGHTNESS
    // Some stars twinkle, each with its own speed and starting point; big ones twinkle most.
    if (random() < TWINKLE_SHARE[kind]) {
      const strength = TWINKLE_STRENGTH * (kind === 'large' ? 1 : kind === 'medium' ? 0.75 : 0.6)
      twinkles[i * 3] = strength * between([0.7, 1])
      twinkles[i * 3 + 1] = (Math.PI * 2) / between(TWINKLE_SECONDS)
      twinkles[i * 3 + 2] = random() * Math.PI * 2
    }
    colours.set(COLOURS[Math.floor(random() * COLOURS.length)], i * 3)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('aSize', new Float32BufferAttribute(sizes, 1))
  geometry.setAttribute('aBright', new Float32BufferAttribute(brightness, 1))
  geometry.setAttribute('aGlow', new Float32BufferAttribute(glows, 1))
  geometry.setAttribute('aTwinkle', new Float32BufferAttribute(twinkles, 3))
  geometry.setAttribute('aColor', new Float32BufferAttribute(colours, 3))
  return geometry
}

// Builds the scene inside `holder` (a full-screen box), on a brand-new canvas every time
// (React may build, destroy and build again in development: nothing is ever reused).
//   onReady()        the first frames were really drawn (only then may the 2D stars go away)
//   onLost()         the graphics card dropped the scene ("WebGL context lost")
//   onError(reason)  the scene cannot work here (for example its shader did not compile)
//   log(message)     notes for the browser console in development (what happened and why)
// Returns { destroy }. Throws if WebGL cannot start.
export function createSpaceScene(holder, { onReady, onLost, onError, log = () => {} } = {}) {
  const canvas = document.createElement('canvas')
  canvas.style.display = 'block'
  canvas.style.width = '100%'
  canvas.style.height = '100%'

  // alpha: transparent, so the page's own black (index.css) shows through.
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'low-power' })
  renderer.setClearColor(0x000000, 0)
  // If the shader program cannot be built, three.js would only log it and draw nothing.
  // Report it instead, so the page keeps the 2D stars.
  let broken = false
  renderer.debug.onShaderError = () => {
    broken = true
    log('the star shader did not compile on this graphics card')
    queueMicrotask(() => onError?.('shader-error'))
  }

  const scene = new Scene()
  const camera = new PerspectiveCamera(60, 1, 0.5, DEPTH + 10)

  // A few thousand stars (fewer on smaller windows), one draw call.
  const area = window.innerWidth * window.innerHeight
  const count = Math.round(Math.min(4000, Math.max(1800, area / 400)))
  const geometry = makeStars(count)
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uTravel: { value: 0 }, uTime: { value: 0 }, uDepth: { value: DEPTH }, uPixelRatio: { value: 1 } },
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
  }

  // ---- What the camera follows (mouse and scroll), and where it is now ----
  const target = { x: 0, y: 0, scroll: 0 }
  const now = { x: 0, y: 0, scroll: 0 }
  function onPointerMove(event) {
    target.x = (event.clientX / window.innerWidth) * 2 - 1
    target.y = (event.clientY / window.innerHeight) * 2 - 1
  }
  function onScroll() {
    target.scroll = Math.min(window.scrollY * SCROLL_SHIFT, SCROLL_LIMIT)
  }

  // ---- The frame loop: at most 30 frames per second, paused when nothing can be seen ----
  let frame = 0
  let running = false
  let tabVisible = !document.hidden
  let onScreen = true
  let lastDraw = 0
  let travel = 0
  let clock = 0
  const stats = { frames: 0, renderMs: 0 } // for testing: frames drawn and time spent drawing

  function shouldRun() {
    return tabVisible && onScreen
  }
  function start() {
    if (running) return
    running = true
    lastDraw = performance.now()
    frame = requestAnimationFrame(tick)
  }
  function stop() {
    running = false
    cancelAnimationFrame(frame)
  }

  function tick(time) {
    if (!running) return
    frame = requestAnimationFrame(tick)
    // Skip screen refreshes until 1/30 s has passed (a little early is fine: screens refresh
    // in steps of about 16.7 ms, so waiting for the full 33.3 ms could halve the rate).
    if (time - lastDraw < 1000 / FPS - 4) return
    const dt = Math.min((time - lastDraw) / 1000, 0.1) // seconds since the last frame (capped after a pause)
    lastDraw = time
    clock += dt
    travel += DRIFT_SPEED * dt
    // Ease the camera towards the mouse and scroll position.
    const ease = 1 - Math.exp(-EASE_PER_SECOND * dt)
    for (const key of ['x', 'y', 'scroll']) now[key] += (target[key] - now[key]) * ease
    draw()
  }

  function draw() {
    camera.position.x = Math.sin(clock * 0.05) * SWAY + now.x * POINTER_SHIFT
    camera.position.y = Math.cos(clock * 0.037) * SWAY * 0.6 - now.y * POINTER_SHIFT * 0.6 - now.scroll
    camera.position.z = 0
    camera.lookAt(camera.position.x * 0.3, camera.position.y * 0.3, -DEPTH)
    material.uniforms.uTravel.value = travel % DEPTH
    material.uniforms.uTime.value = clock
    const started = performance.now()
    renderer.render(scene, camera)
    stats.renderMs += performance.now() - started
    stats.frames += 1
    if (stats.frames === 2 && !broken) onReady?.() // really drawing: the 2D stars may go
    // Every 30 frames, write the numbers on the canvas (cheap; read by the UI tests).
    if (stats.frames % 30 === 0) {
      canvas.dataset.frames = String(stats.frames)
      canvas.dataset.avgRenderMs = (stats.renderMs / stats.frames).toFixed(3)
    }
  }

  // ---- Pause when the tab is hidden or the canvas is off screen ----
  function update() {
    const wasRunning = running
    if (shouldRun()) start()
    else stop()
    if (wasRunning !== running) log(running ? 'drawing' : `paused (${tabVisible ? 'canvas off screen' : 'tab hidden'}), not a failure`)
  }
  function onVisibility() {
    tabVisible = !document.hidden
    update()
  }
  const observer = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting
    update()
  })
  observer.observe(canvas)

  // ---- Resize (after resizing has stopped for a moment) ----
  let resizeTimer
  function onResize() {
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => {
      resize()
      if (!running) draw() // keep the picture right even while paused
    }, 150)
  }

  // ---- The graphics card can drop the scene (driver reset, too many 3D pages) ----
  function onContextLost() {
    stop()
    log('WebGL context lost (the graphics card dropped the scene)')
    onLost?.()
  }

  canvas.addEventListener('webglcontextlost', onContextLost)
  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onResize)
  document.addEventListener('visibilitychange', onVisibility)

  resize()
  onScroll()
  now.scroll = target.scroll // start where the page already is, without a swoop
  draw() // the first frame right away
  update()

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
    // Free the graphics card at once (this canvas is never reused); skip it if already lost.
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss()
    canvas.remove()
  }

  return { destroy }
}
