import { useEffect, useState } from 'react'
import { checkHealth } from '../api.js'

const CHECK_EVERY_MS = 20000

// Asks the backend "are you there?" now and every 20 seconds.
// Returns 'checking' (first check still running), 'connected' or 'offline'.
export function useBackendHealth() {
  const [status, setStatus] = useState('checking')

  useEffect(() => {
    let stopped = false
    let timer

    async function check() {
      const ok = await checkHealth()
      if (stopped) return
      setStatus(ok ? 'connected' : 'offline')
      timer = setTimeout(check, CHECK_EVERY_MS)
    }

    check()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [])

  return status
}
