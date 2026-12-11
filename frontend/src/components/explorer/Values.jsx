import { cn } from '../../lib/cn.js'
import { formatNumber, formatRetrievedAt, massTag, shortUrl } from '../../lib/format.js'
import { RetrievedChip, UnavailableChip } from '../ui/Chips.jsx'

// A value from the archive, or the UNAVAILABLE chip when the archive has none.
// The hover title shows the exact archive value (the cell may show it rounded).
// compact: a narrower UNAVAILABLE chip, for tight tables.
const SMALL_CHIP = 'px-2 py-1 text-[9px]'

export function Value({ value, decimals = 3, className, compact = false }) {
  const text = formatNumber(value, decimals)
  if (text === null) return compact ? <UnavailableChip compact /> : <UnavailableChip className={SMALL_CHIP} />
  return (
    <span title={String(value)} className={cn('font-mono tabular-nums', className)}>
      {text}
    </span>
  )
}

// Plain text that may be missing (host star, discovery method...).
export function TextValue({ value, compact = false }) {
  if (value === null || value === undefined || value === '')
    return compact ? <UnavailableChip compact /> : <UnavailableChip className={SMALL_CHIP} />
  return <span>{value}</span>
}

// MEASURED / MEASURED MIN / ESTIMATED: how the archive got the mass (from the backend's wording).
// Solid outline = measured; dashed = estimated (not a measurement).
export function MassTag({ basis }) {
  const tag = massTag(basis)
  if (!tag) return null
  const estimated = tag === 'Estimated'
  return (
    <span
      title={basis}
      className={cn(
        'pill ml-1.5 inline-block border px-1.5 py-0.5 align-middle font-mono text-[9px] leading-none tracking-[0.1em] whitespace-nowrap uppercase',
        estimated ? 'border-dashed border-fg/40 text-fg-faint' : 'border-transparent bg-white/[0.12] text-fg-muted',
      )}
    >
      {tag}
    </span>
  )
}

// RETRIEVED chip with the source name and link, plus when the backend fetched it.
export function SourceLine({ source, className }) {
  if (!source) return null
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-2', className)}>
      <RetrievedChip source={source.name} href={source.url} />
      {source.url && (
        <a
          href={source.url}
          target="_blank"
          rel="noreferrer"
          title={source.url}
          className="font-mono text-[11px] break-all text-fg-faint underline decoration-hairline-strong underline-offset-4 hover:text-fg"
        >
          {shortUrl(source.url)}
        </a>
      )}
      <span className="font-mono text-[11px] text-fg-faint">retrieved {formatRetrievedAt(source.retrieved_at)}</span>
    </div>
  )
}
