import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CircleAlert, X } from 'lucide-react'
import { getExoplanetDetails } from '../../api.js'
import { formatUncertainty } from '../../lib/format.js'
import { MassTag, SourceLine, TextValue, Value } from './Values.jsx'
import { explainError } from './explainError.js'

// Every field GET /api/exoplanets/{name} returns, grouped, with units in plain text.
// [archive column, label, unit, decimals, upper error column, lower error column]
const GROUPS = [
  {
    title: 'Planet',
    fields: [
      ['pl_rade', 'Radius', 'Earth radii', 3, 'pl_radeerr1', 'pl_radeerr2'],
      ['pl_bmasse', 'Mass', 'Earth masses', 3, 'pl_bmasseerr1', 'pl_bmasseerr2'],
      ['pl_orbper', 'Orbital period', 'days', 6],
      ['pl_eqt', 'Equilibrium temperature', 'K', 1],
      ['pl_insol', 'Insolation (light received)', 'times what Earth receives', 3],
    ],
  },
  {
    title: 'Host star',
    fields: [
      ['hostname', 'Name', null, null],
      ['st_spectype', 'Spectral type', null, null],
      ['st_teff', 'Surface temperature', 'K', 0],
      ['st_rad', 'Radius', 'Solar radii', 4],
    ],
  },
  {
    title: 'Position and discovery',
    fields: [
      ['sy_dist', 'Distance from the Sun', 'parsecs', 3],
      ['ra', 'Right ascension (RA)', 'degrees', 5],
      ['dec', 'Declination (Dec)', 'degrees', 5],
      ['disc_year', 'Discovery year', null, null],
      ['discoverymethod', 'Discovery method', null, null],
    ],
  },
]

export function PlanetDrawer({ name, onClose }) {
  // The last answer, and which planet it is for. While it is for another planet, we are loading.
  const [state, setState] = useState({ name: null, data: null, error: null })
  const closeRef = useRef(null)
  const loading = Boolean(name) && state.name !== name

  // Load the planet whenever a new name is opened.
  useEffect(() => {
    if (!name) return
    let cancelled = false
    getExoplanetDetails(name)
      .then((data) => !cancelled && setState({ name, data, error: null }))
      .catch((error) => {
        if (cancelled) return
        // 404: the archive has no planet with exactly this name (the backend's message says so).
        const message = error.status === 404 ? error.data?.message || error.message : explainError(error)
        setState({ name, data: null, error: message })
      })
    return () => {
      cancelled = true
    }
  }, [name])

  // Escape closes the panel; focus starts on the close button.
  useEffect(() => {
    if (!name) return
    closeRef.current?.focus()
    const onKey = (event) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [name, onClose])

  if (!name) return null
  const current = loading ? { data: null, error: null } : state
  const planet = current.data?.planet

  // Rendered straight into <body> (a "portal"), so it covers the top navigation bar too.
  // z-60: above the navigation (z-50), below the cursor sparkles (z-70), which keep working.
  return createPortal(
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-labelledby="planet-title">
      <button type="button" aria-label="Close the planet details" onClick={onClose} className="absolute inset-0 bg-black/70" />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-[460px] flex-col border-l border-hairline-strong bg-ink-950">
        <header className="flex items-start justify-between gap-4 border-b border-hairline px-5 py-4">
          <div>
            <p className="caps text-[10.5px] text-fg-faint">Planet details</p>
            <h2 id="planet-title" className="mt-2 font-display text-2xl leading-tight font-bold tracking-[0.03em] uppercase">
              {name}
            </h2>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="border border-hairline-strong p-2 text-fg-muted hover:border-fg hover:text-fg">
            <X className="size-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          {loading && (
            <div aria-label="Loading" className="space-y-3">
              {Array.from({ length: 10 }, (_, index) => (
                <div key={index} className="h-8 animate-pulse bg-white/[0.06]" />
              ))}
            </div>
          )}

          {current.error && (
            <p role="alert" className="flex gap-2 border border-warn-400/40 bg-warn-400/[0.06] p-3 text-sm leading-relaxed text-warn-200">
              <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warn-300" />
              {current.error}
            </p>
          )}

          {planet && (
            <div className="space-y-7">
              <SourceLine source={current.data.source} />
              {GROUPS.map((group) => (
                <section key={group.title}>
                  <h3 className="mb-2 caps text-[11px] text-fg-faint">{group.title}</h3>
                  <dl className="divide-y divide-hairline border-y border-hairline">
                    {group.fields.map(([key, label, unit, decimals, upper, lower]) => {
                      const error = upper ? formatUncertainty(planet[upper], planet[lower]) : null
                      return (
                        <div key={key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-3 py-2.5">
                          <dt className="text-sm text-fg-muted">
                            {label}
                            <span className="mt-0.5 block font-mono text-[10px] text-fg-faint">{key}</span>
                          </dt>
                          <dd className="text-sm">
                            {decimals === null ? <TextValue value={planet[key]} /> : <Value value={planet[key]} decimals={decimals} />}
                            {unit && planet[key] != null && <span className="ml-1.5 text-fg-faint">{unit}</span>}
                            {key === 'pl_bmasse' && planet[key] != null && <MassTag basis={planet.mass_basis} />}
                            {error && <span className="mt-1 block font-mono text-[11px] text-fg-faint">uncertainty {error}</span>}
                          </dd>
                        </div>
                      )
                    })}
                  </dl>
                  {group.title === 'Planet' && planet.pl_bmasse != null && (
                    <p className="mt-3 text-sm leading-relaxed text-fg-muted">
                      <span className="text-fg-faint">How the mass was obtained: </span>
                      {planet.mass_basis}
                      {planet.pl_bmassprov && <span className="font-mono text-[11px] text-fg-faint"> (archive: {planet.pl_bmassprov})</span>}
                    </p>
                  )}
                </section>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  )
}
