import { useCallback, useEffect, useRef, useState } from 'react'
import { CircleAlert } from 'lucide-react'
import { searchExoplanets } from '../api.js'
import { ComparePanel } from '../components/explorer/ComparePanel.jsx'
import { ExplorerFilters } from '../components/explorer/ExplorerFilters.jsx'
import { PlanetDrawer } from '../components/explorer/PlanetDrawer.jsx'
import { PlanetTable } from '../components/explorer/PlanetTable.jsx'
import { RadiusPeriodChart } from '../components/explorer/RadiusPeriodChart.jsx'
import { SourceLine } from '../components/explorer/Values.jsx'
import { explainError } from '../components/explorer/explainError.js'
import { OutlineButton } from '../components/ui/OutlineButton.jsx'
import { BackendWakingNotice } from '../components/layout/BackendWakingNotice.jsx'
import { PageHeader } from '../components/ui/PageHeader.jsx'
import { EMPTY_FILTERS, validateFilters } from '../lib/explorerFilters.js'

const MAX_SELECTED = 4

// Space Explorer: search the NASA Exoplanet Archive through our backend (no Gemini involved).
// The backend filters and sorts in Python; this page only shows what it returns.
export default function SpaceExplorer() {
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [problems, setProblems] = useState({})
  const [result, setResult] = useState(null) // the last successful search (planets, total_matches, source...)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [selected, setSelected] = useState([]) // planet names ticked for comparison (2 to 4)
  const [openName, setOpenName] = useState(null) // planet shown in the details panel
  const [searchId, setSearchId] = useState(0) // a new table (and table sort) for every search
  const latestRequest = useRef(0)

  // Ask the backend. Each request gets a number; only the answer to the NEWEST one is shown
  // (if an older, slower search answers later, it is ignored).
  const fetchSearch = useCallback((values) => {
    const request = ++latestRequest.current
    return searchExoplanets({ ...values, host_star: values.host_star.trim() }).then(
      (data) => ({ request, data }),
      (problem) => ({ request, problem }),
    )
  }, [])

  const showAnswer = useCallback(({ request, data, problem }) => {
    if (request !== latestRequest.current) return
    if (problem) {
      setError(explainError(problem))
    } else {
      setResult(data)
      setSearchId(request)
      setError(null)
    }
    setLoading(false)
  }, [])

  // Search button / presets: check the inputs first, then search.
  function runSearch(values) {
    const found = validateFilters(values)
    setProblems(found)
    if (Object.keys(found).length) return
    setLoading(true)
    setError(null)
    fetchSearch(values).then(showAnswer)
  }

  // First visit: the default search (all planets, by name, 25 rows). "loading" starts as true.
  useEffect(() => {
    fetchSearch(EMPTY_FILTERS).then(showAnswer)
  }, [fetchSearch, showAnswer])

  function changeFilter(field, value) {
    setFilters((current) => ({ ...current, [field]: value }))
    setProblems((current) => {
      const next = { ...current }
      delete next[field]
      return next
    })
  }

  function usePreset(preset) {
    setFilters(preset.filters)
    runSearch(preset.filters)
  }

  function toggle(name) {
    setSelected((current) =>
      current.includes(name)
        ? current.filter((n) => n !== name)
        : current.length < MAX_SELECTED
          ? [...current, name]
          : current,
    )
  }

  const closeDrawer = useCallback(() => setOpenName(null), [])
  const planets = result?.planets ?? []

  return (
    <>
      <PageHeader
        title="Space Explorer"
        line="Search, filter and compare real exoplanets from the NASA Exoplanet Archive."
        action={
          <OutlineButton to="/" back variant="ghost">
            Back to home
          </OutlineButton>
        }
      />

      <div className="mx-auto w-full max-w-content space-y-8 px-gutter pt-12 pb-24 sm:pt-16">
        <BackendWakingNotice />
        <ExplorerFilters
          filters={filters}
          problems={problems}
          busy={loading}
          onChange={changeFilter}
          onSearch={() => runSearch(filters)}
          onPreset={usePreset}
        />

        {/* ---------- results ---------- */}
        <section aria-labelledby="results-title" aria-busy={loading}>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div>
              <h2 id="results-title" className="caps text-[11px] text-fg-muted">
                Results
              </h2>
              <p aria-live="polite" className="mt-2 text-sm text-fg">
                {loading
                  ? 'Asking the NASA Exoplanet Archive… (this can take a few seconds)'
                  : result
                    ? `${result.count} of ${result.total_matches} matching planets shown`
                    : ''}
              </p>
              {!loading && result?.sort_note && <p className="mt-1 max-w-3xl text-xs text-fg-faint">{result.sort_note}</p>}
            </div>
            {result && !loading && <SourceLine source={result.source} />}
          </div>

          {error && (
            <p role="alert" className="notice-warn mb-4 flex gap-2 p-4 text-sm leading-relaxed text-warn-200">
              <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warn-300" />
              <span>
                {error}
                {result && <span className="mt-1 block text-fg-muted">The table below still shows the previous search.</span>}
              </span>
            </p>
          )}

          {!loading && result && planets.length === 0 ? (
            <p className="panel p-6 text-sm leading-relaxed text-fg-muted">
              No planet in the archive matches these filters. Try a wider range, or check the host star&apos;s exact
              name (for example “TRAPPIST-1”).
            </p>
          ) : (
            (loading || result) && (
              <PlanetTable
                key={searchId}
                planets={planets}
                loading={loading}
                selected={selected}
                maxSelected={MAX_SELECTED}
                onToggle={toggle}
                onOpen={setOpenName}
              />
            )
          )}
        </section>

        {/* ---------- chart + compare ---------- */}
        {result && planets.length > 0 && (
          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
            <section aria-labelledby="chart-title" className="panel p-4 sm:p-6">
              <h2 id="chart-title" className="mb-4 caps text-[11px] text-fg-muted">
                Radius against orbital period
              </h2>
              <RadiusPeriodChart planets={planets} selected={selected} sourceName={result.source?.name} />
            </section>
            <ComparePanel
              selected={selected}
              maxSelected={MAX_SELECTED}
              onRemove={toggle}
              onClear={() => setSelected([])}
              onOpen={setOpenName}
            />
          </div>
        )}
      </div>

      <PlanetDrawer name={openName} onClose={closeDrawer} />
    </>
  )
}
