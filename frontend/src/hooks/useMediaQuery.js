import { useCallback, useSyncExternalStore } from 'react'

// Returns true while a CSS media query matches, and updates when it changes.
//   const isDesktop = useMediaQuery('(min-width: 768px)')
export function useMediaQuery(query) {
  const subscribe = useCallback(
    (onChange) => {
      const media = window.matchMedia(query)
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    [query],
  )

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
}
