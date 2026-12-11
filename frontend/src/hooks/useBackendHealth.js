import { createContext, useContext, useEffect, useState } from 'react'
import { WAKE_RETRY_MS, WAKE_WINDOW_MS, checkHealth } from '../api.js'

const CHECK_EVERY_MS = 20000

// Asks the backend "are you there?" now and every 20 seconds.
// Returns 'checking' (first check still running), 'connected', 'waking' or 'offline'.
// 'waking': no answer yet, but a free host can take about a minute to wake up, so we retry every
// few seconds (for up to WAKE_WINDOW_MS) before saying 'offline'. Nothing is ever shown as data meanwhile.
export function useBackendHealth() {
  const [status, setStatus] = useState('checking')

  useEffect(() => {
    let stopped = false
    let timer
    let failingSince = null

    async function check() {
      const ok = await checkHealth(failingSince ? 10000 : 4000)
      if (stopped) return
      let delay = CHECK_EVERY_MS
      if (ok) {
        failingSince = null
        setStatus('connected')
      } else {
        failingSince ??= Date.now()
        const waking = Date.now() - failingSince < WAKE_WINDOW_MS
        setStatus(waking ? 'waking' : 'offline')
        if (waking) delay = WAKE_RETRY_MS
      }
      timer = setTimeout(check, delay)
    }

    check()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [])

  return status
}

// AppLayout shares the one health check with every page through this context.
export const BackendHealthContext = createContext('checking')
export const useBackendStatus = () => useContext(BackendHealthContext)
