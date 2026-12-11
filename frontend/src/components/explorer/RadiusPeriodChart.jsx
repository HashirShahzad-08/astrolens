import { CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'
import { formatNumber, massTag } from '../../lib/format.js'
import { RetrievedChip } from '../ui/Chips.jsx'

// High contrast on the black background (print turns it into dark ink: see index.css).
const GRID = 'rgba(255,255,255,0.17)'
const AXIS_LINE = 'rgba(255,255,255,0.7)'
const TICK = { fill: '#c8c8c8', fontSize: 12, fontFamily: 'Geist Mono, monospace' } // about 11:1 on the panel
const POINT_R = 5.5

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

// How the archive got the mass decides the point's SHAPE (not its colour):
//   filled circle = mass measured (or a measured minimum)
//   hollow ring   = mass estimated from the radius, not measured
//   small square  = no mass in the archive
function massKind(planet) {
  if (planet.pl_bmasse == null) return 'none'
  return massTag(planet.mass_basis) === 'Estimated' ? 'estimated' : 'measured'
}

function PointMark({ kind, cx, cy, r }) {
  if (kind === 'estimated') {
    return <circle className="rp-hollow" cx={cx} cy={cy} r={r} fill="#000" stroke="#fff" strokeWidth={2} />
  }
  if (kind === 'none') {
    const side = r * 1.6
    return <rect className="rp-solid" x={cx - side / 2} y={cy - side / 2} width={side} height={side} fill="#fff" stroke="#000" strokeWidth={1.25} />
  }
  return <circle className="rp-solid" cx={cx} cy={cy} r={r} fill="#fff" stroke="#000" strokeWidth={1.25} />
}

// One planet. Selected (for comparison) or hovered planets are bigger, with a ring around them.
function PlanetPoint({ cx, cy, payload, highlight }) {
  if (cx == null || cy == null || !payload) return null
  const r = highlight ? POINT_R + 1.5 : POINT_R
  return (
    <g>
      {highlight && <circle className="rp-ring" cx={cx} cy={cy} r={r + 4.5} fill="none" stroke="#fff" strokeWidth={1.5} />}
      <PointMark kind={massKind(payload)} cx={cx} cy={cy} r={r} />
    </g>
  )
}

// The "Earth = 1.0 R_Earth" label, drawn in the chart's right margin so it never sits on a point.
function EarthLabel({ viewBox }) {
  if (!viewBox) return null
  const x = viewBox.x + viewBox.width + 8
  return (
    <text className="rp-earth-label" x={x} y={viewBox.y} fill="#ffffff" fontSize={12} fontFamily="Geist Mono, monospace">
      <tspan x={x} dy={-3}>
        Earth =
      </tspan>
      <tspan x={x} dy={15}>
        1.0 R_Earth
      </tspan>
    </text>
  )
}

function PlanetTooltip({ active, payload, sourceName }) {
  if (!active || !payload?.length) return null
  const planet = payload[0].payload
  const source = planet.source?.name ?? sourceName
  return (
    <div className="max-w-80 rounded-soft border border-white/25 bg-ink-950 px-3 py-2.5 text-xs text-fg shadow-[0_6px_24px_rgb(0_0_0/0.6)]">
      <p className="font-medium [overflow-wrap:anywhere]">{planet.pl_name}</p>
      <p className="mt-1 font-mono">radius {formatNumber(planet.pl_rade)} Earth radii</p>
      <p className="font-mono">period {formatNumber(planet.pl_orbper, 4)} days</p>
      {source && <RetrievedChip source={source} className="mt-2" />}
    </div>
  )
}

// Small legend swatch with the same shape as on the chart.
function Swatch({ kind, ring = false }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" className="shrink-0">
      {ring && <circle className="rp-ring" cx="9" cy="9" r="8" fill="none" stroke="#fff" strokeWidth="1.5" />}
      <PointMark kind={kind} cx={9} cy={9} r={ring ? 4 : 5} />
    </svg>
  )
}

// Scatter of radius (Earth radii) against orbital period (days, log scale). Only planets that have
// BOTH values are drawn; the others are counted and the count is shown, never guessed.
// showSelected=false hides the "selected" legend entry (pages where planets cannot be selected).
// sourceName = where the planets come from (shown in the tooltip when a planet has no own source).
export function RadiusPeriodChart({ planets, selected = [], showSelected = true, sourceName }) {
  const plotted = planets.filter((p) => p.pl_rade != null && p.pl_orbper != null && p.pl_orbper > 0)
  const skipped = planets.length - plotted.length
  const normal = plotted.filter((p) => !selected.includes(p.pl_name))
  const chosen = plotted.filter((p) => selected.includes(p.pl_name))
  const kinds = new Set(plotted.map(massKind))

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
      <p className="mb-1 font-mono text-xs text-fg-muted">Radius (Earth radii)</p>
      <div className="h-72 sm:h-80">
        <ResponsiveContainer width="100%" height="100%">
          {/* right margin: room for the Earth label outside the plot */}
          <ScatterChart margin={{ top: 10, right: 88, bottom: 4, left: 0 }}>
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
              stroke={AXIS_LINE}
              tick={TICK}
            />
            <YAxis type="number" dataKey="pl_rade" name="Radius" domain={[0, 'auto']} stroke={AXIS_LINE} tick={TICK} width={44} />
            <ReferenceLine y={1} ifOverflow="extendDomain" stroke="#ffffff" strokeOpacity={0.9} strokeWidth={1.5} strokeDasharray="6 4" label={<EarthLabel />} />
            <Tooltip content={<PlanetTooltip sourceName={sourceName} />} cursor={{ stroke: 'rgba(255,255,255,0.35)' }} isAnimationActive={false} />
            <Scatter
              name="Planets"
              data={normal}
              shape={(props) => <PlanetPoint {...props} />}
              activeShape={(props) => <PlanetPoint {...props} highlight />}
              isAnimationActive={false}
            />
            <Scatter
              name="Selected"
              data={chosen}
              shape={(props) => <PlanetPoint {...props} highlight />}
              activeShape={(props) => <PlanetPoint {...props} highlight />}
              isAnimationActive={false}
            />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-right font-mono text-xs text-fg-muted">Orbital period (days, log scale)</p>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-fg-muted">
        {kinds.has('measured') && (
          <span className="inline-flex items-center gap-2">
            <Swatch kind="measured" /> mass measured
          </span>
        )}
        {kinds.has('estimated') && (
          <span className="inline-flex items-center gap-2">
            <Swatch kind="estimated" /> mass estimated
          </span>
        )}
        {kinds.has('none') && (
          <span className="inline-flex items-center gap-2">
            <Swatch kind="none" /> mass unavailable
          </span>
        )}
        {showSelected && (
          <span className="inline-flex items-center gap-2">
            <Swatch kind="measured" ring /> selected ({chosen.length})
          </span>
        )}
        <span className="inline-flex items-center gap-2">
          <svg aria-hidden="true" width="22" height="18" viewBox="0 0 22 18" className="shrink-0">
            <line className="rp-earth-line" x1="0" y1="9" x2="22" y2="9" stroke="#fff" strokeWidth="1.5" strokeDasharray="6 4" />
          </svg>
          Earth&apos;s radius
        </span>
      </div>
      <p className="mt-2 text-xs text-fg-faint">
        {skipped > 0
          ? `${skipped} of ${planets.length} planet${planets.length === 1 ? '' : 's'} not plotted (radius or period unavailable).`
          : `All ${planets.length} planets plotted.`}
      </p>
    </div>
  )
}
