import { useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { useMediaQuery } from '../../hooks/useMediaQuery.js'
import { cn } from '../../lib/cn.js'
import { formatUncertainty } from '../../lib/format.js'
import { MassTag, TextValue, Value } from './Values.jsx'

// The results: a table on wide screens, a list of small cards below 900 px.
// Only the essentials are shown here; everything else (star temperature, distance,
// discovery, coordinates...) is in the details drawer that opens from the planet's name.

// The sortable columns. "key" is the archive column used for sorting; "width" keeps the
// table inside the window (fixed layout: long names wrap instead of widening the column).
const COLUMNS = [
  { key: 'pl_name', label: 'Planet', unit: 'host star', width: '28%' },
  { key: 'pl_rade', label: 'Radius', unit: 'Earth radii', width: '15%' },
  { key: 'pl_bmasse', label: 'Mass', unit: 'Earth masses', width: '21%' },
  { key: 'pl_orbper', label: 'Orbital period', unit: 'days', width: '16%' },
  { key: 'pl_eqt', label: 'Equilibrium temp.', unit: 'K', width: '14%' },
]

// The same sort choices as a dropdown, for the card list (value = "column:direction").
const SORT_OPTIONS = [
  ['', 'Archive order'],
  ['pl_name:asc', 'Planet name, A to Z'],
  ['pl_name:desc', 'Planet name, Z to A'],
  ['pl_rade:asc', 'Radius, smallest first'],
  ['pl_rade:desc', 'Radius, largest first'],
  ['pl_bmasse:asc', 'Mass, smallest first'],
  ['pl_bmasse:desc', 'Mass, largest first'],
  ['pl_orbper:asc', 'Orbital period, shortest first'],
  ['pl_orbper:desc', 'Orbital period, longest first'],
  ['pl_eqt:asc', 'Equilibrium temp., coolest first'],
  ['pl_eqt:desc', 'Equilibrium temp., hottest first'],
]

// Sort ONLY the rows on screen (the archive already chose which rows to send).
// Missing values always go last, whatever the direction.
function sortRows(rows, sort) {
  if (!sort) return rows
  const { key, direction } = sort
  const factor = direction === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const x = a[key]
    const y = b[key]
    if (x == null && y == null) return 0
    if (x == null) return 1
    if (y == null) return -1
    return (typeof x === 'string' ? x.localeCompare(y) : x - y) * factor
  })
}

const UNCERTAINTY = 'mt-1 block font-mono text-[10.5px] text-fg-faint'
// Long planet names without spaces may break anywhere rather than widen the layout.
const NAME = 'text-left font-medium text-fg underline decoration-hairline-strong underline-offset-4 [overflow-wrap:anywhere] hover:decoration-fg'

export function PlanetTable({ planets, loading, selected, maxSelected, onToggle, onOpen }) {
  const [sort, setSort] = useState(null) // null = the order the archive returned
  const wide = useMediaQuery('(min-width: 900px)')
  const rows = sortRows(planets, sort)

  // Table headers: first click ascending, second descending, third back to the archive's order.
  function changeSort(key) {
    setSort((current) => {
      if (!current || current.key !== key) return { key, direction: 'asc' }
      if (current.direction === 'asc') return { key, direction: 'desc' }
      return null
    })
  }

  const shared = { rows, loading, selected, maxSelected, onToggle, onOpen }
  return wide ? (
    <ResultsTable {...shared} sort={sort} onSort={changeSort} />
  ) : (
    <ResultsCards {...shared} sort={sort} onSort={setSort} />
  )
}

// The compare checkbox, inside a 40 px tap area.
function SelectBox({ planet, selected, maxSelected, onToggle }) {
  const isSelected = selected.includes(planet.pl_name)
  const full = !isSelected && selected.length >= maxSelected
  return (
    <label className="-m-2.5 grid size-10 shrink-0 cursor-pointer place-items-center" title={full ? `At most ${maxSelected} planets can be compared` : 'Select for comparison'}>
      <input
        type="checkbox"
        checked={isSelected}
        disabled={full}
        onChange={() => onToggle(planet.pl_name)}
        aria-label={`Select ${planet.pl_name} for comparison`}
        className="size-4 cursor-pointer accent-white disabled:cursor-not-allowed disabled:opacity-30"
      />
    </label>
  )
}

// Radius and mass, each with its uncertainty (and the mass tag) underneath.
function Radius({ planet }) {
  const error = formatUncertainty(planet.pl_radeerr1, planet.pl_radeerr2)
  return (
    <>
      <Value value={planet.pl_rade} compact />
      {error && <span className={UNCERTAINTY}>{error}</span>}
    </>
  )
}

function Mass({ planet }) {
  const error = formatUncertainty(planet.pl_bmasseerr1, planet.pl_bmasseerr2)
  return (
    <>
      <Value value={planet.pl_bmasse} compact />
      {planet.pl_bmasse != null && <MassTag basis={planet.mass_basis} />}
      {error && <span className={UNCERTAINTY}>{error}</span>}
    </>
  )
}

