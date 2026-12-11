// The NASA 3D models shown on Home, with their captions, credits and settings.
// Each entry is passed to <NasaModel {...entry} />. Credits are also listed in
// public/images/CREDITS.md. The `look` values change only framing and lighting
// (defaults and meanings: DEFAULT_LOOK in modelScene.js).

// Space Explorer section
export const WEBB_MODEL = {
  url: '/models/nasa-james-webb-space-telescope-b.glb',
  sizeMb: 1.0, // download size, shown while loading
  name: 'James Webb Space Telescope',
  shortName: 'Webb',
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
  sizeMb: 0.5,
  name: 'International Space Station',
  shortName: 'ISS',
  note: 'An orbiting science laboratory.',
  modelTitle: 'International Space Station (ISS) (B)',
  pageUrl: 'https://science.nasa.gov/3d-resources/international-space-station-iss-b/',
  look: {
    tilt: 0.5, // seen a little more from above, so the truss and solar arrays show
    startAngle: 0.6,
    // NASA's file also holds a small stack of loose parts floating far above the station
    // (not attached to it); they are left out so the station itself is centred and framed.
    hide: /^(bendedtru|pCylinder)/,
    exposure: 0.85,
    key: 3.2,
    rim: 2.8,
    warm: 0.5,
    // Every part of NASA's file has the same plain grey, so the page sets the colours
    // (the shapes are NASA's): the parts are recognised by their material names.
    surfaces: [
      // the 16 solar array blankets (the only parts with this material): deep blue, glossy
      { match: /^lambert7SG/, set: { color: 0x15295e, metalness: 0.55, roughness: 0.2, envMapIntensity: 1.5 } },
      // the radiators (white on the real station): off-white, matte, so they never glare
      { match: /^soyuz_blinn4SG/, set: { color: 0xcfcfca, metalness: 0.1, roughness: 0.6, envMapIntensity: 0.5 } },
    ],
    // everything else (truss and modules): brushed silver-grey
    otherSurface: { color: 0x9a9fa6, metalness: 0.75, roughness: 0.38, envMapIntensity: 1 },
  },
}
