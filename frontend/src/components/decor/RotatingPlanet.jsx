import { useReducedMotion } from 'motion/react'
import { usePlayWhenVisible } from '../../hooks/usePlayWhenVisible.js'
import { SPACE_IMAGES, imageSrc, imageSrcSet } from '../../lib/spaceImages.js'
import { cn } from '../../lib/cn.js'
import { ErrorBoundary } from '../ui/ErrorBoundary.jsx'

const MAP = SPACE_IMAGES.jupiterMap

// Light and shadow painted ON TOP of the moving map, so the flat circle reads as a ball:
//   1. sunlight from the upper left, fading into a fully black night side on the right
//      (the black matches the page, so the planet's edge disappears there);
//   2. darker edges all around (on a real planet the edge looks darker: "limb darkening").
const SUNLIGHT =
  'radial-gradient(circle at 28% 40%, rgb(0 0 0 / 0) 0%, rgb(0 0 0 / 0) 22%, rgb(0 0 0 / 0.42) 42%, rgb(0 0 0 / 0.86) 57%, rgb(0 0 0) 70%)'
const DARK_EDGES = 'radial-gradient(circle closest-side, rgb(0 0 0 / 0) 58%, rgb(0 0 0 / 0.3) 85%, rgb(0 0 0 / 0.78) 100%)'

// Jupiter, turning slowly. There is no video and no 3D library here, only CSS:
//   - A real Cassini map of Jupiter (a flat map of the whole planet, like a world map)
//     sits inside a circle; everything outside the circle is hidden.
//   - Two copies of the map sit side by side and slide to the right. After exactly one
//     map width the animation restarts; both copies are identical, so the jump is invisible.
//   - When the map file was made, its rows were re-spaced so the cloud bands bunch up near
//     the poles, as they do on a real sphere (see public/images/CREDITS.md).
//   - The map only moves while it is on screen and the tab is visible, and it stays
//     still for people who turned on "reduce motion" in their system settings.
// sizes = the browser hint for how wide the map is drawn (twice the planet's diameter).
function RotatingPlanetBase({ className, sizes }) {
  const reduceMotion = useReducedMotion()
  const [ref, playing] = usePlayWhenVisible()

  return (
    <div
      ref={ref}
      role="img"
      aria-label="Jupiter turning slowly: a real Cassini map of the planet wrapped onto a sphere"
      data-animation="rotating planet"
      data-playing={playing && !reduceMotion}
      className={cn('relative aspect-square overflow-hidden rounded-full bg-black', className)}
    >
      <div
        className={cn('flex h-full w-max', !reduceMotion && 'animate-planet-spin')}
        style={{ animationPlayState: playing ? 'running' : 'paused' }}
      >
        {[0, 1].map((copy) => (
          <img
            key={copy}
            src={imageSrc(MAP)}
            srcSet={imageSrcSet(MAP)}
            sizes={sizes}
            alt=""
            width={MAP.size[0]}
            height={MAP.size[1]}
            fetchPriority={copy === 0 ? 'high' : 'auto'}
            decoding="async"
            draggable={false}
            className="h-full w-auto max-w-none select-none"
          />
        ))}
      </div>
      <div aria-hidden="true" className="absolute inset-0" style={{ background: `${SUNLIGHT}, ${DARK_EDGES}` }} />
    </div>
  )
}

// Safety net: if this picture fails to draw, the rest of the page keeps working.
export function RotatingPlanet(props) {
  return (
    <ErrorBoundary variant="media" fallback={null}>
      <RotatingPlanetBase {...props} />
    </ErrorBoundary>
  )
}