// ---------- wide screens: table ----------
function ResultsTable({ rows, loading, selected, maxSelected, onToggle, onOpen, sort, onSort }) {
  return (
    <div className="panel">
      <table className="w-full table-fixed border-collapse text-left text-sm">
        <colgroup>
          <col className="w-14" />
          {COLUMNS.map((column) => (
            <col key={column.key} style={{ width: column.width }} />
          ))}
        </colgroup>
        <thead>
          {/* The header stays visible under the top bar while scrolling a long list. */}
          <tr className="border-b border-hairline-strong">
            <th scope="col" className="sticky top-nav z-10 rounded-tl-soft bg-ink-900 px-4 py-3">
              <span className="sr-only">Select for comparison</span>
            </th>
            {COLUMNS.map((column, index) => {
              const active = sort?.key === column.key
              const Icon = !active ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
                  className={cn('sticky top-nav z-10 bg-ink-900 px-3 py-3 align-bottom font-normal', index === COLUMNS.length - 1 && 'rounded-tr-soft')}
                >
                  <button
                    type="button"
                    onClick={() => onSort(column.key)}
                    title="Sort the rows shown here"
                    className={cn('inline-flex min-h-10 items-end gap-1.5 text-left transition-colors hover:text-fg', active ? 'text-fg' : 'text-fg-muted')}
                  >
                    <span>
                      <span className="block caps text-[10.5px]">{column.label}</span>
                      <span className="mt-1 block font-mono text-[10.5px] text-fg-faint">{column.unit}</span>
                    </span>
                    <Icon aria-hidden="true" className={cn('mb-0.5 size-3 shrink-0', !active && 'opacity-40')} />
                  </button>
                </th>
              )
            })}
          </tr>
        </thead>

        <tbody className="divide-y divide-hairline">
          {loading
            ? Array.from({ length: 8 }, (_, index) => (
                <tr key={index} aria-hidden="true">
                  {Array.from({ length: COLUMNS.length + 1 }, (_, cell) => (
                    <td key={cell} className="px-3 py-4">
                      <span className="block h-3 animate-pulse bg-white/[0.08]" style={{ width: cell === 0 ? 16 : `${50 + ((index * 7 + cell * 13) % 40)}%` }} />
                    </td>
                  ))}
                </tr>
              ))
            : rows.map((planet) => (
                <tr key={planet.pl_name} className={cn('transition-colors', selected.includes(planet.pl_name) ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]')}>
                  <td className="px-4 py-3 align-top">
                    <SelectBox planet={planet} selected={selected} maxSelected={maxSelected} onToggle={onToggle} />
                  </td>
                  <td className="px-3 py-3 align-top">
                    <button type="button" onClick={() => onOpen(planet.pl_name)} className={NAME}>
                      {planet.pl_name}
                    </button>
                    <span className="mt-1 block text-xs text-fg-faint [overflow-wrap:anywhere]">
                      <TextValue value={planet.hostname} compact />
                    </span>
                  </td>
                  <td className="px-3 py-3 align-top">
                    <Radius planet={planet} />
                  </td>
                  <td className="px-3 py-3 align-top">
                    <Mass planet={planet} />
                  </td>
                  <td className="px-3 py-3 align-top">
                    <Value value={planet.pl_orbper} decimals={4} compact />
                  </td>
                  <td className="px-3 py-3 align-top">
                    <Value value={planet.pl_eqt} decimals={1} compact />
                  </td>
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  )
}

// ---------- narrow screens: one card per planet ----------
function ResultsCards({ rows, loading, selected, maxSelected, onToggle, onOpen, sort, onSort }) {
  const value = sort ? `${sort.key}:${sort.direction}` : ''
  function choose(event) {
    const [key, direction] = event.target.value.split(':')
    onSort(key ? { key, direction } : null)
  }

  return (
    <div className="panel">
      <div className="flex items-center gap-3 border-b border-hairline-strong px-4 py-3">
        <label htmlFor="planet-sort" className="caps shrink-0 text-[10.5px] text-fg-muted">
          Sort
        </label>
        <select id="planet-sort" value={value} onChange={choose} disabled={loading} className="field h-10 min-w-0 flex-1 px-3 text-sm">
          {SORT_OPTIONS.map(([optionValue, label]) => (
            <option key={optionValue} value={optionValue}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <ul className="divide-y divide-hairline">
        {loading
          ? Array.from({ length: 5 }, (_, index) => (
              <li key={index} aria-hidden="true" className="space-y-3 p-4">
                <span className="block h-3 w-1/2 animate-pulse bg-white/[0.08]" />
                <span className="block h-3 w-3/4 animate-pulse bg-white/[0.08]" />
              </li>
            ))
          : rows.map((planet) => (
              <li key={planet.pl_name} className={cn('flex gap-3 p-4', selected.includes(planet.pl_name) && 'bg-white/[0.06]')}>
                <SelectBox planet={planet} selected={selected} maxSelected={maxSelected} onToggle={onToggle} />
                <div className="min-w-0 flex-1">
                  <button type="button" onClick={() => onOpen(planet.pl_name)} className={cn(NAME, 'min-h-10 py-2 leading-snug')}>
                    {planet.pl_name}
                  </button>
                  <span className="block text-xs text-fg-faint [overflow-wrap:anywhere]">
                    <TextValue value={planet.hostname} compact />
                  </span>
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                    <Fact label="Radius" unit="Earth radii">
                      <Radius planet={planet} />
                    </Fact>
                    <Fact label="Mass" unit="Earth masses">
                      <Mass planet={planet} />
                    </Fact>
                    <Fact label="Orbital period" unit="days">
                      <Value value={planet.pl_orbper} decimals={4} compact />
                    </Fact>
                    <Fact label="Equilibrium temp." unit="K">
                      <Value value={planet.pl_eqt} decimals={1} compact />
                    </Fact>
                  </dl>
                </div>
              </li>
            ))}
      </ul>
    </div>
  )
}

function Fact({ label, unit, children }) {
  return (
    <div className="min-w-0">
      <dt className="font-mono text-[10px] tracking-[0.06em] text-fg-faint uppercase">
        {label} <span className="normal-case">· {unit}</span>
      </dt>
      <dd className="mt-1">{children}</dd>
    </div>
  )
}
