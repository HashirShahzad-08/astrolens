// The NASA 3D model of the James Webb Space Telescope, drawn with three.js (used by WebbModel.jsx).
// This file, three.js and the model loaders are downloaded only when the Space Explorer section
// on Home comes near the screen, as their own separate files.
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
  Box3,
  DirectionalLight,
  Group,
  HemisphereLight,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'

const MODEL_URL = '/models/nasa-james-webb-space-telescope-b.glb'
// The model is compressed with Draco. DRACOLoader brings its own decoder files (Vite copies them into the build).
const SECONDS_PER_TURN = 60
const FPS = 30
const TILT = 0.35 // radians: a three-quarter view from slightly above

// Builds the scene inside `holder` (a square box). Returns { destroy }.
//   still    = draw once in a fixed pose (no animation)
//   onReady  = the model is loaded and the first frame is drawn
//   onError  = something failed (download, WebGL, graphics card dropped the scene)
export function createWebbScene(holder, { still = false, onReady, onError } = {}) {
  const canvas = document.createElement('canvas')
  canvas.style.display = 'block'
  canvas.style.width = '100%'
  canvas.style.height = '100%'

  // Transparent background, so the page's own black shows through.
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
  renderer.outputColorSpace = SRGBColorSpace
  renderer.setClearColor(0x000000, 0)

  const scene = new Scene()
  const camera = new PerspectiveCamera(30, 1, 0.1, 100)
  const turntable = new Group() // turns around its vertical axis
  turntable.rotation.x = TILT
  scene.add(turntable)

  // Soft lighting: a gentle light from all around, a warm main light, a cool-white rim light.
  scene.add(new HemisphereLight(0xffffff, 0x1a1a1a, 1.4))
  const key = new DirectionalLight(0xfff4e6, 2.6)
  key.position.set(-3, 4, 5)
  scene.add(key)
  const rim = new DirectionalLight(0xffffff, 1.6)
  rim.position.set(4, 1, -5)
  scene.add(rim)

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
    MODEL_URL,
    (gltf) => {
      draco.dispose() // the decoder is no longer needed
      if (destroyed) {
        disposeObject(gltf.scene)
        return
      }
      model = gltf.scene
      // Centre the model on the turntable and move the camera back until it fits.
      const box = new Box3().setFromObject(model)
      const centre = box.getCenter(new Vector3())
      const radius = farthestPoint(model, centre)
      model.position.sub(centre)
      turntable.add(model)
      // The model can turn to any angle, so it must fit inside a circle of this radius.
      const fitDistance = radius / Math.sin((camera.fov * Math.PI) / 360)
      camera.position.set(0, 0, fitDistance * 1.03)
      camera.near = fitDistance / 100
      camera.far = fitDistance * 10
      camera.updateProjectionMatrix()
      turntable.rotation.y = -0.6 // a pleasant starting angle (also the still pose)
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
