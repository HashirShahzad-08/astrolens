import { CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'
import { formatNumber } from '../../lib/format.js'

const GRID = 'rgba(255,255,255,0.08)'
const AXIS = '#7d7d7d'

// Log-axis ticks 1, 2, 5, 10, 20, 50... that fall inside [min, max].
function logTicks(min, max) {
  const ticks = []
  for (let power = Math.floor(Math.log10(min)); power <= Math.ceil(Math.log10(max)); power++) {
    for (const step of [1, 2, 5]) {
      const tick = step * 10 ** power
      if (tick >= min && tick <= max) ticks.push(Number(tick.toPrecision(3)))
    }
  }
  return ticks
}

function PlanetTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const planet = payload[0].payload
  return (
    <div className="rounded-soft border border-transparent bg-ink-800 px-3 py-2 text-xs">
      <p className="font-medium text-fg">{planet.pl_name}</p>
      <p className="mt-1 font-mono text-fg-muted">radius {formatNumber(planet.pl_rade)} Earth radii</p>
      <p className="font-mono text-fg-muted">period {formatNumber(planet.pl_orbper, 4)} days</p>
    </div>
  )
}

// Scatter of radius (Earth radii) against orbital period (days, log scale). Only planets that have
// BOTH values are drawn; the others are counted and the count is shown, never guessed.
// showSelected=false hides the "selected" legend entry (pages where planets cannot be selected).
export function RadiusPeriodChart({ planets, selected = [], showSelected = true }) {
  const plotted = planets.filter((p) => p.pl_rade != null && p.pl_orbper != null && p.pl_orbper > 0)
  const skipped = planets.length - plotted.length
  const normal = plotted.filter((p) => !selected.includes(p.pl_name))
  const chosen = plotted.filter((p) => selected.includes(p.pl_name))

  if (!plotted.length) {
    return (
      <p className="py-10 text-sm text-fg-faint">
        No planet here has both a radius and an orbital period, so there is nothing to plot.
      </p>
    )
  }

  const periods = plotted.map((p) => p.pl_orbper)
  const minPeriod = Math.min(...periods) / 1.4
  const maxPeriod = Math.max(...periods) * 1.4

  return (
    <div>
      <p className="mb-1 font-mono text-[10.5px] text-fg-faint">Radius (Earth radii)</p>
      <div className="h-72 sm:h-80">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
            <CartesianGrid stroke={GRID} />
            <XAxis
              type="number"
              dataKey="pl_orbper"
              name="Orbital period"
              scale="log"
              domain={[minPeriod, maxPeriod]}
              ticks={logTicks(minPeriod, maxPeriod)}
              tickFormatter={(value) => formatNumber(value, 2)}
              allowDataOverflow
              stroke={AXIS}
              tick={{ fill: AXIS, fontSize: 11, fontFamily: 'Geist Mono, monospace' }}
            />
            <YAxis
              type="number"
              dataKey="pl_rade"
              name="Radius"
              domain={[0, 'auto']}
              stroke={AXIS}
              tick={{ fill: AXIS, fontSize: 11, fontFamily: 'Geist Mono, monospace' }}
              width={44}
            />
            <ReferenceLine
              y={1}
              ifOverflow="extendDomain"
              stroke="rgba(255,255,255,0.55)"
              strokeDasharray="4 4"
              label={{ value: 'Earth = 1.0 R_Earth', position: 'insideTopRight', fill: '#bdbdbd', fontSize: 11 }}
            />
            <Tooltip content={<PlanetTooltip />} cursor={{ stroke: 'rgba(255,255,255,0.25)' }} isAnimationActive={false} />
            <Scatter name="Planets" data={normal} fill="#8a8a8a" fillOpacity={0.75} isAnimationActive={false} />
            <Scatter
              name="Selected"
              data={chosen}
              fill="#ffffff"
              stroke="#000000"
              strokeWidth={1.5}
              shape="diamond"
              legendType="diamond"
              isAnimationActive={false}
            />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-right font-mono text-[10.5px] text-fg-faint">Orbital period (days, log scale)</p>
      <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-fg-faint">
        <span className="inline-flex items-center gap-2">
          <span className="size-2 rounded-full bg-[#8a8a8a]" /> planet ({normal.length})
        </span>
        {showSelected && (
          <span className="inline-flex items-center gap-2">
            <span className="size-2 rotate-45 bg-white" /> selected ({chosen.length})
          </span>
        )}
        <span>
          {skipped > 0
            ? `${skipped} of ${planets.length} planet${planets.length === 1 ? '' : 's'} not plotted (radius or period unavailable).`
            : `All ${planets.length} planets plotted.`}
        </span>
      </p>
    </div>
  )
}
