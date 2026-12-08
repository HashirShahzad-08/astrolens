import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'

// Tells a looping animation when it is allowed to move: only while it is (at least
// partly) on screen AND the browser tab is visible. Saves battery and CPU.
//
//   const [ref, playing] = usePlayWhenVisible()
//   <div ref={ref} style={{ animationPlayState: playing ? 'running' : 'paused' }}>
//
// exclusive = true is for "heavy" animations (the step-by-step illustrations, which are
// driven by JavaScript). Of all exclusive animations on screen, only ONE plays: the one
// with the most pixels visible. While scrolling from one Home section to the next, the
// one leaving the screen pauses as soon as the next one is the bigger of the two.
export function usePlayWhenVisible({ exclusive = false } = {}) {
  const ref = useRef(null)
  const id = useId()
  const [onScreen, setOnScreen] = useState(false)
  const [tabVisible, setTabVisible] = useState(() => !document.hidden)
  const leaderId = useSyncExternalStore(subscribe, mostVisibleId, () => null)

  // IntersectionObserver: the browser tells us when the element enters or leaves the
  // screen, and (thanks to the list of thresholds) roughly how much of it is visible.
  useEffect(() => {
    const element = ref.current
    if (!element) return undefined
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1]
        setOnScreen(entry.isIntersecting)
        if (exclusive) setVisibleHeight(id, entry.isIntersecting ? entry.intersectionRect.height : 0)
      },
      { threshold: THRESHOLDS },
    )
    observer.observe(element)
    return () => {
      observer.disconnect()
      if (exclusive) setVisibleHeight(id, 0)
    }
  }, [exclusive, id])

  // visibilitychange: fires when the user switches to another tab or minimises the window.
  useEffect(() => {
    const onChange = () => setTabVisible(!document.hidden)
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])

  const allowed = !exclusive || leaderId === id
  return [ref, onScreen && tabVisible && allowed]
}

// Report visibility at 0%, 10%, 20% ... 100% of the element.
const THRESHOLDS = Array.from({ length: 11 }, (_, i) => i / 10)

// ---- The small shared list behind `exclusive` ----
// visibleHeights: animation id -> how many pixels of it are on screen right now.
const visibleHeights = new Map()
const listeners = new Set()

function setVisibleHeight(id, pixels) {
  if (pixels > 0) visibleHeights.set(id, pixels)
  else visibleHeights.delete(id)
  listeners.forEach((notify) => notify())
}

function mostVisibleId() {
  let bestId = null
  let bestPixels = 0
  for (const [id, pixels] of visibleHeights) {
    if (pixels > bestPixels) {
      bestId = id
      bestPixels = pixels
    }
  }
  return bestId
}

function subscribe(notify) {
  listeners.add(notify)
  return () => listeners.delete(notify)
}
