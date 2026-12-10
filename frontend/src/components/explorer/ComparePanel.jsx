import { useState } from 'react'
import { CircleAlert, Scale, X } from 'lucide-react'
import { compareExoplanets } from '../../api.js'
import { formatNumber } from '../../lib/format.js'
import { MassTag, SourceLine, Value } from './Values.jsx'
import { explainError } from './explainError.js'

// Compare 2-4 selected planets with GET /api/exoplanets/compare.
// Every ratio, distance and rank shown here is computed by the backend (Python), not here.
export function ComparePanel({ selected, maxSelected, onRemove, onClear, onOpen }) {
  const [result, setResult] = useState(null) // { names, data }
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const key = selected.join('|')
  const upToDate = result?.names === key

  async function compare() {
    setLoading(true)
    setError(null)
    try {
      const data = await compareExoplanets(selected)
      setResult({ names: key, data })
    } catch (problem) {
      setError(explainError(problem))
    } finally {
      setLoading(false)
    }
  }

  const data = upToDate ? result.data : null

  return (
    <section aria-labelledby="compare-title" className="border border-hairline bg-black/70 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 id="compare-title" className="caps text-[11px] text-fg-muted">
          Compare planets
        </h2>
        <span className="font-mono text-[11px] text-fg-faint">
          {selected.length} / {maxSelected} selected
        </span>
      </div>

      {selected.length === 0 ? (
        <p className="mt-4 text-sm leading-relaxed text-fg-faint">
          Tick 2 to {maxSelected} planets in the table to compare their radius, orbital period and closeness to
          Earth&apos;s size.
        </p>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          {selected.map((name) => (
            <span key={name} className="inline-flex items-center gap-1 border border-fg/50 py-1 pr-1 pl-2.5 text-sm">
              {name}
              <button
                type="button"
                onClick={() => onRemove(name)}
                aria-label={`Remove ${name}`}
                className="p-1 text-fg-faint hover:text-fg"
              >
                <X className="size-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={compare}
          disabled={selected.length < 2 || loading || upToDate}
          className="caps inline-flex h-11 items-center gap-2 border border-fg px-5 text-[11px] text-fg transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Scale aria-hidden="true" className="size-4" strokeWidth={1.5} />
          {loading ? 'Comparing…' : upToDate ? 'Compared' : `Compare ${selected.length >= 2 ? selected.length : ''} planets`}
        </button>
        {selected.length > 0 && (
          <button type="button" onClick={onClear} className="text-sm text-fg-faint underline underline-offset-4 hover:text-fg">
            Clear selection
          </button>
        )}
        {selected.length === 1 && <span className="text-sm text-fg-faint">Select at least one more.</span>}
        {result && !upToDate && !loading && (
          <span className="text-sm text-fg-faint">The selection changed: compare again.</span>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-4 flex gap-2 border border-warn-400/40 bg-warn-400/[0.06] p-3 text-sm text-warn-200">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warn-300" />
          {error}
        </p>
      )}

      {loading && <div aria-hidden="true" className="mt-5 h-40 animate-pulse bg-white/[0.05]" />}

      {data && !loading && <CompareResult data={data} onOpen={onOpen} />}
    </section>
  )
}

function CompareResult({ data, onOpen }) {
  return (
    <div className="mt-6 space-y-5">
      <SourceLine source={data.source} />

      {/* One card per planet, ranked by closeness to Earth's radius (fits narrow columns and phones). */}
      <ol className="divide-y divide-hairline border-y border-hairline">
        {[...data.planets]
          .sort((a, b) => (a.comparison.rank_by_earth_radius_closeness ?? 99) - (b.comparison.rank_by_earth_radius_closeness ?? 99))
          .map((planet) => (
            <li key={planet.pl_name} className="flex gap-4 py-3.5">
              <span
                title="Rank by closeness to 1 Earth radius"
                className="flex size-8 shrink-0 items-center justify-center border border-hairline-strong font-mono text-sm"
              >
                {planet.comparison.rank_by_earth_radius_closeness ?? '–'}
              </span>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => onOpen(planet.pl_name)}
                  className="text-left font-medium underline decoration-hairline-strong underline-offset-4 hover:decoration-fg"
                >
                  {planet.pl_name}
                </button>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-3">
                  <Fact label="Radius" unit="Earth radii">
                    <Value value={planet.pl_rade} />
                  </Fact>
                  <Fact label="Radius ratio" unit="vs smallest">
                    <Ratio value={planet.comparison.radius_ratio_vs_smallest} />
                  </Fact>
                  <Fact label="Distance from 1" unit="Earth radii">
                    <Value value={planet.comparison.distance_from_1_earth_radius} decimals={4} />
                  </Fact>
                  <Fact label="Period" unit="days">
                    <Value value={planet.pl_orbper} decimals={4} />
                  </Fact>
                  <Fact label="Period ratio" unit="vs shortest">
                    <Ratio value={planet.comparison.period_ratio_vs_shortest} />
                  </Fact>
                  <Fact label="Mass" unit="Earth masses">
                    <Value value={planet.pl_bmasse} />
                    {planet.pl_bmasse != null && <MassTag basis={planet.mass_basis} />}
                  </Fact>
                </dl>
              </div>
            </li>
          ))}
      </ol>

      {data.ranking_by_earth_radius_closeness?.length > 0 && (
        <p className="text-sm leading-relaxed text-fg-muted">
          <span className="text-fg-faint">Closest to Earth&apos;s radius first: </span>
          {data.ranking_by_earth_radius_closeness.join(' → ')}
        </p>
      )}

      {data.ties?.map((tie) => (
        <p key={tie.planets.join()} className="border border-hairline-strong p-3 text-sm leading-relaxed text-fg-muted">
          <span className="font-medium text-fg">Exact tie: {tie.planets.join(' and ')}</span> (radii{' '}
          {tie.radii.join(' and ')} Earth radii). {tie.note}
        </p>
      ))}

      {[...(data.mass_notes ?? []), ...(data.not_found?.length ? [`Not found in the archive: ${data.not_found.join(', ')}.`] : [])].map(
        (note) => (
          <p key={note} className="flex gap-2 border border-warn-400/40 bg-warn-400/[0.06] p-3 text-sm leading-relaxed text-warn-200">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warn-300" />
            {note}
          </p>
        ),
      )}

      {data.note && <p className="text-xs leading-relaxed text-fg-faint">{data.note}</p>}
    </div>
  )
}

function Fact({ label, unit, children }) {
  return (
    <div>
      <dt className="font-mono text-[10px] text-fg-faint">
        {label} <span className="opacity-70">({unit})</span>
      </dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  )
}

// "×1.168" (computed by the backend at full precision; shown rounded, exact on hover).
function Ratio({ value }) {
  if (value == null) return <Value value={null} />
  return (
    <span title={String(value)} className="font-mono tabular-nums">
      ×{formatNumber(value, 3)}
    </span>
  )
}
