import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

// What the page shows while the server investigates the image.
// The server works through its steps in one go and does not report which step it is on,
// so this does NOT claim any step happened: the verbs only say "still working" and change
// every 2.5 s. The sources line is a fixed description of the order the server uses.
const VERBS = ['Looking', 'Studying', 'Checking', 'Comparing', 'Thinking']
const VERB_MS = 2500

export function ProcessingStatus({ previewUrl }) {
  const reduceMotion = useReducedMotion()
  const [index, setIndex] = useState(0)

  useEffect(() => {
    if (reduceMotion) return undefined
    const timer = setInterval(() => setIndex((i) => (i + 1) % VERBS.length), VERB_MS)
    return () => clearInterval(timer)
  }, [reduceMotion])

  return (
    <section aria-label="Analysis in progress" className="panel flex items-center gap-5 p-4 sm:p-6">
      {previewUrl && <img src={previewUrl} alt="" className="size-16 shrink-0 rounded-soft object-cover opacity-80 sm:size-20" />}
      <div className="min-w-0">
        {/* Screen readers hear this once; the changing verb below is hidden from them. */}
        <p role="status" className="sr-only">
          Investigating your image. This can take up to about a minute.
        </p>
        <p aria-hidden="true" className="flex items-baseline text-base text-fg">
          <span className="relative inline-block min-w-[6.5em]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={VERBS[index]}
                className="inline-block"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.35 }}
              >
                {VERBS[index]}
                <Dots />
              </motion.span>
            </AnimatePresence>
          </span>
        </p>
        <p className="mt-2 font-mono text-[11px] tracking-[0.04em] text-fg-faint">Gemini Vision → SIMBAD → NASA Images</p>
      </div>
    </section>
  )
}

// Three dots that fade in turn (still dots with "reduce motion").
function Dots() {
  return (
    <span>
      {[0, 1, 2].map((i) => (
        <span key={i} className="animate-dot" style={{ animationDelay: `${i * 0.2}s` }}>
          .
        </span>
      ))}
    </span>
  )
}
