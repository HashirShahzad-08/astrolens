// All calls from the frontend to the AstroLens backend go through this file.
//
// The backend address comes from VITE_API_URL (see frontend/.env.example).
//   - Local development: not set, so http://localhost:8000 is used.
//   - Online (Vercel): set VITE_API_URL to the backend's public address (a public URL, not a secret).
// NEVER put API keys in the frontend: everything here is visible to visitors.
// The backend holds the keys and talks to Gemini and NASA for us.
// (VITE_API_BASE_URL, the older name of the same setting, still works.)

// import.meta.env.DEV is true only in `npm run dev`; in a production build the localhost address is
// removed completely, so an online site can never silently call "localhost".
const FALLBACK_URL = import.meta.env.DEV ? 'http://localhost:8000' : ''
const configured = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || FALLBACK_URL
export const API_BASE_URL = String(configured).trim().replace(/\/+$/, '') // no trailing slash: paths start with "/"

// Free hosts sleep when idle: the first request can take about a minute. Requests that fail to
// connect are retried every few seconds for up to this long before we say "offline".
// Local backends are not "sleeping", so there the window is 0 (VITE_BACKEND_WAKE_SECONDS overrides, for tests).
const IS_LOCAL = /^(https?:\/\/)?(localhost|127\.0\.0\.1)(:|\/|$)/.test(API_BASE_URL)
export const WAKE_WINDOW_MS = (Number(import.meta.env.VITE_BACKEND_WAKE_SECONDS) || (IS_LOCAL ? 0 : 90)) * 1000
export const WAKE_RETRY_MS = 4000
const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * GET a backend route and return its JSON.
 * Throws an ApiError (see below) with a readable message and a short code if it fails:
 *   'backend_offline' (no answer at all), 'backend_timeout', or the backend's own code
 *   such as 'nasa_archive_unavailable' (HTTP 502) or 'invalid_input' (HTTP 400).
 *   apiGet('/api/health')  ->  { status: 'ok' }
 */
export async function apiGet(path, { timeoutMs = 15000, wake = true } = {}) {
  // wake: while the backend is "waking up" (no connection at all), try again every few seconds
  // instead of failing at once. Only connection failures are retried, never real answers.
  const started = Date.now()
  for (;;) {
    try {
      return await apiGetOnce(path, timeoutMs)
    } catch (error) {
      if (!wake || error.code !== 'backend_offline' || Date.now() - started + WAKE_RETRY_MS >= WAKE_WINDOW_MS) throw error
      await sleepMs(WAKE_RETRY_MS)
    }
  }
}

async function apiGetOnce(path, timeoutMs) {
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
export async function checkHealth(timeoutMs = 4000) {
  try {
    const data = await apiGet('/api/health', { timeoutMs, wake: false })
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

/**
 * Fallback for when live streaming cannot start: the same question through POST /api/agent/run,
 * which answers once with the finished result (no live steps). Throws ApiError like streamAgent.
 */
export async function runAgent({ question, sessionId, userKey, signal }) {
  const headers = { 'Content-Type': 'application/json' }
  if (userKey) headers['X-Gemini-Key'] = userKey
  let response
  try {
    response = await fetch(`${API_BASE_URL}/api/agent/run`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ question, session_id: sessionId || null }),
      signal,
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new ApiError('backend_offline', 'The AstroLens backend is not connected.')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) {
    throw new ApiError(data?.error || 'http_error', data?.message || `Request failed (HTTP ${response.status})`, response.status, data)
  }
  return data
}

/** Today's Gemini budget for the server's own key: { calls_left_today, daily_budget, ... } or null. */
export async function getGeminiStatus() {
  try {
    const data = await apiGet('/api/status', { timeoutMs: 4000, wake: false })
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

// ---------------------------------------------------------------------
// Image Investigation: POST /api/image/analyze (1 Gemini Vision call per NEW image + name)
// ---------------------------------------------------------------------

// Gemini can take up to GEMINI_TIMEOUT_SECONDS (90 s), then SIMBAD + NASA images up to 45 s.
const ANALYZE_TIMEOUT_MS = 180000

/**
 * Upload an image for analysis. Uses XMLHttpRequest (not fetch) because only it can report
 * REAL upload progress: onUploadDone() is called when the browser has sent the whole file.
 * userKey (optional) goes only in the X-Gemini-Key header, to our own backend.
 * Resolves with the backend's JSON; rejects with an ApiError (code from the backend, or
 * 'backend_offline' / 'backend_timeout').
 */
export function analyzeImage({ file, objectName, userKey, onUploadDone, signal }) {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.append('file', file)
    if (objectName) form.append('object_name', objectName)

    const request = new XMLHttpRequest()
    request.open('POST', `${API_BASE_URL}/api/image/analyze`)
    request.timeout = ANALYZE_TIMEOUT_MS
    if (userKey) request.setRequestHeader('X-Gemini-Key', userKey)

    request.upload.onload = () => onUploadDone?.()
    request.onload = () => {
      let data = null
      try {
        data = JSON.parse(request.responseText)
      } catch {
        // not JSON: handled below
      }
      if (request.status >= 200 && request.status < 300 && data) resolve(data)
      else {
        const message = data?.message || (typeof data?.detail === 'string' ? data.detail : null)
        reject(new ApiError(data?.error || 'http_error', message || `Request failed (HTTP ${request.status})`, request.status, data))
      }
    }
    request.onerror = () => reject(new ApiError('backend_offline', 'The AstroLens backend is not connected.'))
    request.ontimeout = () => reject(new ApiError('backend_timeout', 'The backend did not answer within 3 minutes.'))
    request.onabort = () => reject(new DOMException('Aborted', 'AbortError'))
    signal?.addEventListener('abort', () => request.abort())

    request.send(form)
  })
}
