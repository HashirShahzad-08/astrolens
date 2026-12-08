// The 3D scene for Planet3D.jsx: Jupiter, its glow, the light and the camera (three.js).
// This file is loaded only when the 3D planet is shown (Planet3D imports it with import()),
// and it imports only the parts of three.js it needs, so the download stays smaller.
import {
  AmbientLight,
  BackSide,
  Color,
  DirectionalLight,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  TextureLoader,
  Vector3,
  WebGLRenderer,
} from 'three'

// ---- Scene settings (simple numbers, easy to tweak) ----
const SECONDS_PER_TURN = 60 // for effect: the real Jupiter turns once in about 10 hours
const AXIAL_TILT_DEG = 3.1 // Jupiter's real axial tilt (small)
const CAMERA_ELEVATION_DEG = 6 // look slightly down on the planet, so it reads as a ball
const CAMERA_DISTANCE = 5.7 // with a 22° lens, the planet fills about 92% of the canvas
const CAMERA_FOV_DEG = 22
const ATMOSPHERE_RADIUS = 1.08 // the glow shell, 8% bigger than the planet (radius 1)
// Where the sunlight comes FROM (x = right, y = up, z = towards the viewer): from the
// upper left, mostly from the side, so the planet darkens towards a night side on the
// right (the edge between day and night sits about 15° right of the planet's centre).
const SUN_DIRECTION = [-1, 0.3, 0.27]
// Which map column faces us at the start: the Great Red Spot (measured on the map: 37% from
// the left edge), placed 40° left of centre on the lit side, so it is in view when the page opens.
const START_ROTATION_DEG = -40 + 90 - 360 * 0.368

// ---- The glow around the rim (a tiny shader program that runs on the graphics card) ----
// It is drawn on the BACK of a slightly bigger sphere, so it only shows in the ring
// around the planet. t = 1 at the planet's edge and 0 at the glow's outer edge.
// The glow is strongest on the sunlit side and almost gone on the night side.
const GLOW_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const GLOW_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uSun;    // direction to the sun, as seen by the camera
  uniform float uEdge;  // sqrt(1 - 1/R^2): the value of -normal.z at the planet's edge
  varying vec3 vNormal;
  void main() {
    vec3 n = normalize(vNormal);
    float t = clamp(-n.z / uEdge, 0.0, 1.0);
    float glow = t * t;
    float sunSide = smoothstep(-0.3, 0.6, dot(normalize(n.xy + vec2(1e-5)), normalize(uSun.xy)));
    float alpha = glow * mix(0.05, 0.55, sunSide);
    gl_FragColor = vec4(uColor * alpha, alpha); // colour already multiplied by alpha
  }
