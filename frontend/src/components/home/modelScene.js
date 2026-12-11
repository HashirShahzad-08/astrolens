// A NASA 3D model, drawn with three.js (used by NasaModel.jsx; the models and their settings are
// listed in nasaModels.js). This file, three.js and the model loaders are downloaded only when a
// section with a model comes near the screen, as their own separate files.
//
// In simple words:
//   - The model (a .glb file from NASA's 3D resources, in public/models/) is loaded, centred and
//     scaled so it fits the square.
//   - Soft lights from three sides make it look solid, on a transparent background (the page
//     stays pure black behind it).
//   - It turns once every 60 s, like the Jupiter and the galaxy above it. With still = true
//     (phones, "reduce motion") it is drawn once, in a fixed pose, and never animated.
//   - It draws only while on screen and while the tab is visible, at most 30 frames per second.
//   - destroy() frees everything; every call builds on a brand-new canvas (safe for React's
//     StrictMode, which builds, destroys and builds again in development).
import {
  ACESFilmicToneMapping,
  Box3,
  DirectionalLight,
  Group,
  HemisphereLight,
  PMREMGenerator,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

// The model is compressed with Draco. DRACOLoader brings its own decoder files (Vite copies them into the build).
const SECONDS_PER_TURN = 60
const FPS = 30
const MARGIN = 1.02 // never so large that any part leaves the frame (2% spare)

// The default look. Each model can change any of these (see nasaModels.js).
const DEFAULT_LOOK = {
  tilt: 0.35, // radians: a three-quarter view from slightly above
  startAngle: -0.6, // radians: the starting angle (also the still pose)
  zoom: 1.18, // drawn this much larger than a plain "fits at any angle" circle, if it still fits
  lower: 0, // move the model down by this share of its size
  exposure: 0.7, // overall brightness (tone mapping keeps highlights from turning pure white)
  fill: 0.6, // soft light from all around
  key: 3, // warm main light from the upper left
  rim: 2.4, // cool, slightly blue light on the shaded edge
  warm: 0, // faint warm fill light from the lower front (0 = off)
  // How shiny each part is: the first rule whose `match` fits the material's name wins.
  // envMapIntensity = how strongly a part reflects the soft "studio" around it.
  surfaces: [],
  otherSurface: { envMapIntensity: 0.2 },
  hide: null, // parts to leave out, by name (stray pieces in a model file)
}

// Builds the scene inside `holder` (a square box). Returns { destroy }.
//   url      = the .glb file
//   look     = framing and light settings (see DEFAULT_LOOK)
//   still    = draw once in a fixed pose (no animation)
//   onReady  = the model is loaded and the first frame is drawn
//   onError  = something failed (download, WebGL, graphics card dropped the scene)
export function createModelScene(holder, { url, look: lookSettings, still = false, onReady, onError } = {}) {
  const look = { ...DEFAULT_LOOK, ...lookSettings }
  const canvas = document.createElement('canvas')
  canvas.style.display = 'block'
  canvas.style.width = '100%'
  canvas.style.height = '100%'

  // Transparent background, so the page's own black shows through.
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
  renderer.outputColorSpace = SRGBColorSpace
  renderer.setClearColor(0x000000, 0)
  // Tone mapping softens the brightest highlights, so nothing turns pure white.
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = look.exposure

  const scene = new Scene()
  const camera = new PerspectiveCamera(30, 1, 0.1, 100)
  const turntable = new Group() // turns around its vertical axis
  turntable.rotation.x = look.tilt
  scene.add(turntable)

  // A soft, blurred "studio room" that shiny parts reflect (made in code, no image file).
  const pmrem = new PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const environment = pmrem.fromScene(room, 0.04).texture
  room.dispose()
  pmrem.dispose()
  scene.environment = environment

  // Lighting: a gentle light from all around, a warm main light, a cool bluish rim light.
  // The lights stay still while the model turns, so the highlights glide across it.
  scene.add(new HemisphereLight(0xffffff, 0x1a1a1a, look.fill))
  const key = new DirectionalLight(0xfff4e6, look.key)
  key.position.set(-3, 4, 5)
  scene.add(key)
  const rim = new DirectionalLight(0xa9c4ff, look.rim) // cool, slightly blue light on the shaded edge
  rim.position.set(4, 1, -5)
  scene.add(rim)
  if (look.warm > 0) {
    const warm = new DirectionalLight(0xffc98f, look.warm)
    warm.position.set(-2, -3, 4)
    scene.add(warm)
  }

  let destroyed = false
  let model = null
  let frame = 0
  let lastDraw = 0
  let tabVisible = !document.hidden
  let onScreen = true

  function resize() {
    const width = holder.clientWidth || 1
    const height = holder.clientHeight || 1
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth < 1024 ? 1.5 : 2))
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }
  function draw() {
    renderer.render(scene, camera)
  }

  // ---- The animation loop (not used when still) ----
  function tick(time) {
    frame = requestAnimationFrame(tick)
    if (time - lastDraw < 1000 / FPS - 4) return
    const seconds = lastDraw ? Math.min((time - lastDraw) / 1000, 0.1) : 0
    lastDraw = time
    turntable.rotation.y += (seconds * 2 * Math.PI) / SECONDS_PER_TURN
    draw()
  }
  function update() {
    const shouldRun = !still && model && tabVisible && onScreen && !destroyed
    if (shouldRun && !frame) {
      lastDraw = 0
      frame = requestAnimationFrame(tick)
    } else if (!shouldRun && frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
  }
  function onVisibility() {
    tabVisible = !document.hidden
    update()
  }
  const intersection = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting
    update()
  })
  const resizeObserver = new ResizeObserver(() => {
    resize()
    if (model) draw()
  })
  function onContextLost() {
    cancelAnimationFrame(frame)
    frame = 0
    onError?.('context-lost')
  }

  holder.appendChild(canvas)
  canvas.addEventListener('webglcontextlost', onContextLost)
  document.addEventListener('visibilitychange', onVisibility)
  intersection.observe(canvas)
  resizeObserver.observe(holder)
  resize()

  // ---- Load the model ----
  const draco = new DRACOLoader()
  const loader = new GLTFLoader()
  loader.setDRACOLoader(draco)
  loader.load(
    url,
    (gltf) => {
      draco.dispose() // the decoder is no longer needed
      if (destroyed) {
        disposeObject(gltf.scene)
        return
      }
      model = gltf.scene
      removeParts(model, look.hide)
      setSurfaces(model, look)
      // Centre the model on the turntable.
      const box = new Box3().setFromObject(model)
      const centre = box.getCenter(new Vector3())
      const radius = farthestPoint(model, centre)
      model.position.sub(centre)
      turntable.add(model)
      // Move the camera back until the model fits. The plain "fits inside a circle" distance,
      // made look.zoom times closer, but never closer than what every angle of the turn needs
      // (only the still pose when still), so no part is ever cut off.
      const lift = look.lower * radius
      const circleDistance = (radius / Math.sin((camera.fov * Math.PI) / 360)) * 1.03
      const angles = still ? [look.startAngle] : Array.from({ length: 36 }, (_, i) => (i / 36) * 2 * Math.PI)
      const distance = Math.max(circleDistance / look.zoom, neededDistance(turntable, angles, lift, camera.fov) * MARGIN)
      camera.position.set(0, lift, distance)
      camera.near = distance / 100
      camera.far = distance * 10
      camera.updateProjectionMatrix()
      turntable.rotation.y = look.startAngle
      draw()
      onReady?.()
      update()
    },
    undefined,
    (error) => {
      draco.dispose()
      if (!destroyed) onError?.(error?.message ?? 'load-failed')
    },
  )

  function destroy() {
    destroyed = true
    cancelAnimationFrame(frame)
    frame = 0
    intersection.disconnect()
    resizeObserver.disconnect()
    canvas.removeEventListener('webglcontextlost', onContextLost)
    document.removeEventListener('visibilitychange', onVisibility)
    draco.dispose()
    environment.dispose()
    disposeObject(scene)
    renderer.dispose()
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss() // free the graphics card at once
    canvas.remove()
  }

  return { destroy }
}

