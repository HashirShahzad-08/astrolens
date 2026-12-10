// The user's OWN Gemini key (optional), kept only in this browser tab's sessionStorage:
// it disappears when the tab is closed, is never written to the page, logs or the URL,
// and is sent only to the AstroLens backend in the X-Gemini-Key header.
const STORAGE_NAME = 'astrolens.userGeminiKey'

export function loadUserKey() {
  try {
    return sessionStorage.getItem(STORAGE_NAME) || ''
  } catch {
    return '' // storage blocked (private mode...): simply no key
  }
}

export function saveUserKey(key) {
  try {
    if (key) sessionStorage.setItem(STORAGE_NAME, key)
    else sessionStorage.removeItem(STORAGE_NAME)
  } catch {
    // storage blocked: the key just is not remembered
  }
}
