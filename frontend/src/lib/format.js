// Small display helpers. They only FORMAT values that came from the backend; they never create values.

/**
 * A number for display: at most 3 decimals (4914.89848585 -> "4,914.898"; 0.92 -> "0.92").
 * The page shows the exact value from the archive in a hover title where it matters.
 * Returns null for missing values (the caller then shows "unavailable").
 */
export function formatNumber(value, maxDecimals = 3) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null
  return Number(value).toLocaleString('en-US', { maximumFractionDigits: maxDecimals })
}

/** "+0.013 / -0.012" from the archive's upper (+) and lower (negative) uncertainties, or null. */
export function formatUncertainty(upper, lower) {
  if (upper == null && lower == null) return null
  const plus = upper != null ? `+${formatNumber(Math.abs(upper), 4)}` : '+?'
  const minus = lower != null ? `-${formatNumber(Math.abs(lower), 4)}` : '-?'
  return `${plus} / ${minus}`
}

// A long link shown short: domain + the start of the path, e.g.
// "exoplanetarchive.ipac.caltech.edu/TAP/sync…". The link itself (and its hover title) keeps the full URL.
const MAX_PATH_CHARS = 24
export function shortUrl(url) {
  try {
    const { hostname, pathname, search, hash } = new URL(url)
    const rest = (pathname === '/' ? '' : pathname) + search + hash
    return hostname + (rest.length > MAX_PATH_CHARS ? `${rest.slice(0, MAX_PATH_CHARS)}…` : rest)
  } catch {
    return url.length > 60 ? `${url.slice(0, 60)}…` : url // not a normal URL: just cut it
  }
}

/** "2026-12-10T05:43:46+00:00" -> "2026-12-10 05:43 UTC" (the time the backend retrieved the data). */
export function formatRetrievedAt(iso) {
  if (!iso) return 'time unavailable'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`
}

/**
 * MEASURED / ESTIMATED tag from the backend's mass_basis wording (tools/exoplanets.py MASS_BASIS):
 *   "measured mass", "mass derived from a measured ..."   -> MEASURED
 *   "measured minimum mass (Mass*sin(i)) ..."              -> MEASURED MIN (true mass may be larger)
 *   "estimated from a mass-radius relation ..."            -> ESTIMATED
 *   anything else ("method not stated")                    -> null (no tag)
 */
export function massTag(massBasis) {
  const text = (massBasis || '').toLowerCase()
  if (text.includes('estimated')) return 'Estimated'
  if (text.includes('minimum')) return 'Measured min'
  if (text.includes('measured')) return 'Measured'
  return null
}
