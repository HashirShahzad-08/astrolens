// All calls from the frontend to the AstroLens backend go through this file.
//
// The backend address comes from VITE_API_BASE_URL (see frontend/.env.example).
// NEVER put API keys in the frontend: everything here is visible to visitors.
// The backend holds the keys and talks to Gemini and NASA for us.

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '')

/**
 * GET a backend route and return its JSON.
 * Throws an ApiError (see below) with a readable message and a short code if it fails:
 *   'backend_offline' (no answer at all), 'backend_timeout', or the backend's own code
 *   such as 'nasa_archive_unavailable' (HTTP 502) or 'invalid_input' (HTTP 400).
 *   apiGet('/api/health')  ->  { status: 'ok' }
 */
export async function apiGet(path, { timeoutMs = 15000 } = {}) {
  // Abort the request if the backend takes too long to answer.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    let response
    try {
      response = await fetch(`${API_BASE_URL}${path}`, { signal: controller.signal })
    } catch (error) {
      if (error.name === 'AbortError') throw error
      throw new ApiError('backend_offline', 'The AstroLens backend is not connected.')
    }
    const data = await response.json().catch(() => null)
    if (!response.ok) {
      // The backend sends { error, message } (or FastAPI's { detail }) when something goes wrong.
      const message = data?.message || (typeof data?.detail === 'string' ? data.detail : null)
      throw new ApiError(data?.error || 'http_error', message || `Request failed (HTTP ${response.status})`, response.status, data)
    }
    return data
  } catch (error) {
    if (error.name === 'AbortError') throw new ApiError('backend_timeout', 'The backend did not answer in time.')
    throw error
  } finally {
    clearTimeout(timer)
  }
}

/** Returns true if the backend answers /api/health with { status: "ok" }, otherwise false. */
export async function checkHealth() {
  try {
    const data = await apiGet('/api/health', { timeoutMs: 4000 })
    return data?.status === 'ok'
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------
// AI Scientist: live run over Server-Sent Events (POST /api/agent/stream)
// ---------------------------------------------------------------------

/** An error with a short code (e.g. 'backend_offline', 'session_not_found') the page can react to. */
export class ApiError extends Error {
  constructor(code, message, status = 0, data = null) {
    super(message)
    this.code = code
    this.status = status
    this.data = data // the backend's JSON body, if any
  }
}

/** Turns one SSE block ("event: step\ndata: {...}") into [name, data]. */
function parseEvent(block) {
  let name = 'message'
  const dataLines = []
  for (const line of block.split('\n')) {
    if (line.startsWith('event:')) name = line.slice(6).trim()
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
  }
  if (!dataLines.length) return null
  try {
    return [name, JSON.parse(dataLines.join('\n'))]
  } catch {
    return null // a broken line is skipped, never guessed
  }
}

/**
 * Ask the AI Scientist and receive what happens LIVE.
 * onEvent(name, data) is called for: start, status, step_started, step, report, error, done.
 * userKey (optional) is sent only in the X-Gemini-Key header, to our own backend.
 * Throws ApiError if the backend cannot be reached or refuses the question.
 */
export async function streamAgent({ question, sessionId, userKey, onEvent, signal }) {
  const headers = { 'Content-Type': 'application/json' }
  if (userKey) headers['X-Gemini-Key'] = userKey

  let response
  try {
    response = await fetch(`${API_BASE_URL}/api/agent/stream`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ question, session_id: sessionId || null }),
      signal,
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new ApiError('backend_offline', 'The AstroLens backend is not connected.')
  }

  // Refused before the run started (empty question, unknown session, bad key...): a normal JSON error.
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new ApiError(data?.error || 'http_error', data?.message || `Request failed (HTTP ${response.status})`, response.status)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let finished = false
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
      let end
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        const event = parseEvent(buffer.slice(0, end))
        buffer = buffer.slice(end + 2)
        if (!event) continue
        if (event[0] === 'done') finished = true
        onEvent(event[0], event[1])
      }
    }
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new ApiError('connection_lost', 'The connection to the backend was lost during the run.')
  }
  if (!finished) throw new ApiError('connection_lost', 'The connection to the backend was lost during the run.')
}

/** Today's Gemini budget for the server's own key: { calls_left_today, daily_budget, ... } or null. */
export async function getGeminiStatus() {
  try {
    const data = await apiGet('/api/status', { timeoutMs: 4000 })
    return data?.gemini ?? null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------
// Space Explorer: NASA Exoplanet Archive (these routes never call Gemini)
// ---------------------------------------------------------------------

// The archive usually answers in 2-5 s; the backend itself waits up to 2 x 30 s.
const ARCHIVE_TIMEOUT_MS = 75000

/** GET /api/exoplanets/search with only the filters that are filled in. */
export function searchExoplanets(filters) {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(filters)) {
    if (value !== '' && value != null) params.set(name, String(value))
  }
  return apiGet(`/api/exoplanets/search?${params}`, { timeoutMs: ARCHIVE_TIMEOUT_MS })
}

/** GET /api/exoplanets/compare for 2 or more exact planet names. */
export function compareExoplanets(names) {
  return apiGet(`/api/exoplanets/compare?names=${encodeURIComponent(names.join(','))}`, { timeoutMs: ARCHIVE_TIMEOUT_MS })
}

/** GET /api/exoplanets/{name}: every retrieved field of one planet (404 if the name is unknown). */
export function getExoplanetDetails(name) {
  return apiGet(`/api/exoplanets/${encodeURIComponent(name)}`, { timeoutMs: ARCHIVE_TIMEOUT_MS })
}
