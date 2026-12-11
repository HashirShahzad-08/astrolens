import { Hourglass } from 'lucide-react'
import { useBackendStatus } from '../../hooks/useBackendHealth.js'

// Shown at the top of the pages that need the backend while it is waking up.
// (Free hosts sleep when idle; the first request can take about a minute. The app retries by
// itself. Nothing is shown as data until the real backend answers.)
export function BackendWakingNotice() {
  if (useBackendStatus() !== 'waking') return null
  return (
    <p role="status" className="notice-warn mb-6 flex items-start gap-2 p-4 text-sm leading-relaxed text-warn-200">
      <Hourglass aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warn-300" />
      Backend is waking up (free host, can take about a minute)...
    </p>
  )
}
