import { motion, useReducedMotion } from 'motion/react'
import { SlidersHorizontal } from 'lucide-react'
import { useLoopStep } from '../../hooks/useLoopStep.js'
import { useMediaQuery } from '../../hooks/useMediaQuery.js'
import { usePlayWhenVisible } from '../../hooks/usePlayWhenVisible.js'
import { cn } from '../../lib/cn.js'
import { IllustrationFrame } from '../ui/IllustrationFrame.jsx'

const EASE = [0.22, 1, 0.36, 1]

// Steps: 0 draw the axes, 1 dots appear, 2 filter chips slide in, 3 the filter is applied. 7 s per loop.
const STEP_MS = [800, 2000, 1600, 2600]
const LAST_STEP = STEP_MS.length - 1

// Dot positions as fractions of the chart area (0 = left / bottom, 1 = right / top).
// They are made-up positions for the illustration, NOT planets: the chart has no
// numbers and no names, so nothing here can be mistaken for real data.
const DOTS = [
  [0.07, 0.16], [0.12, 0.31], [0.17, 0.21], [0.2, 0.63], [0.26, 0.4], [0.3, 0.11],
  [0.35, 0.55], [0.39, 0.27], [0.45, 0.76], [0.5, 0.37], [0.56, 0.19], [0.61, 0.67],
  [0.67, 0.47], [0.73, 0.85], [0.8, 0.29], [0.88, 0.58],
]
// Phones get every second dot only (a simpler animation).
const PHONE_DOTS = DOTS.filter((_, i) => i % 2 === 0)

// The filter shown in step 3: an area of the chart (same fractions as above).
const FILTER = { x0: 0.04, x1: 0.42, y0: 0.06, y1: 0.45 }
const FILTER_CHIPS = ['Radius range', 'Orbital period', 'Has mass']

// The plot area inside the SVG (viewBox 0 0 400 250).
const PLOT = { left: 40, right: 388, top: 14, bottom: 212 }
const toX = (fx) => PLOT.left + fx * (PLOT.right - PLOT.left)
const toY = (fy) => PLOT.bottom - fy * (PLOT.bottom - PLOT.top)
const isInsideFilter = ([fx, fy]) => fx >= FILTER.x0 && fx <= FILTER.x1 && fy >= FILTER.y0 && fy <= FILTER.y1

// Looping illustration of the Space Explorer chart: axes, dots appearing one by one,
// filter chips sliding in, then the dots outside the filter fade.
// Phones get fewer dots and no sliding; "reduce motion" shows the finished chart, still.
export function ExoplanetChartDemo() {
  const reduceMotion = useReducedMotion()
  const simple = !useMediaQuery('(min-width: 768px)')
  const [ref, playing] = usePlayWhenVisible({ exclusive: true }) // heavy: only one plays at a time
  const loop = useLoopStep(STEP_MS, playing && !reduceMotion)
  const step = reduceMotion ? LAST_STEP : loop.step
  const dots = simple ? PHONE_DOTS : DOTS
  const filterOn = step >= 3

  return (
    <IllustrationFrame
      title="Exoplanet chart"
      summary="A scatter chart with radius on the vertical axis and orbital period on the horizontal axis. Dots appear one by one, filter chips are added, and the dots that match the filter stay bright while the others fade."
    >
      <div ref={ref} data-animation="exoplanet chart illustration" data-playing={playing && !reduceMotion}>
        {/* Filter chips */}
        <div className="flex min-h-9 flex-wrap items-center gap-2">
          <SlidersHorizontal className="mr-1 size-3.5 text-fg-faint" strokeWidth={2} />
          {FILTER_CHIPS.map((chip, i) => (
            <motion.span
              key={chip}
              initial={false}
              animate={{ opacity: step >= 2 ? 1 : 0, x: step >= 2 || simple ? 0 : 24 }}
              transition={{ duration: 0.35, ease: EASE, delay: step === 2 ? i * 0.15 : 0 }}
              className={cn(
                'caps border px-3 py-2 text-[10px] transition-colors duration-300',
                filterOn ? 'border-fg text-fg' : 'border-hairline-strong text-fg-muted',
              )}
            >
              {chip}
            </motion.span>
          ))}
        </div>

        <svg viewBox="0 0 400 250" className="mt-4 w-full">
          {/* faint grid */}
          {[0.25, 0.5, 0.75].map((f) => (
            <g key={f} className="stroke-white/[0.07]" strokeDasharray="2 4">
              <line x1={PLOT.left} x2={PLOT.right} y1={toY(f)} y2={toY(f)} />
              <line x1={toX(f)} x2={toX(f)} y1={PLOT.top} y2={PLOT.bottom} />
            </g>
          ))}

          {/* axes, drawn from top-left down and to the right */}
          <motion.path
            key={loop.cycle}
            d={`M${PLOT.left} ${PLOT.top} V${PLOT.bottom} H${PLOT.right}`}
            fill="none"
            className="stroke-white/45"
            strokeWidth={1}
            initial={reduceMotion ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.6, ease: EASE }}
          />
          <text
            transform={`translate(16 ${(PLOT.top + PLOT.bottom) / 2}) rotate(-90)`}
            textAnchor="middle"
            className="fill-fg-faint font-display text-[12px] sm:text-[8.5px] font-semibold tracking-[0.18em] uppercase"
          >
            Radius
          </text>
          <text
            x={PLOT.right}
            y={236}
            textAnchor="end"
            className="fill-fg-faint font-display text-[12px] sm:text-[8.5px] font-semibold tracking-[0.18em] uppercase"
          >
            Orbital period
          </text>

          {/* the filter area (step 3) */}
          <motion.rect
            x={toX(FILTER.x0)}
            y={toY(FILTER.y1)}
            width={toX(FILTER.x1) - toX(FILTER.x0)}
            height={toY(FILTER.y0) - toY(FILTER.y1)}
            fill="rgb(255 255 255 / 0.04)"
            className="stroke-white/50"
            strokeDasharray="4 4"
            initial={false}
            animate={{ opacity: filterOn ? 1 : 0 }}
            transition={{ duration: 0.35, ease: EASE }}
          />

          {/* dots: appear one by one; with the filter on, the ones outside fade */}
          {dots.map((dot, i) => {
            const shown = step >= 1
            const dimmed = filterOn && !isInsideFilter(dot)
            return (
              <motion.circle
                key={dot.join()}
                cx={toX(dot[0])}
                cy={toY(dot[1])}
                className="fill-white"
                initial={false}
                animate={{ opacity: !shown ? 0 : dimmed ? 0.2 : 1, r: filterOn && !dimmed ? 5 : 3.5 }}
                transition={{ duration: 0.3, ease: EASE, delay: step === 1 ? i * (simple ? 0.15 : 0.08) : 0 }}
              />
            )
          })}
        </svg>

        <motion.p
          initial={false}
          animate={{ opacity: filterOn ? 1 : 0 }}
          transition={{ duration: 0.3, ease: EASE }}
          className="mt-3 font-mono text-[10px] tracking-[0.12em] text-fg-faint uppercase"
        >
          Planets that match every filter stay bright
        </motion.p>
      </div>
    </IllustrationFrame>
  )
}