`

// Creates the renderer, camera, lights, planet and glow inside `holder`.
// Returns { start, stop, destroy }. Throws (rejects) if WebGL or the texture fails.
export async function buildScene(holder, textureUrl, onContextLost) {
  const canvas = document.createElement('canvas')
  canvas.style.display = 'block'
  canvas.style.width = '100%'
  canvas.style.height = '100%'

  // antialias = smooth edges; alpha = transparent background, so the page's black shows through
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)) // sharp, but never more than 2x
  renderer.outputColorSpace = SRGBColorSpace
  renderer.setClearColor(0x000000, 0)

  // The map, with high-quality filtering: mipmaps (smaller copies for far-away detail) and
  // anisotropic filtering (keeps the bands sharp where the surface curves away near the edge).
  let texture
  try {
    texture = await new TextureLoader().loadAsync(textureUrl)
  } catch (error) {
    renderer.dispose()
    renderer.forceContextLoss()
    throw error
  }
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy()
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter

  const scene = new Scene()

  const camera = new PerspectiveCamera(CAMERA_FOV_DEG, 1, 0.1, 50)
  const elevation = MathUtils.degToRad(CAMERA_ELEVATION_DEG)
  camera.position.set(0, Math.sin(elevation) * CAMERA_DISTANCE, Math.cos(elevation) * CAMERA_DISTANCE)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()

  // Soft sunlight from one side and a tiny bit of ambient light, so the night side is
  // very dark but not a hard cut-out.
  const sunDirection = new Vector3(...SUN_DIRECTION).normalize()
  const sun = new DirectionalLight(0xffffff, 3.4)
  sun.position.copy(sunDirection)
  scene.add(sun, new AmbientLight(0xffffff, 0.03))

  // The planet: a smooth sphere. Our map file has its rows re-spaced for the flat CSS planet
  // (row height ~ cos(latitude), see CREDITS.md), so each point's map row is set from its
  // height: v = (y + 1) / 2. That puts every cloud band back at its real latitude.
  const planetGeometry = new SphereGeometry(1, 128, 64)
  const position = planetGeometry.attributes.position
  const uv = planetGeometry.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setY(i, (position.getY(i) + 1) / 2)
  const planetMaterial = new MeshStandardMaterial({ map: texture, roughness: 1, metalness: 0 })
  const planet = new Mesh(planetGeometry, planetMaterial)
  planet.rotation.y = MathUtils.degToRad(START_ROTATION_DEG)

  // The small axial tilt: the planet spins inside a slightly tilted group.
  const tilt = new Group()
  tilt.rotation.z = MathUtils.degToRad(AXIAL_TILT_DEG)
  tilt.add(planet)
  scene.add(tilt)

  // The glow around the rim (see GLOW_FRAGMENT above).
  const glowGeometry = new SphereGeometry(ATMOSPHERE_RADIUS, 96, 48)
  const glowMaterial = new ShaderMaterial({
    vertexShader: GLOW_VERTEX,
    fragmentShader: GLOW_FRAGMENT,
    uniforms: {
      uColor: { value: new Color(1, 0.95, 0.88) }, // warm white, like sunlit haze
      uSun: { value: sunDirection.clone().transformDirection(camera.matrixWorldInverse) },
      uEdge: { value: Math.sqrt(1 - 1 / ATMOSPHERE_RADIUS ** 2) },
    },
    side: BackSide,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
  })
  scene.add(new Mesh(glowGeometry, glowMaterial))

  // Match the canvas to its box (and redraw) whenever the box changes size.
  function resize() {
    const width = holder.clientWidth
    const height = holder.clientHeight
    if (!width || !height) return
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
  }
  const resizeObserver = new ResizeObserver(resize)

  // If the graphics card resets, give up and let the parent show the CSS planet.
  const handleContextLost = () => onContextLost()
  canvas.addEventListener('webglcontextlost', handleContextLost)

  holder.appendChild(canvas)
  resizeObserver.observe(holder)
  resize()

  // The animation loop: turn by the time since the last frame, so the speed is the same
  // on 60 Hz and 120 Hz screens. It runs only between start() and stop().
  let frame = 0
  let lastTime = 0
  function tick(now) {
    frame = requestAnimationFrame(tick)
    const seconds = lastTime ? Math.min((now - lastTime) / 1000, 0.1) : 0
    lastTime = now
    planet.rotation.y += (seconds * 2 * Math.PI) / SECONDS_PER_TURN
    renderer.render(scene, camera)
  }

  return {
    start() {
      if (frame) return
      lastTime = 0
      frame = requestAnimationFrame(tick)
    },
    stop() {
      cancelAnimationFrame(frame)
      frame = 0
    },
    destroy() {
      cancelAnimationFrame(frame)
      frame = 0
      resizeObserver.disconnect()
      canvas.removeEventListener('webglcontextlost', handleContextLost)
      planetGeometry.dispose()
      planetMaterial.dispose()
      texture.dispose()
      glowGeometry.dispose()
      glowMaterial.dispose()
      renderer.dispose()
      renderer.forceContextLoss() // free the graphics card's memory right away
      canvas.remove()
    },
  }
}
