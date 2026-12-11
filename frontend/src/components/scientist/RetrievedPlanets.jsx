import { Database } from 'lucide-react'
import { formatUncertainty } from '../../lib/format.js'
import { RadiusPeriodChart } from '../explorer/RadiusPeriodChart.jsx'
import { MassTag, TextValue, Value } from '../explorer/Values.jsx'

// Every planet the agent's tools retrieved (all tool calls, each planet once), as a table and a
// radius-vs-period chart. The values are the archive's own, straight from retrieved_data.
// Reuses the Space Explorer's value cells and chart.
export function RetrievedPlanets({ planets }) {
  return (
    <div className="space-y-6">
      <div className="overflow-x-auto border border-hairline">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-hairline-strong">
              {COLUMNS.map((column) => (
                <th key={column.label} scope="col" className="px-2 py-2.5 align-bottom font-normal">
                  <span className="caps block text-[10px] text-fg-muted">{column.label}</span>
                  {column.unit && <span className="block font-mono text-[10px] text-fg-faint">{column.unit}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {planets.map((planet) => (
              <tr key={planet.pl_name} className="align-top">
                <th scope="row" className="px-2 py-2.5 text-left font-medium whitespace-nowrap text-fg">
                  {planet.pl_name}
                  <span className="mt-0.5 block text-xs font-normal text-fg-muted">
                    <span className="sr-only">Host star: </span>
                    <TextValue compact value={planet.hostname} />
                  </span>
                </th>
                <td className="px-2 py-2.5">
                  <Value compact value={planet.pl_rade} />
                  <Uncertainty upper={planet.pl_radeerr1} lower={planet.pl_radeerr2} />
                </td>
                <td className="px-2 py-2.5">
                  <Value compact value={planet.pl_bmasse} />
                  {planet.pl_bmasse != null && <MassTag basis={planet.mass_basis} />}
                  <Uncertainty upper={planet.pl_bmasseerr1} lower={planet.pl_bmasseerr2} />
                </td>
                <td className="px-2 py-2.5">
                  <Value compact value={planet.pl_orbper} decimals={4} />
                </td>
                <td className="px-2 py-2.5">
                  <Value compact value={planet.pl_eqt} decimals={0} />
                </td>
                <td className="px-2 py-2.5">
                  <SourceChip planet={planet} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="-mt-3 text-xs leading-relaxed text-fg-faint">
        Values exactly as retrieved (shown rounded; hover a value for the archive's full number). MEASURED / ESTIMATED
        says how the archive got the mass. Small text: the measurement uncertainty.
      </p>

      {/* print-keep-together: on paper the heading and the chart stay on the same page */}
      <div className="print-keep-together">
        <h5 className="mb-2 caps text-[10.5px] text-fg-faint">Radius vs. orbital period</h5>
        <RadiusPeriodChart planets={planets} selected={[]} showSelected={false} />
      </div>
    </div>
  )
}

const COLUMNS = [
  { label: 'Planet', unit: 'host star' },
  { label: 'Radius', unit: 'Earth radii' },
  { label: 'Mass', unit: 'Earth masses' },
  { label: 'Orbital period', unit: 'days' },
  { label: 'Eq. temp.', unit: 'K' },
  { label: 'Source', unit: 'tool call' },
]

function Uncertainty({ upper, lower }) {
  const text = formatUncertainty(upper, lower)
  if (!text) return null
  return <span className="mt-0.5 block font-mono text-[10.5px] whitespace-nowrap text-fg-faint">{text}</span>
}

// Compact RETRIEVED chip for a table cell: database icon + the call ids, linking to the source.
// (Solid outline like the RETRIEVED chip; the source's full name is in the hover title and in "Sources".)
function SourceChip({ planet }) {
  const label = planet.callIds.join(', ')
  const title = `Retrieved in ${label}${planet.source?.name ? ` from ${planet.source.name}` : ''}`
  const className =
    'inline-flex items-center gap-1.5 border border-fg/60 bg-white/[0.06] px-2 py-1 font-mono text-[10.5px] whitespace-nowrap text-fg'
  const content = (
    <>
      <Database aria-hidden="true" className="size-3 shrink-0" />
      {label}
    </>
  )
  return planet.source?.url ? (
    <a href={planet.source.url} target="_blank" rel="noreferrer" title={title} className={`${className} hover:bg-white/15`}>
      {content}
    </a>
  ) : (
    <span title={title} className={className}>
      {content}
    </span>
  )
}
