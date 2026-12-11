import { useReducedMotion } from 'motion/react'
import { usePlayWhenVisible } from '../../hooks/usePlayWhenVisible.js'
import { SPACE_IMAGES, imageSrc, imageSrcSet } from '../../lib/spaceImages.js'
import { cn } from '../../lib/cn.js'
import { ImageCredit } from './ImageCredit.jsx'
import { ErrorBoundary } from '../ui/ErrorBoundary.jsx'

const GALAXY = SPACE_IMAGES.whirlpool

// Soft black edge: the photo is fully visible in the middle and fades out towards the rim.
const EDGE_FADE = 'radial-gradient(circle closest-side, #000 50%, rgb(0 0 0 / 0.65) 72%, transparent 100%)'

// The Whirlpool Galaxy (a real Hubble photo) turning slowly: one turn every 60 s,
// with its credit underneath (credit = false hides it, when the page shows it elsewhere). Used on the Home page and on the Image Investigation page.
// (A real galaxy takes hundreds of millions of years per turn: this is only for effect,
// and the caption says so.)
//   - The square photo is cropped to a circle with a soft edge (a CSS mask).
//   - The photo itself rotates; the mask does not, so the edge stays still and round.
//   - It turns only while on screen and the tab is visible; it stays still for
//     people who turned on "reduce motion".
//   - Size: up to 86% of the screen width on phones; on laptops it fills its column,
//     but never more than 40rem or 68% of the screen height (so it fits on short screens).
// first = true when it is at the top of the page (load at once), false lower down (lazy).
// className = extra classes for the outer box.
// discClassName = a different laptop size for the disc (Home uses a slightly bigger one).
function RotatingGalaxyBase({ first = false, credit = true, className, discClassName = 'lg:w-[min(100%,40rem,68svh)]' }) {
  const reduceMotion = useReducedMotion()
  const [ref, playing] = usePlayWhenVisible()

  return (
    <div className={cn('flex flex-col items-center', className)}>
      <div className={cn('aspect-square w-[min(86vw,32rem)]', discClassName)}>
        <div
          ref={ref}
          data-animation="rotating galaxy"
          data-playing={playing && !reduceMotion}
          className="size-full overflow-hidden rounded-full"
          style={{ maskImage: EDGE_FADE, WebkitMaskImage: EDGE_FADE }}
        >
          <img
            src={imageSrc(GALAXY)}
            srcSet={imageSrcSet(GALAXY)}
            sizes="(min-width: 1456px) 640px, (min-width: 1024px) 44vw, (min-width: 596px) 512px, 86vw"
            alt={GALAXY.alt}
            width={GALAXY.size[0]}
            height={GALAXY.size[1]}
            loading={first ? 'eager' : 'lazy'}
            fetchPriority={first ? 'high' : 'auto'}
            decoding="async"
            draggable={false}
            className={cn('size-full select-none', !reduceMotion && 'animate-galaxy-spin')}
            style={{ animationPlayState: playing ? 'running' : 'paused' }}
          />
        </div>
      </div>
      {credit && <ImageCredit image={GALAXY} className="mt-4 max-w-md text-center" />}
    </div>
  )
}

// Safety net: if this picture fails to draw, the rest of the page keeps working.
export function RotatingGalaxy(props) {
  return (
    <ErrorBoundary variant="media" fallback={null}>
      <RotatingGalaxyBase {...props} />
    </ErrorBoundary>
  )
}
