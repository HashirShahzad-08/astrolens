// Helpers for the AI Scientist report. They only READ what the backend sent (report, fact_check,
// retrieved_data); they never create or change values.

/** The fact-check results for one part of the report: "summary", "finding 1", "comparison note 2"... */
export function checkedNumbersFor(factCheck, section) {
  if (!factCheck?.ok) return []
  return factCheck.sections?.find((s) => s.section === section)?.numbers ?? []
}

/**
 * Cut a text into plain pieces and checked-number pieces, WITHOUT changing the text.
 * The backend gives each number's position (start/end); if a position does not point at the
 * same characters (e.g. an older backend), the number's text is searched for instead.
 *   -> [{ text: "FAKE-PLANET-1 b has " }, { text: "1.02", number: {...} }, { text: " Earth radii." }]
 */
export function splitByNumbers(text, numbers) {
  const placed = []
  let searchFrom = 0
  for (const number of [...numbers].sort((a, b) => (a.start ?? 0) - (b.start ?? 0))) {
    let start = number.start
    if (start == null || text.slice(start, number.end) !== number.text) {
      start = text.indexOf(number.text, searchFrom)
    }
    if (start < 0) continue // not found: leave the text unmarked rather than guess
    const end = start + number.text.length
    if (placed.length && start < placed[placed.length - 1].end) continue // never overlap
    placed.push({ start, end, number })
    searchFrom = end
  }

  const pieces = []
  let cursor = 0
  for (const { start, end, number } of placed) {
    if (start > cursor) pieces.push({ text: text.slice(cursor, start) })
    pieces.push({ text: text.slice(start, end), number })
    cursor = end
  }
  if (cursor < text.length) pieces.push({ text: text.slice(cursor) })
  return pieces
}

// Plain names for the archive fields the fact-checker reports.
const FIELD_NAMES = {
  pl_rade: 'planet radius',
  st_rad: 'star radius',
  pl_bmasse: 'planet mass',
  pl_orbper: 'orbital period',
  pl_eqt: 'equilibrium temperature',
  st_teff: 'star temperature',
  pl_insol: 'insolation',
  sy_dist: 'distance',
  disc_year: 'discovery year',
  pl_radeerr1: 'radius uncertainty (+)',
  pl_radeerr2: 'radius uncertainty (-)',
  pl_bmasseerr1: 'mass uncertainty (+)',
  pl_bmasseerr2: 'mass uncertainty (-)',
  radius_ratio_vs_smallest: 'radius ratio vs. smallest (computed by the tool)',
  period_ratio_vs_shortest: 'period ratio vs. shortest (computed by the tool)',
  distance_from_1_earth_radius: 'distance from 1 Earth radius (computed by the tool)',
  rank_by_earth_radius_closeness: 'rank by closeness to Earth radius (computed by the tool)',
  total_matches: 'number of matching planets',
  count: 'number of planets returned',
}

/** "planet radius (pl_rade)" */
export function fieldName(field) {
  return FIELD_NAMES[field] ? `${FIELD_NAMES[field]} (${field})` : field
}

/**
 * All planets in retrieved_data, across every tool call, once each (by planet name).
 * Each row keeps the archive's values and lists the call ids it appeared in, plus the first call's source.
 */
export function planetsFromRetrieved(retrievedData) {
  const byName = new Map()
  for (const [callId, record] of Object.entries(retrievedData ?? {})) {
    const result = record?.result ?? {}
    const rows = [...(Array.isArray(result.planets) ? result.planets : []), ...(result.planet ? [result.planet] : [])]
    for (const row of rows) {
      if (!row?.pl_name) continue
      const known = byName.get(row.pl_name)
      if (known) {
        if (!known.callIds.includes(callId)) known.callIds.push(callId)
      } else {
        byName.set(row.pl_name, { ...row, callIds: [callId], source: record.source ?? null })
      }
    }
  }
  return [...byName.values()]
}