// Frees the geometry, materials and textures of everything inside `root`.
function disposeObject(root) {
  root.traverse((object) => {
    object.geometry?.dispose()
    const materials = Array.isArray(object.material) ? object.material : object.material ? [object.material] : []
    for (const material of materials) {
      for (const value of Object.values(material)) if (value?.isTexture) value.dispose()
      material.dispose()
    }
  })
}

// The distance from `centre` to the model's farthest corner. Tighter than the box's diagonal,
// so the model fills more of the panel but still never clips while it turns.
function farthestPoint(object, centre) {
  object.updateWorldMatrix(true, true)
  const point = new Vector3()
  let farthest = 0
  object.traverse((child) => {
    const positions = child.isMesh ? child.geometry.attributes.position : null
    if (!positions) return
    for (let i = 0; i < positions.count; i += 1) {
      point.fromBufferAttribute(positions, i).applyMatrix4(child.matrixWorld)
      farthest = Math.max(farthest, point.distanceToSquared(centre))
    }
  })
  return Math.sqrt(farthest) || 1
}

// How far the camera must be for every part of the model to stay inside the square frame, at
// each of the given turntable angles. The camera sits at height `lift`, looking straight ahead.
function neededDistance(turntable, angles, lift, fov) {
  const tan = Math.tan((fov * Math.PI) / 360)
  const point = new Vector3()
  let needed = 0
  for (const angle of angles) {
    turntable.rotation.y = angle
    turntable.updateWorldMatrix(true, true)
    turntable.traverse((child) => {
      const positions = child.isMesh ? child.geometry.attributes.position : null
      if (!positions) return
      for (let i = 0; i < positions.count; i += 1) {
        point.fromBufferAttribute(positions, i).applyMatrix4(child.matrixWorld)
        const sideways = Math.max(Math.abs(point.x), Math.abs(point.y - lift))
        needed = Math.max(needed, point.z + sideways / tan)
      }
    })
  }
  return needed
}

// Leaves out the parts whose names match `pattern` (and frees their memory).
function removeParts(object, pattern) {
  if (!pattern) return
  const parts = []
  object.traverse((child) => child.isMesh && pattern.test(child.name) && parts.push(child))
  for (const part of parts) {
    part.removeFromParent()
    part.geometry.dispose()
  }
}

// Sets how shiny each part is (look.surfaces, then look.otherSurface). Only how light reflects
// off the surfaces changes; shapes and colours stay exactly as NASA made them.
function setSurfaces(object, look) {
  object.traverse((child) => {
    if (!child.isMesh) return
    for (const material of [child.material].flat()) {
      const name = material.name ?? ''
      const rule = look.surfaces.find((r) => r.match.test(name) && !r.except?.test(name))
      const { color, ...settings } = rule ? rule.set : look.otherSurface
      Object.assign(material, settings)
      if (color !== undefined) material.color.set(color) // only when a model asks for a new colour
    }
  })
}
