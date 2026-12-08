import { useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { useMediaQuery } from '../../hooks/useMediaQuery.js'
import { supportsWebGL2 } from '../../lib/webgl.js'
import { SPACE_IMAGES } from '../../lib/spaceImages.js'
import { ImageCredit } from '../decor/ImageCredit.jsx'
import { Planet3D } from '../decor/Planet3D.jsx'
import { RotatingPlanet } from '../decor/RotatingPlanet.jsx'
import { ResearchQuestionBox } from './ResearchQuestionBox.jsx'

const EASE = [0.22, 1, 0.36, 1]

// First screen of the Home page: Jupiter turning slowly on black, partly cut off by the
// right edge, and minimal text at the bottom-left.
//
// Which planet is shown:
//   - laptops and tablets: a real 3D ball drawn with three.js (Planet3D.jsx)
//   - phones, "reduce motion" turned on, no WebGL, or if the 3D version fails:
//     the lighter CSS planet (RotatingPlanet.jsx), which needs no 3D library
// Both use the same real Cassini map of Jupiter.
//
// Planet size and position per screen width (D = diameter):
//   phones/tablets: D = 64% of the screen height, upper right, behind the text
//   laptops (lg):   D = full screen height
//   large (xl):     D = 118% of the screen height, overflowing top and right
export function HeroSection() {
  const reduceMotion = useReducedMotion()
  const isPhone = useMediaQuery('(max-width: 767px)')
  const isLargeScreen = useMediaQuery('(min-width: 1024px)')
  const [failed3D, setFailed3D] = useState(false)
  const show3D = !isPhone && !reduceMotion && !failed3D && supportsWebGL2()

  return (
    <section aria-labelledby="hero-title" className="relative isolate min-h-svh overflow-hidden">
      <motion.div
        initial={{ opacity: 0, x: 40 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.9, ease: EASE }}
        className="pointer-events-none absolute top-[7%] right-[-26svh] -z-10 select-none sm:right-[-22svh] lg:top-0 lg:right-[-40svh] xl:top-[-9svh] xl:right-[-38svh]"
      >
        {show3D ? (
          <Planet3D
            className="h-[64svh] lg:h-svh xl:h-[118svh]"
            textureWidth={isLargeScreen ? 3600 : 1920}
            onFail={() => setFailed3D(true)}
          />
        ) : (
          <RotatingPlanet
            className="h-[64svh] lg:h-svh xl:h-[118svh]"
            sizes="(min-width: 1280px) 236vh, (min-width: 1024px) 200vh, 128vh"
          />
        )}
      </motion.div>
      {/* On small screens the planet sits behind the text: shade the bottom so the text stays readable. */}
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 -z-10 h-3/5 bg-linear-to-t from-black via-black/75 to-transparent lg:hidden" />

      <div className="mx-auto flex min-h-svh max-w-content flex-col justify-end px-gutter pt-[calc(var(--spacing-nav)+2rem)] pb-16 sm:pb-24">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: EASE, delay: 0.15 }}
          className="max-w-2xl"
        >
          <h1
            id="hero-title"
            className="font-display text-[clamp(3.5rem,7vw,6rem)] leading-[0.9] font-bold tracking-[0.06em] uppercase"
          >
            AstroLens
          </h1>
          <p className="mt-4 text-lg text-fg-muted sm:text-xl">AI research grounded in real astronomy data.</p>
          <ResearchQuestionBox className="mt-10 lg:max-w-lg xl:max-w-none" />
        </motion.div>
      </div>

      <ImageCredit
        image={SPACE_IMAGES.jupiterMap}
        title={show3D ? 'Jupiter, Cassini global map wrapped on a 3D sphere' : undefined}
        className="absolute inset-x-0 bottom-5 mx-auto max-w-content px-gutter sm:text-right"
      />
    </section>
  )
}
