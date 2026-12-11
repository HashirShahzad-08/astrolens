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

/** The text of one report part, by the fact-checker's section name ("summary", "finding 2", "comparison note 1"). */
export function reportSectionText(report, section) {
  if (section === 'summary') return report?.summary ?? ''
  const [, kind, number] = section.match(/^(finding|comparison note) (\d+)$/) ?? []
  if (kind === 'finding') return report?.findings?.[number - 1]?.statement ?? ''
  if (kind === 'comparison note') return report?.comparison_notes?.[number - 1] ?? ''
  return ''
}

/**
 * The sentence around a number, cut to about `max` characters, as { before, number, after }.
 * Sentences end at ". " "! " "? " (a decimal point such as "1.02" is not an end).
 */
export function snippetAround(text, start, end, max = 120) {
  const sentenceStart = Math.max(0, ...[...text.slice(0, start).matchAll(/[.!?;]\s+/g)].map((m) => m.index + m[0].length))
  const next = text.slice(end).search(/[.!?;](\s|$)/)
  const sentenceEnd = next < 0 ? text.length : end + next + 1
  let before = text.slice(sentenceStart, start)
  let after = text.slice(end, sentenceEnd)
  const room = Math.max(20, Math.floor((max - (end - start)) / 2))
  if (before.length > room) before = `…${before.slice(-room).replace(/^\S*\s/, '')}`
  if (after.length > room) after = `${after.slice(0, room).replace(/\s\S*$/, '')}…`
  return { before, number: text.slice(start, end), after }
}

/** A short reason for an UNVERIFIED number, from the checker's note (the full note is shown too). */
export function unverifiedReason(note = '') {
  if (/^Earth reference value/i.test(note)) return 'Earth reference value, not from the retrieved data'
  if (/^No retrieved count/i.test(note)) return 'no retrieved count (planets returned, search limit, total matches) equals it'
  if (/matches .* instead/i.test(note)) return "matches another planet's value or another quantity"
  if (/unit the retrieved data does not use/i.test(note)) return 'written in a unit the retrieved data does not use'
  if (/no object or quantity is named/i.test(note)) return 'no planet or quantity named nearby, so it cannot be tied to a value'
  return 'not found for that planet and quantity'
}

/** The HTML id of a checked number's mark, so the unverified list can jump to it. */
export function numberMarkId(idPrefix, section, number) {
  return `fc-${String(idPrefix ?? 'r').replace(/[^\w-]/g, '')}-${section.replace(/\s+/g, '-')}-${number.start ?? number.text}`
}
