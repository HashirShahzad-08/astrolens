// Saved reports for the Report page, kept in this browser tab's sessionStorage (no database,
// no login). They stay while the tab is open (a reload keeps them) and are gone when it closes.
//
// One key holds a list, newest first, at most 10 entries:
//   { id, type: "ai-scientist" | "image", created_at, updated_at, ... }
//   ai-scientist: { session_id, question, turns: [{ question, follow_up, asked_at, response }] }
//                 response = the backend's "report" event (report, retrieved_data with sources,
//                 fact_check, notes, model, calls used, steps). Follow-ups in the same session are
//                 added to the same entry as new turns.
//   image:        { file_name, object_name, response } (the backend's JSON; never the image bytes)
//
// The user's own Gemini key is NEVER stored here: it is not part of any backend response, and
// before saving, every copy of it is removed anyway (see withoutUserKey).
import { loadUserKey } from './geminiKey.js'

export const STORAGE_KEY = 'astrolens_reports'
export const MAX_REPORTS = 10
const SAVE_FAILED = { ok: false, dropped: 0, problem: 'blocked', id: null }

/** All saved reports (newest first). Anything unreadable counts as "nothing saved". */
export function loadReports() {
  try {
    const list = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '[]')
    return Array.isArray(list) ? list.filter((r) => r && typeof r.id === 'string' && (r.type === 'ai-scientist' || r.type === 'image')) : []
  } catch {
    return [] // storage blocked or broken data: show nothing rather than crash
  }
}

/**
 * Write the list. If the browser says storage is full, drop the OLDEST reports one by one and try
 * again. Returns { ok, dropped, problem }:
 *   ok=true,  dropped=0  -> saved
 *   ok=true,  dropped=2  -> saved after removing the 2 oldest reports
 *   ok=false             -> could not save at all (storage blocked, or this report alone is too big)
 */
function writeReports(list) {
  let kept = list.slice(0, MAX_REPORTS)
  const trimmedByLimit = list.length - kept.length
  for (;;) {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(kept))
      return { ok: true, dropped: list.length - kept.length - trimmedByLimit, problem: null }
    } catch (error) {
      const full = error?.name === 'QuotaExceededError' || error?.code === 22
      if (!full) return { ok: false, dropped: 0, problem: 'blocked' }
      if (kept.length <= 1) return { ok: false, dropped: 0, problem: 'full' }
      kept = kept.slice(0, -1) // remove the oldest and try again
    }
  }
}

// A deep copy with every copy of the user's own Gemini key replaced, and any field whose name
// looks like a key/secret removed. (Backend responses never contain the key; this is a safety net.)
function withoutUserKey(value) {
  const key = loadUserKey()
  let text = JSON.stringify(value ?? null)
  if (key && key.length >= 8) text = text.split(JSON.stringify(key).slice(1, -1)).join('[removed]')
  return JSON.parse(text, (name, item) =>
    /^(x-gemini-key|user_?key|api_?key|gemini_?api_?key|authorization)$/i.test(name) ? undefined : item,
  )
}

function newId() {
  return `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Save an AI Scientist answer (the backend's "report" event). A follow-up in a session that is
 * already saved is added to that entry as a new turn, and the entry moves to the top.
 */
export function saveAiScientistReport({ question, followUp, response }) {
  try {
    return storeAiScientistReport({ question, followUp, response })
  } catch {
    return SAVE_FAILED // never throw into the page: the answer is still shown, only the saving failed
  }
}

function storeAiScientistReport({ question, followUp, response }) {
  const now = new Date().toISOString()
  const clean = withoutUserKey(response)
  const turn = { question, follow_up: Boolean(followUp), asked_at: now, response: clean }
  const list = loadReports()
  const sessionId = clean?.session_id ?? null
  const index = sessionId ? list.findIndex((r) => r.type === 'ai-scientist' && r.session_id === sessionId) : -1
  let entry
  if (index >= 0) {
    entry = { ...list[index], updated_at: now, turns: [...list[index].turns, turn] }
    list.splice(index, 1)
  } else {
    entry = { id: newId(), type: 'ai-scientist', created_at: now, updated_at: now, session_id: sessionId, question, turns: [turn] }
  }
  return { ...writeReports([entry, ...list]), id: entry.id }
}

/** Save an Image Investigation result (file name and object name only, never the image). */
export function saveImageReport({ fileName, objectName, response }) {
  try {
    return storeImageReport({ fileName, objectName, response })
  } catch {
    return SAVE_FAILED // never throw into the page: the result is still shown, only the saving failed
  }
}

function storeImageReport({ fileName, objectName, response }) {
  const now = new Date().toISOString()
  const entry = {
    id: newId(),
    type: 'image',
    created_at: now,
    updated_at: now,
    file_name: fileName ?? null,
    object_name: objectName || null,
    response: withoutUserKey(response),
  }
  return { ...writeReports([entry, ...loadReports()]), id: entry.id }
}

export function deleteReport(id) {
  return writeReports(loadReports().filter((r) => r.id !== id))
}

export function clearReports() {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
    return true
  } catch {
    return false
  }
}

/** One plain line about a save, for the page that produced the report (or null if all is fine). */
export function saveProblemText(result) {
  if (!result) return null
  if (!result.ok) {
    return result.problem === 'blocked'
      ? 'This report could not be saved to the Report page: this browser blocks storage for the page.'
      : 'This report could not be saved to the Report page: browser storage is full.'
  }
  if (result.dropped > 0) {
    return `Saved to the Report page. Browser storage was full, so the ${result.dropped} oldest saved report${result.dropped === 1 ? ' was' : 's were'} removed.`
  }
  return null
}
