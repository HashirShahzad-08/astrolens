// Space Explorer filters: options, presets and the input check (used by ExplorerFilters and the page).

export const SORT_OPTIONS = [
  { value: 'name', label: 'Name (A to Z)' },
  { value: 'closest_to_earth_radius', label: "Closest to Earth's radius" },
  { value: 'shortest_period', label: 'Shortest orbital period' },
  { value: 'largest_radius', label: 'Largest radius' },
]
export const LIMIT_OPTIONS = [10, 25, 50]

export const EMPTY_FILTERS = {
  min_radius: '',
  max_radius: '',
  min_period: '',
  max_period: '',
  min_eq_temp: '',
  max_eq_temp: '',
  host_star: '',
  sort_by: 'name',
  limit: 25,
}

// Ready-made searches. They only fill in the filters; the results come from the archive.
export const PRESETS = [
  {
    label: 'Earth-sized',
    filters: { ...EMPTY_FILTERS, min_radius: '0.8', max_radius: '1.25', sort_by: 'closest_to_earth_radius' },
  },
  { label: 'Shortest orbits', filters: { ...EMPTY_FILTERS, sort_by: 'shortest_period' } },
  { label: 'TRAPPIST-1 system', filters: { ...EMPTY_FILTERS, host_star: 'TRAPPIST-1', limit: 10 } },
]

export const RANGES = [
  { label: 'Radius', unit: 'Earth radii', min: 'min_radius', max: 'max_radius' },
  { label: 'Orbital period', unit: 'days', min: 'min_period', max: 'max_period' },
  { label: 'Equilibrium temperature', unit: 'K', min: 'min_eq_temp', max: 'max_eq_temp' },
]

/** Check the filters before asking the archive. Returns { field: message } (empty = all fine). */
export function validateFilters(filters) {
  const problems = {}
  for (const range of RANGES) {
    const min = filters[range.min] === '' ? null : Number(filters[range.min])
    const max = filters[range.max] === '' ? null : Number(filters[range.max])
    if (min !== null && (Number.isNaN(min) || min < 0)) problems[range.min] = `${range.label}: the minimum must be a number of 0 or more.`
    if (max !== null && (Number.isNaN(max) || max < 0)) problems[range.max] = `${range.label}: the maximum must be a number of 0 or more.`
    if (min !== null && max !== null && !problems[range.min] && !problems[range.max] && min > max) {
      problems[range.min] = `${range.label}: the minimum (${min}) is larger than the maximum (${max}).`
    }
  }
  if (filters.host_star.length > 100) problems.host_star = 'Host star: at most 100 characters.'
  return problems
}
