// All calls from the frontend to the AstroLens backend go through this file.
//
// The backend address comes from VITE_API_BASE_URL (see frontend/.env.example).
// NEVER put API keys in the frontend: everything here is visible to visitors.
// The backend holds the keys and talks to Gemini and NASA for us.

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '')

/**
 * GET a backend route and return its JSON.
 * Throws an Error with a readable message if the request fails or times out.
 *   apiGet('/api/health')  ->  { status: 'ok' }
 */
export async function apiGet(path, { timeoutMs = 15000 } = {}) {
  // Abort the request if the backend takes too long to answer.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, { signal: controller.signal })
    const data = await response.json().catch(() => null)
    if (!response.ok) {
      // The backend sends { message } or FastAPI's { detail } when something goes wrong.
      throw new Error(data?.message || data?.detail || `Request failed (HTTP ${response.status})`)
    }
    return data
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('The backend did not answer in time.')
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
