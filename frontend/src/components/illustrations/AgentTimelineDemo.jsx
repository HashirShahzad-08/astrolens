import { motion, useReducedMotion } from 'motion/react'
import { Check, Wrench } from 'lucide-react'
import { useLoopStep } from '../../hooks/useLoopStep.js'
import { useMediaQuery } from '../../hooks/useMediaQuery.js'
import { usePlayWhenVisible } from '../../hooks/usePlayWhenVisible.js'
import { cn } from '../../lib/cn.js'
import { AIInterpretationChip, RetrievedChip } from '../ui/Chips.jsx'
import { IllustrationFrame } from '../ui/IllustrationFrame.jsx'

const EASE = [0.22, 1, 0.36, 1]

const QUESTION = 'Which known exoplanets are close to Earth in size?'
// The real tool names the AstroLens agent will be able to call, and the source each one uses.
const TOOLS = [
  { name: 'search_exoplanets', source: 'NASA Exoplanet Archive' },
  { name: 'search_nasa_images', source: 'NASA Images' },
  { name: 'get_astronomical_object_information', source: 'SIMBAD' },
]

// Steps: 0 type the question, 1-3 one tool each, 4 retrieved results, 5 AI report. 7 s per loop.
const STEP_MS = [2000, 800, 800, 800, 1200, 1400]
const LAST_STEP = STEP_MS.length - 1

// Looping illustration of the AI Scientist agent. Grey bars stand in for results:
// there is no science data here at all, only the shape of what will happen.
// Phones skip the letter-by-letter typing; "reduce motion" shows the finished timeline, still.
export function AgentTimelineDemo() {
  const reduceMotion = useReducedMotion()
  const simple = !useMediaQuery('(min-width: 768px)')
  const [ref, playing] = usePlayWhenVisible({ exclusive: true }) // heavy: only one plays at a time
  const loop = useLoopStep(STEP_MS, playing && !reduceMotion)
  const step = reduceMotion ? LAST_STEP : loop.step

  return (
    <IllustrationFrame
      title="Agent timeline"
      summary="A question is typed. Gemini then calls three tools in turn: search_exoplanets, search_nasa_images and get_astronomical_object_information. Their results appear marked as retrieved, with their sources, and finally a report marked as AI interpretation."
    >
      <ol
        ref={ref}
        data-animation="agent timeline illustration"
        data-playing={playing && !reduceMotion}
        className="relative space-y-7"
      >
        {/* the vertical line joining the four stages */}
        <span className="absolute top-2 bottom-2 left-[5px] w-px bg-hairline" />

        <TimelineItem reached label="Question">
          <div className="min-h-11 border border-hairline-strong bg-black px-3.5 py-3 text-sm text-fg">
            {reduceMotion || simple ? (
              <motion.span key={loop.cycle} initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }}>
                {QUESTION}
              </motion.span>
            ) : (
              <span key={loop.cycle}>
                {[...QUESTION].map((letter, i) => (
                  <motion.span
                    key={i}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.01, delay: 0.15 + i * 0.028 }}
                  >
                    {letter}
                  </motion.span>
                ))}
              </span>
            )}
            {step === 0 && <span className="ml-0.5 inline-block h-4 w-px animate-pulse bg-white align-middle" />}
          </div>
        </TimelineItem>

        <TimelineItem reached={step >= 1} label="Gemini chooses tools">
          <div className="flex flex-wrap gap-2">
            {TOOLS.map((tool, i) => (
              <ToolChip
                key={tool.name}
                name={tool.name}
                state={step > i + 1 ? 'done' : step === i + 1 ? 'running' : 'waiting'}
              />
            ))}
          </div>
        </TimelineItem>

        <TimelineItem reached={step >= 4} label="Tool results">
          <div className="flex flex-wrap gap-2">
            {TOOLS.map((tool, i) => (
              <motion.span
                key={tool.source}
                initial={false}
                animate={{ opacity: step >= 4 ? 1 : 0 }}
                transition={{ duration: 0.3, delay: step === 4 ? i * 0.15 : 0 }}
              >
                <RetrievedChip source={tool.source} />
              </motion.span>
            ))}
          </div>
          <SkeletonLines show={step >= 4} widths={['92%', '84%', '88%']} className="mt-3" />
        </TimelineItem>

        <TimelineItem reached={step >= 5} label="Report">
          <div className="border border-dashed border-fg/35 p-4">
            <AIInterpretationChip />
            <SkeletonLines show={step >= 5} widths={['96%', '90%', '64%']} className="mt-3" />
            <p className="mt-3 text-xs text-fg-faint">Written only from the tool results above.</p>
          </div>
        </TimelineItem>
      </ol>
    </IllustrationFrame>
  )
}

// One stage of the timeline: a square marker on the line (filled once reached),
// a small label, and its content (faded in once reached).
function TimelineItem({ reached, label, children }) {
  return (
    <li className="relative pl-8">
      <span
        className={cn(
          'absolute top-0.5 left-0 size-[11px] border transition-colors duration-300',
          reached ? 'border-fg bg-fg' : 'border-hairline-strong bg-black',
        )}
      />
      <p className={cn('caps text-[10px] transition-colors duration-300', reached ? 'text-fg-muted' : 'text-fg-faint')}>
        {label}
      </p>
      <motion.div
        className="mt-3"
        initial={false}
        animate={{ opacity: reached ? 1 : 0 }}
        transition={{ duration: 0.3, ease: EASE }}
      >
        {children}
      </motion.div>
    </li>
  )
}

// A tool call: grey while waiting, bright with a pulsing dot while running, ticked when done.
function ToolChip({ name, state }) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-2 border px-2.5 py-1.5 font-mono text-[10.5px] transition-colors duration-300',
        state === 'waiting' && 'border-hairline text-fg-faint',
        state === 'running' && 'border-fg bg-white/10 text-fg',
        state === 'done' && 'border-fg/50 text-fg-muted',
      )}
    >
      {state === 'done' ? (
        <Check className="size-3 shrink-0" strokeWidth={2} />
      ) : (
        <Wrench className="size-3 shrink-0" strokeWidth={2} />
      )}
      <span className="truncate">{name}()</span>
      {state === 'running' && (
        <span className="relative flex size-1.5 shrink-0">
          <span className="absolute inset-0 animate-pulse-ring rounded-full bg-white" />
          <span className="relative size-1.5 rounded-full bg-white" />
        </span>
      )}
    </span>
  )
}

// Grey bars that stand in for text or table rows (so no fake values are ever shown).
function SkeletonLines({ show, widths, className }) {
  return (
    <div className={cn('space-y-2', className)}>
      {widths.map((width, i) => (
        <motion.span
          key={width}
          className="block h-1.5 origin-left bg-white/15"
          style={{ width }}
          initial={false}
          animate={{ scaleX: show ? 1 : 0 }}
          transition={{ duration: 0.4, ease: EASE, delay: show ? 0.1 + i * 0.12 : 0 }}
        />
      ))}
    </div>
  )
}
