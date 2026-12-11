import { API_BASE_URL } from '../../api.js'
import { cn } from '../../lib/cn.js'

// Small soft, borderless pill showing whether the FastAPI backend answers /api/health.
// "status" comes from the useBackendHealth() hook: 'checking' | 'connected' | 'offline'.
// White = connected, amber = not connected (amber is only used for warnings).
const LOOK = {
  checking: { label: 'Checking backend', dot: 'bg-fg-faint', text: 'text-fg-muted', fill: 'bg-white/[0.07]' },
  // Free hosts sleep when idle: the first request can take about a minute (amber = not connected yet).
  waking: {
    label: 'Backend is waking up (free host, can take about a minute)...',
    short: 'Backend waking up',
    dot: 'bg-warn-400',
    text: 'text-warn-300',
    fill: 'bg-warn-400/10',
  },
  connected: { label: 'Backend connected', dot: 'bg-fg', text: 'text-fg', fill: 'bg-white/[0.07]' },
  offline: { label: 'Backend offline', dot: 'bg-warn-400', text: 'text-warn-300', fill: 'bg-warn-400/10' },
}

export function BackendStatusBadge({ status, compact = false, className }) {
  const look = LOOK[status] ?? LOOK.checking

  return (
    <span
      role="status"
      title={`${look.label} (${API_BASE_URL || 'no backend address set'})`}
      aria-label={look.label}
      className={cn(
        'inline-flex h-8 items-center gap-2 rounded-full px-3 font-mono text-[10px] tracking-[0.14em] uppercase backdrop-blur-sm',
        look.fill,
        look.text,
        className,
      )}
    >
      <span className="relative flex size-1.5 shrink-0">
        {status === 'connected' && <span className={cn('absolute inset-0 rounded-full animate-pulse-ring', look.dot)} />}
        <span className={cn('relative size-1.5 rounded-full', look.dot)} />
      </span>
      {/* compact: label hidden on very small phones and on 1024-1279px screens,
          where the nav links need the room. Screen readers always hear it. */}
      <span className={cn(compact && 'sr-only sm:not-sr-only lg:sr-only xl:not-sr-only')}>{compact && look.short ? look.short : look.label}</span>
    </span>
  )
}
