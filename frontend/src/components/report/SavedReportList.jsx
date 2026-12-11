import { useState } from 'react'
import { Image as ImageIcon, Sparkles, Trash2 } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { localDateTime, recordLabel } from '../../lib/reportMarkdown.js'

// The saved reports to pick from (newest first), each with a delete button, plus "Clear all"
// (which asks once more before deleting everything).
export function SavedReportList({ reports, selectedId, onSelect, onDelete, onClearAll }) {
  const [confirming, setConfirming] = useState(false)
  return (
    <div>
      <div className="flex items-center justify-between gap-3 border-b border-hairline pb-2">
        <h2 className="caps text-[11px] text-fg-muted">
          Saved reports <span className="font-mono text-fg-faint">({reports.length})</span>
        </h2>
        {!confirming && (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="caps min-h-10 px-2 text-[10px] text-fg-faint transition-colors hover:text-warn-300"
          >
            Clear all
          </button>
        )}
      </div>
      {confirming && (
        <div role="alert" className="mt-3 border border-warn-400/50 bg-warn-400/[0.07] p-3 text-sm text-warn-200">
          <p>Delete all {reports.length} saved reports from this browser tab?</p>
          <div className="mt-2.5 flex gap-2">
            <button
              type="button"
              onClick={() => {
                setConfirming(false)
                onClearAll()
              }}
              className="caps min-h-9 border border-warn-300 px-3 text-[10px] text-warn-300 hover:bg-warn-400/15"
            >
              Delete all
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="caps min-h-9 border border-hairline-strong px-3 text-[10px] text-fg-muted hover:text-fg"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      <p className="mt-3 text-xs leading-relaxed text-fg-faint">
        Kept in this browser tab only (at most 10). Closing the tab removes them.
      </p>

      <ul className="mt-3 space-y-2">
        {reports.map((report) => {
          const selected = report.id === selectedId
          const Icon = report.type === 'image' ? ImageIcon : Sparkles
          return (
            <li key={report.id} className={cn('flex border', selected ? 'border-fg/70 bg-white/[0.06]' : 'border-hairline')}>
              <button
                type="button"
                aria-current={selected ? 'true' : undefined}
                onClick={() => onSelect(report.id)}
                className="min-w-0 flex-1 p-3 text-left transition-colors hover:bg-white/[0.04]"
              >
                <span className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.12em] text-fg-faint uppercase">
                  <Icon aria-hidden="true" className="size-3" />
                  {report.type === 'image' ? 'Image investigation' : 'AI Scientist'}
                  {report.type === 'ai-scientist' && report.turns?.length > 1 && ` · ${report.turns.length} questions`}
                </span>
                <span className={cn('mt-1 line-clamp-2 block text-sm leading-snug', selected ? 'text-fg' : 'text-fg-muted')}>
                  {recordLabel(report)}
                </span>
                <span className="mt-1 block font-mono text-[10.5px] text-fg-faint">{localDateTime(report.updated_at ?? report.created_at)}</span>
              </button>
              <button
                type="button"
                onClick={() => onDelete(report.id)}
                aria-label={`Delete saved report: ${recordLabel(report)}`}
                title="Delete this saved report"
                className="flex w-11 shrink-0 items-center justify-center border-l border-hairline text-fg-faint transition-colors hover:text-warn-300"
              >
                <Trash2 aria-hidden="true" className="size-4" />
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
