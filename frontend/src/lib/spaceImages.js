// The real NASA images used in the app (only two: they are the SUBJECT of what is shown,
// never a background). Files live in public/images; full credits (with original
// resolution) are in public/images/CREDITS.md.
//
// Each image is saved in several widths (1280, 1920, 2560 and up, where the
// original is big enough; never enlarged). The browser picks one using srcset + sizes,
// so phones download a small file and large, sharp screens a big one.
//   widths = the widths that exist on disk
//   size   = [width, height] of the largest file (used to work out the shape)
export const SPACE_IMAGES = {
  jupiterMap: {
    title: 'Jupiter, Cassini global map wrapped on a sphere',
    mission: 'Cassini',
    credit: 'NASA/JPL/Space Science Institute',
    short: 'Jupiter · NASA/JPL/Space Science Institute', // the short line under the image
    nasaPage: 'https://images.nasa.gov/details/PIA07782',
    file: 'cassini-jupiter-map',
    widths: [1280, 1920, 2560, 3600],
    size: [3600, 1800],
  },
  whirlpool: {
    title: 'Whirlpool Galaxy, M51 (rotated slowly for effect)',
    mission: 'Hubble',
    credit: 'NASA, ESA, S. Beckwith (STScI), Hubble Heritage Team (STScI/AURA)',
    short: 'M51 · NASA/ESA/Hubble', // the short line under the image (full credit in the (i) popover)
    nasaPage: 'https://images.nasa.gov/details/GSFC_20171208_Archive_e001925',
    file: 'hubble-whirlpool-galaxy',
    widths: [1280, 1920, 2500],
    size: [2500, 2500],
    alt: 'The Whirlpool Galaxy, M51, photographed by Hubble: a face-on spiral galaxy with a bright core and dusty arms',
  },
}

// "/images/name-1280.webp 1280w, /images/name-1920.webp 1920w, ..." for <img srcSet>.
export function imageSrcSet(image) {
  return image.widths.map((w) => `/images/${image.file}-${w}.webp ${w}w`).join(', ')
}

// One file of the image: the given width (it must be in image.widths), or the largest.
// Used as the plain src for very old browsers, and by the 3D planet to load its texture.
export function imageSrc(image, width = image.widths.at(-1)) {
  return `/images/${image.file}-${width}.webp`
}
