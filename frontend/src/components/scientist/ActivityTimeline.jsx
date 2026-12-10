import { Check, ChevronRight, CircleAlert, LoaderCircle } from 'lucide-react'
import { cn } from '../../lib/cn.js'

// "1840" ms -> "1.8 s"; "950" -> "950 ms". Durations come from the backend's step events.
function formatDuration(ms) {
  if (typeof ms !== 'number') return ''
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`
}

const STATUS = {
  running: { Icon: LoaderCircle, label: 'Running', iconClass: 'animate-spin text-fg-muted' },
  done: { Icon: Check, label: 'Done', iconClass: 'text-fg' },
  error: { Icon: CircleAlert, label: 'Error', iconClass: 'text-warn-300' },
}

// The live "Agent activity" list: one row per tool call, in the order they happened.
//   steps       = [{ id, tool, arguments, status: running|done|error, result_summary, duration_ms }]
//   stage       = what the agent is doing now (e.g. "Gemini call 2 (research)"), while running
//   highlighted = call id to highlight (after clicking an evidence button in the report)
export function ActivityTimeline({ steps, running, stage, highlighted }) {
  return (
    <section aria-label="Agent activity" className="border border-hairline bg-black/70">
      <header className="flex items-center justify-between gap-3 border-b border-hairline px-4 py-3">
        <h3 className="caps text-[11px] text-fg-muted">Agent activity</h3>
        <span className="font-mono text-[10.5px] text-fg-faint">
          {steps.length} tool call{steps.length === 1 ? '' : 's'}
        </span>
      </header>

      <ol className="relative space-y-1 p-3">
        {steps.map((step) => (
          <StepRow key={step.id} step={step} highlighted={highlighted === step.id} />
        ))}
        {!steps.length && !running && <li className="px-2 py-3 text-sm text-fg-faint">No tool calls were made.</li>}
      </ol>

      {running && (
        <p aria-live="polite" className="flex items-center gap-2 border-t border-hairline px-4 py-3 text-sm text-fg-muted">
          <LoaderCircle aria-hidden="true" className="size-3.5 shrink-0 animate-spin" />
          {describeStage(stage)}
        </p>
      )}
    </section>
  )
}

// "Gemini call 2 (research)" -> a short sentence for the live status line.
function describeStage(stage) {
  if (!stage) return 'Starting…'
  if (stage.startsWith('tool calls')) return 'Running the research tools on real data…'
  if (stage.includes('(report)')) return `Writing the report (${stage.replace(' (report)', '')})…`
  if (stage.includes('(research)')) return `Gemini is choosing what to look up (${stage.replace(' (research)', '')})…`
  return stage
}

function StepRow({ step, highlighted }) {
  const status = STATUS[step.status] ?? STATUS.done
  const isError = step.status === 'error'

  return (
    <li
      id={`step-${step.id}`}
      className={cn(
        'scroll-mt-28 border px-3 py-3 transition-colors duration-500',
        isError ? 'border-warn-400/40 bg-warn-400/[0.06]' : 'border-transparent',
        highlighted && (isError ? 'border-warn-300 bg-warn-400/15' : 'border-fg/70 bg-white/[0.08]'),
      )}
    >
      <div className="flex items-start gap-3">
        <status.Icon aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', status.iconClass)} strokeWidth={2} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="font-mono text-[11px] text-fg-faint">{step.id}</span>
            <span className="font-mono text-[13px] break-all text-fg">{step.tool}</span>
            <span className="sr-only">{status.label}</span>
            {step.duration_ms != null && step.status !== 'running' && (
              <span className="ml-auto font-mono text-[11px] text-fg-faint">{formatDuration(step.duration_ms)}</span>
            )}
          </div>

          {step.status === 'running' ? (
            <p className="mt-1 text-sm text-fg-faint">Running…</p>
          ) : (
            <p className={cn('mt-1 text-sm leading-snug', isError ? 'text-warn-200' : 'text-fg-muted')}>
              {step.result_summary}
            </p>
          )}

          <details className="group mt-2">
            <summary className="flex cursor-pointer list-none items-center gap-1 font-mono text-[10.5px] tracking-[0.08em] text-fg-faint uppercase hover:text-fg-muted [&::-webkit-details-marker]:hidden">
              <ChevronRight aria-hidden="true" className="size-3 transition-transform group-open:rotate-90" />
              Arguments
            </summary>
            <pre className="mt-2 overflow-x-auto border border-hairline bg-ink-900 p-2.5 font-mono text-[11.5px] leading-relaxed text-fg-muted">
              {JSON.stringify(step.arguments ?? {}, null, 2)}
            </pre>
          </details>
        </div>
      </div>
    </li>
  )
}
