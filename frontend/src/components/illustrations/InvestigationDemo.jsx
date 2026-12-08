import { motion, useReducedMotion } from 'motion/react'
import { Check, ImageUp, ScanSearch, Search } from 'lucide-react'
import { useLoopStep } from '../../hooks/useLoopStep.js'
import { useMediaQuery } from '../../hooks/useMediaQuery.js'
import { usePlayWhenVisible } from '../../hooks/usePlayWhenVisible.js'
import { SPACE_IMAGES, imageSrc, imageSrcSet } from '../../lib/spaceImages.js'
import { cn } from '../../lib/cn.js'
import { RetrievedChip } from '../ui/Chips.jsx'
import { IllustrationFrame } from '../ui/IllustrationFrame.jsx'

const EASE = [0.22, 1, 0.36, 1]

// The four steps and how long each stays on screen (7 seconds per loop).
const STEPS = [
  { label: 'Upload', ms: 1500 },
  { label: 'Analyse', ms: 1900 },
  { label: 'Look up', ms: 1700 },
  { label: 'Result', ms: 1900 },
]
const DURATIONS = STEPS.map((s) => s.ms)
const LAST_STEP = STEPS.length - 1

// The "uploaded" picture: the same Whirlpool Galaxy photo the rotating galaxy uses
// (the browser already has it, so it costs no extra download).
const EXAMPLE_PHOTO = SPACE_IMAGES.whirlpool

// Looping illustration of an image investigation (no real data, no numbers):
//   1. a photo drops into the upload area
//   2. a scan line sweeps over it while "Gemini Vision analyses features"
//   3. source chips appear one by one (SIMBAD, NASA Images)
//   4. a result card with a confidence meter and a limitation
// Every row is always in the layout and only fades in and out, so the box never jumps.
// Phones get a simpler version (fades only); "reduce motion" shows the finished state, still.
export function InvestigationDemo({ className }) {
  const reduceMotion = useReducedMotion()
  const simple = !useMediaQuery('(min-width: 768px)')
  const [ref, playing] = usePlayWhenVisible({ exclusive: true }) // heavy: only one plays at a time
  const loop = useLoopStep(DURATIONS, playing && !reduceMotion)
  const step = reduceMotion ? LAST_STEP : loop.step

  return (
    <IllustrationFrame
      title="How an image is investigated"
      summary="Step 1, an image is uploaded. Step 2, Gemini Vision describes its visible features. Step 3, AstroLens looks the object up in SIMBAD and the NASA Image Library. Step 4, a result card shows how confident the match is and what a single photo cannot tell us."
      className={className}
    >
      <div ref={ref} data-animation="investigation illustration" data-playing={playing && !reduceMotion}>
        <StepRail step={step} />

        <div className="mt-6 grid gap-6 sm:grid-cols-[8.5rem_minmax(0,1fr)]">
          {/* Step 1: the upload area, with the photo dropping in */}
          <div>
            <div className="relative aspect-square w-32 overflow-hidden border border-dashed border-hairline-strong sm:w-full">
              <div className="absolute inset-0 grid place-items-center text-fg-faint">
                <ImageUp className="size-6" strokeWidth={1.5} />
              </div>
              <motion.img
                key={loop.cycle}
                src={imageSrc(EXAMPLE_PHOTO)}
                srcSet={imageSrcSet(EXAMPLE_PHOTO)}
                sizes="136px"
                alt=""
                decoding="async"
                className="absolute inset-0 size-full object-cover"
                initial={reduceMotion ? false : simple ? { opacity: 0 } : { opacity: 0, y: -40, scale: 0.88 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.5, ease: EASE, delay: 0.15 }}
              />
              {step === 1 && (
                <span className="absolute inset-x-0 h-px animate-scan bg-white shadow-[0_0_14px_3px_rgb(255_255_255/0.55)]" />
              )}
            </div>
            <p className="mt-2 font-mono text-[10px] text-fg-faint">sky-photo.jpg</p>
          </div>

          <div className="space-y-5">
            {/* Step 2: Gemini Vision looks at the picture */}
            <StatusRow show={step >= 1} working={step === 1} icon={ScanSearch} title="Gemini Vision analyses features">
              <div className="space-y-2">
                {['78%', '58%', '68%'].map((width, i) => (
                  <motion.span
                    key={width}
                    className="block h-1.5 origin-left bg-white/15"
                    style={{ width }}
                    initial={false}
                    animate={{ scaleX: step >= 1 ? 1 : 0 }}
                    transition={{ duration: 0.4, ease: EASE, delay: step >= 1 && !simple ? 0.15 + i * 0.18 : 0 }}
                  />
                ))}
              </div>
            </StatusRow>

            {/* Step 3: look the object up in real catalogues */}
            <StatusRow show={step >= 2} working={step === 2} icon={Search} title="Looking up real catalogues">
              <div className="flex flex-wrap gap-2">
                {['SIMBAD', 'NASA Images'].map((source, i) => (
                  <motion.span
                    key={source}
                    initial={false}
                    animate={{ opacity: step >= 2 ? 1 : 0, x: step >= 2 || simple ? 0 : -8 }}
                    transition={{ duration: 0.35, ease: EASE, delay: step >= 2 ? 0.1 + i * 0.4 : 0 }}
                  >
                    <RetrievedChip source={source} />
                  </motion.span>
                ))}
              </div>
            </StatusRow>

            {/* Step 4: result card */}
            <motion.div
              initial={false}
              animate={{ opacity: step >= 3 ? 1 : 0, y: step >= 3 || simple ? 0 : 10 }}
              transition={{ duration: 0.35, ease: EASE }}
              className="border border-hairline-strong bg-white/[0.03] p-4"
            >
              <p className="caps text-[10px] text-fg-muted">Result</p>
              <p className="mt-2 text-sm text-fg">Possible match found</p>
              <div className="mt-3">
                <p className="font-mono text-[9.5px] tracking-[0.14em] text-fg-faint uppercase">Confidence</p>
                <div className="mt-1.5 h-1 bg-white/10">
                  <motion.div
                    className="h-full origin-left bg-white"
                    initial={false}
                    animate={{ scaleX: step >= 3 ? 0.7 : 0 }}
                    transition={{ duration: 0.7, ease: EASE, delay: step >= 3 ? 0.15 : 0 }}
                  />
                </div>
                <div className="mt-1 flex justify-between font-mono text-[9px] tracking-[0.14em] text-fg-faint uppercase">
                  <span>Low</span>
                  <span>High</span>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-fg-faint">Limitation: one photo cannot show distance or size.</p>
            </motion.div>
          </div>
        </div>
      </div>
    </IllustrationFrame>
  )
}

