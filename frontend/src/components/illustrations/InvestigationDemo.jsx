import { motion, useReducedMotion } from 'motion/react'
import { useLoopStep } from '../../hooks/useLoopStep.js'
import { usePlayWhenVisible } from '../../hooks/usePlayWhenVisible.js'
import { SPACE_IMAGES, imageSrc, imageSrcSet } from '../../lib/spaceImages.js'
import { cn } from '../../lib/cn.js'
import { IllustrationFrame } from '../ui/IllustrationFrame.jsx'
import { ErrorBoundary } from '../ui/ErrorBoundary.jsx'

const STEPS = ['Upload', 'Analyse', 'Look up', 'Result']
const STEP_MS = 1500 // each step is lit for 1.5 s: 4 steps = 6 s
const PAUSE_MS = 2000 // then everything fades out and rests for 2 s
// The loop's phases: one per step, then the pause (phase 4).
const DURATIONS = [...STEPS.map(() => STEP_MS), PAUSE_MS]
const PAUSE = STEPS.length

// The "uploaded" picture: the same Whirlpool Galaxy photo the rotating galaxy uses
// (the browser already has it, so it costs no extra download).
const EXAMPLE_PHOTO = SPACE_IMAGES.whirlpool

// A calm looping illustration of an image investigation (no data, no numbers):
// the photo fades in, the four step names light up one after another (the line above the
// lit one fills up), then everything fades out and the loop starts again.
// It only moves while on screen and the tab is visible; "reduce motion" shows it still,
// with the first step lit.
function InvestigationDemoBase({ className }) {
  const reduceMotion = useReducedMotion()
  const [ref, playing] = usePlayWhenVisible({ exclusive: true }) // only one illustration plays at a time
  const loop = useLoopStep(DURATIONS, playing && !reduceMotion)
  const phase = reduceMotion ? 0 : loop.step
  const resting = phase === PAUSE

  return (
    <IllustrationFrame
      title="How an image is investigated"
      summary="Four steps: upload a sky photo, Gemini Vision analyses it, AstroLens looks it up in SIMBAD and the NASA Image Library, then shows the result."
      className={className}
    >
      <motion.div
        ref={ref}
        data-animation="investigation illustration"
        data-playing={playing && !reduceMotion}
        data-step={phase}
        className="flex flex-col items-center gap-6 sm:flex-row sm:gap-8"
        initial={false}
        animate={{ opacity: resting ? 0 : 1 }}
        transition={{ duration: 0.6, ease: 'easeInOut' }}
      >
        <div className="size-24 shrink-0 overflow-hidden rounded-soft bg-ink-900 sm:size-28">
          <motion.img
            key={loop.cycle}
            src={imageSrc(EXAMPLE_PHOTO)}
            srcSet={imageSrcSet(EXAMPLE_PHOTO)}
            sizes="112px"
            alt=""
            decoding="async"
            className="size-full object-cover"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
          />
        </div>

        <ol className="grid w-full flex-1 grid-cols-4 gap-2 sm:gap-3">
          {STEPS.map((label, i) => {
            const lit = i === phase
            return (
              <li
                key={label}
                className={cn(
                  'font-mono text-[9.5px] tracking-[0.14em] uppercase transition-colors duration-500',
                  lit ? 'text-fg' : 'text-fg-faint',
                )}
              >
                {/* The top line: a faint track, and a white fill that grows while the step is lit. */}
                <span className="block h-px bg-hairline">
                  <span
                    className="block h-full origin-left bg-fg"
                    style={{
                      transform: `scaleX(${lit || (resting && i === STEPS.length - 1) ? 1 : 0})`,
                      transition: lit && !reduceMotion ? `transform ${STEP_MS}ms linear` : 'transform 300ms ease-out',
                    }}
                  />
                </span>
                <span className="mt-2 block">{String(i + 1).padStart(2, '0')}</span>
                <span className="mt-1 block">{label}</span>
              </li>
            )
          })}
        </ol>
      </motion.div>
    </IllustrationFrame>
  )
}

// Safety net: if this picture fails to draw, the rest of the page keeps working.
export function InvestigationDemo(props) {
  return (
    <ErrorBoundary variant="media" fallback={null}>
      <InvestigationDemoBase {...props} />
    </ErrorBoundary>
  )
}
