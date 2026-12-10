import { CircleAlert, Search } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { LIMIT_OPTIONS, PRESETS, RANGES, SORT_OPTIONS } from '../../lib/explorerFilters.js'

const INPUT =
  'h-10 w-full min-w-0 border bg-black px-3 font-mono text-sm text-fg placeholder:text-fg-faint focus:border-fg focus:outline-none'

export function ExplorerFilters({ filters, problems, busy, onChange, onSearch, onPreset }) {
  const messages = [...new Set(Object.values(problems))]

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        onSearch()
      }}
      className="border border-hairline bg-black/70 p-4 sm:p-6"
      noValidate
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-2 caps text-[11px] text-fg-faint">Presets</span>
        {PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            disabled={busy}
            onClick={() => onPreset(preset)}
            className="caps border border-hairline-strong px-3 py-2 text-[10.5px] text-fg-muted transition-colors hover:border-fg hover:text-fg disabled:opacity-40"
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-4">
        {RANGES.map((range) => (
          <fieldset key={range.label}>
            <legend className="mb-2 text-sm text-fg-muted">
              {range.label} <span className="text-fg-faint">({range.unit})</span>
            </legend>
            <div className="flex items-center gap-2">
              {[range.min, range.max].map((field, index) => (
                <input
                  key={field}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  aria-label={`${range.label} ${index === 0 ? 'minimum' : 'maximum'} (${range.unit})`}
                  aria-invalid={Boolean(problems[field])}
                  placeholder={index === 0 ? 'min' : 'max'}
                  value={filters[field]}
                  onChange={(event) => onChange(field, event.target.value)}
                  className={cn(INPUT, problems[field] ? 'border-warn-400' : 'border-hairline-strong')}
                />
              ))}
            </div>
          </fieldset>
        ))}

        <div>
          <label htmlFor="host-star" className="mb-2 block text-sm text-fg-muted">
            Host star <span className="text-fg-faint">(exact name)</span>
          </label>
          <input
            id="host-star"
            type="text"
            placeholder="e.g. TRAPPIST-1"
            maxLength={100}
            value={filters.host_star}
            onChange={(event) => onChange('host_star', event.target.value)}
            className={cn(INPUT, problems.host_star ? 'border-warn-400' : 'border-hairline-strong')}
          />
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-end gap-x-6 gap-y-4">
        <div className="min-w-56 flex-1 sm:flex-none">
          <label htmlFor="sort-by" className="mb-2 block text-sm text-fg-muted">
            Sort by
          </label>
          <select
            id="sort-by"
            value={filters.sort_by}
            onChange={(event) => onChange('sort_by', event.target.value)}
            className={cn(INPUT, 'border-hairline-strong font-sans')}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm text-fg-muted">Show</legend>
          <div className="flex">
            {LIMIT_OPTIONS.map((limit) => (
              <button
                key={limit}
                type="button"
                aria-pressed={filters.limit === limit}
                onClick={() => onChange('limit', limit)}
                className={cn(
                  '-ml-px h-10 w-12 border font-mono text-sm transition-colors first:ml-0',
                  filters.limit === limit
                    ? 'relative z-10 border-fg bg-white/10 text-fg'
                    : 'border-hairline-strong text-fg-muted hover:text-fg',
                )}
              >
                {limit}
              </button>
            ))}
          </div>
        </fieldset>

        <button
          type="submit"
          disabled={busy}
          className="caps ml-auto inline-flex h-12 items-center gap-3 border border-fg bg-black/35 px-6 text-fg transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Search aria-hidden="true" className="size-4" strokeWidth={1.5} />
          {busy ? 'Searching…' : 'Search'}
        </button>
      </div>

      {messages.length > 0 && (
        <ul role="alert" className="mt-5 space-y-1.5 border border-warn-400/40 bg-warn-400/[0.06] p-3">
          {messages.map((message) => (
            <li key={message} className="flex items-start gap-2 text-sm text-warn-200">
              <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warn-300" />
              {message}
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}