// The four step names along the top. The current step is white, finished ones grey.
function StepRail({ step }) {
  return (
    <ol className="grid grid-cols-4 gap-2">
      {STEPS.map((s, i) => (
        <li
          key={s.label}
          className={cn(
            'border-t pt-2 font-mono text-[9.5px] tracking-[0.14em] uppercase transition-colors duration-300',
            i === step ? 'border-fg text-fg' : i < step ? 'border-fg/40 text-fg-muted' : 'border-hairline text-fg-faint',
          )}
        >
          <span className="block">{String(i + 1).padStart(2, '0')}</span>
          <span className="mt-1 block">{s.label}</span>
        </li>
      ))}
    </ol>
  )
}

// One line of progress: an icon (a tick when done), a title, a small pulsing dot while working.
function StatusRow({ show, working, icon: Icon, title, children }) {
  const DoneIcon = show && !working ? Check : Icon
  return (
    <motion.div initial={false} animate={{ opacity: show ? 1 : 0 }} transition={{ duration: 0.3, ease: EASE }}>
      <p className="flex items-center gap-2 text-sm text-fg">
        <DoneIcon className="size-3.5 shrink-0 text-fg-muted" strokeWidth={2} />
        {title}
        {working && (
          <span className="relative ml-1 flex size-1.5">
            <span className="absolute inset-0 animate-pulse-ring rounded-full bg-white" />
            <span className="relative size-1.5 rounded-full bg-white" />
          </span>
        )}
      </p>
      <div className="mt-3">{children}</div>
    </motion.div>
  )
}
