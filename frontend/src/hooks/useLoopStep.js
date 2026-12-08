import { useEffect, useState } from 'react'

// Drives a looping step-by-step animation.
//   durations = how long each step lasts, in milliseconds, e.g. [3000, 3000, 3000, 3000]
//   running   = false pauses the loop (off screen, tab hidden, or "reduce motion")
// Returns { step, cycle }: step goes 0, 1, 2, ... and back to 0; cycle counts the
// loops, so a component can use it as a React key to replay its entrance animations.
export function useLoopStep(durations, running) {
  const [position, setPosition] = useState({ step: 0, cycle: 0 })

  useEffect(() => {
    if (!running) return undefined
    const timer = setTimeout(() => {
      setPosition(({ step, cycle }) =>
        step + 1 < durations.length ? { step: step + 1, cycle } : { step: 0, cycle: cycle + 1 },
      )
    }, durations[position.step])
    return () => clearTimeout(timer)
  }, [position, running, durations])

  return position
}
