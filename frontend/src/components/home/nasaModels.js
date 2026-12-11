// The NASA 3D models shown on Home, with their captions, credits and settings.
// Each entry is passed to <NasaModel {...entry} />. Credits are also listed in
// public/images/CREDITS.md. The `look` values change only framing and lighting
// (defaults and meanings: DEFAULT_LOOK in modelScene.js).

// Space Explorer section
export const WEBB_MODEL = {
  url: '/models/nasa-james-webb-space-telescope-b.glb',
  name: 'James Webb Space Telescope',
  note: "Webb studies exoplanets, including the light that passes through some planets' atmospheres.",
  modelTitle: 'James Webb Space Telescope (B)',
  pageUrl: 'https://science.nasa.gov/3d-resources/james-webb-space-telescope-b/',
  look: {
    lower: 0.1, // so the gold mirror sits near the middle
    surfaces: [
      // mirror segments: glossy gold with a moving highlight
      { match: /gold|TopReflector/i, except: /edge/i, set: { metalness: 1, roughness: 0.18, envMapIntensity: 1.7 } },
      // sunshield foil: a faint silvery sheen
      { match: /silver|foil|mirror|bronze|white|Default/i, set: { metalness: 0.6, roughness: 0.3, envMapIntensity: 0.5 } },
    ],
  },
}

// AI Scientist section
export const ISS_MODEL = {
  url: '/models/nasa-international-space-station-b.glb',
  name: 'International Space Station',
  note: 'The ISS is a science laboratory in orbit around Earth.',
  modelTitle: 'International Space Station (ISS) (B)',
  pageUrl: 'https://science.nasa.gov/3d-resources/international-space-station-iss-b/',
  look: {
    tilt: 0.5, // seen a little more from above, so the truss and solar arrays show
    startAngle: 0.6,
    // NASA's file also holds a small stack of loose parts floating far above the station
    // (not attached to it); they are left out so the station itself is centred and framed.
    hide: /^(bendedtru|pCylinder)/,
    exposure: 0.9,
    // every part of this model has the same plain grey: make it softly metallic
    otherSurface: { metalness: 0.45, roughness: 0.35, envMapIntensity: 0.9 },
  },
}
