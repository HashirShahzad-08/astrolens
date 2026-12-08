// Can this browser draw WebGL 2 (needed by three.js)? Checked once, then remembered.
let webgl2Support
export function supportsWebGL2() {
  if (webgl2Support === undefined) {
    try {
      webgl2Support = Boolean(document.createElement('canvas').getContext('webgl2'))
    } catch {
      webgl2Support = false
    }
  }
  return webgl2Support
}
