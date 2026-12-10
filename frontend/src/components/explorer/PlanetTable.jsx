import { useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { formatUncertainty } from '../../lib/format.js'
import { MassTag, TextValue, Value } from './Values.jsx'

// The columns of the results table. "key" is the archive column used for sorting.
const COLUMNS = [
  { key: 'pl_name', label: 'Planet', text: true },
  { key: 'hostname', label: 'Host star', text: true },
  { key: 'pl_rade', label: 'Radius', unit: 'Earth radii' },
  { key: 'pl_bmasse', label: 'Mass', unit: 'Earth masses' },
  { key: 'pl_orbper', label: 'Orbital period', unit: 'days' },
  { key: 'pl_eqt', label: 'Equilibrium temp.', unit: 'K' },
  { key: 'st_teff', label: 'Star temp.', unit: 'K' },
  { key: 'sy_dist', label: 'Distance', unit: 'pc' },
  { key: 'disc_year', label: 'Discovered', unit: 'year, method' },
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

export function PlanetTable({ planets, loading, selected, maxSelected, onToggle, onOpen }) {
  const [sort, setSort] = useState(null) // null = the order the archive returned
  const rows = sortRows(planets, sort)

  function changeSort(key) {
    setSort((current) => {
      if (!current || current.key !== key) return { key, direction: 'asc' }
      if (current.direction === 'asc') return { key, direction: 'desc' }
      return null // third click: back to the archive's order
    })
  }

  return (
    // On phones the table scrolls sideways inside this box (the page itself does not).
    <div className="overflow-x-auto border border-hairline bg-black/70">
      <table className="w-full min-w-[1080px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-hairline-strong">
            <th scope="col" className="w-10 px-3 py-3">
              <span className="sr-only">Select for comparison</span>
            </th>
            {COLUMNS.map((column) => {
              const active = sort?.key === column.key
              const Icon = !active ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
                  className="px-3 py-3 align-bottom font-normal"
                >
                  <button
                    type="button"
                    onClick={() => changeSort(column.key)}
                    title="Sort the rows shown here"
                    className={cn(
                      'inline-flex items-start gap-1.5 text-left transition-colors hover:text-fg',
                      active ? 'text-fg' : 'text-fg-muted',
                    )}
                  >
                    <span>
                      <span className="block caps text-[10.5px]">{column.label}</span>
                      {column.unit && <span className="mt-1 block font-mono text-[10.5px] text-fg-faint">{column.unit}</span>}
                    </span>
                    <Icon aria-hidden="true" className={cn('size-3 shrink-0', !active && 'opacity-40')} />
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
            : rows.map((planet) => {
                const isSelected = selected.includes(planet.pl_name)
                const full = !isSelected && selected.length >= maxSelected
                const radiusError = formatUncertainty(planet.pl_radeerr1, planet.pl_radeerr2)
                const massError = formatUncertainty(planet.pl_bmasseerr1, planet.pl_bmasseerr2)
                return (
                  <tr key={planet.pl_name} className={cn('transition-colors', isSelected ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]')}>
                    <td className="px-3 py-3 align-top">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={full}
                        onChange={() => onToggle(planet.pl_name)}
                        aria-label={`Select ${planet.pl_name} for comparison`}
                        title={full ? `At most ${maxSelected} planets can be compared` : 'Select for comparison'}
                        className="mt-1 size-4 cursor-pointer accent-white disabled:cursor-not-allowed disabled:opacity-30"
                      />
                    </td>
                    <td className="px-3 py-3 align-top">
                      <button
                        type="button"
                        onClick={() => onOpen(planet.pl_name)}
                        className="text-left font-medium text-fg underline decoration-hairline-strong underline-offset-4 hover:decoration-fg"
                      >
                        {planet.pl_name}
                      </button>
                    </td>
                    <td className="px-3 py-3 align-top text-fg-muted">
                      <TextValue value={planet.hostname} />
                    </td>
                    <td className="px-3 py-3 align-top">
                      <Value value={planet.pl_rade} />
                      {radiusError && <span className="mt-1 block font-mono text-[10.5px] text-fg-faint">{radiusError}</span>}
                    </td>
                    <td className="px-3 py-3 align-top">
                      <Value value={planet.pl_bmasse} />
                      {planet.pl_bmasse != null && <MassTag basis={planet.mass_basis} />}
                      {massError && <span className="mt-1 block font-mono text-[10.5px] text-fg-faint">{massError}</span>}
                    </td>
                    <td className="px-3 py-3 align-top">
                      <Value value={planet.pl_orbper} decimals={4} />
                    </td>
                    <td className="px-3 py-3 align-top">
                      <Value value={planet.pl_eqt} decimals={1} />
                    </td>
                    <td className="px-3 py-3 align-top">
                      <Value value={planet.st_teff} decimals={0} />
                    </td>
                    <td className="px-3 py-3 align-top">
                      <Value value={planet.sy_dist} decimals={2} />
                    </td>
                    <td className="px-3 py-3 align-top text-fg-muted">
                      {planet.disc_year != null ? <span className="font-mono">{planet.disc_year}</span> : <TextValue value={null} />}
                      <span className="mt-1 block text-xs text-fg-faint">{planet.discoverymethod ?? 'method unavailable'}</span>
                    </td>
                  </tr>
                )
              })}
        </tbody>
      </table>
    </div>
  )
}
