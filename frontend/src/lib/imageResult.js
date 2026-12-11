// Makes an image-analysis response safe to draw. The backend's answer (POST /api/image/analyze)
// is usually complete, but a value can be missing, null or the wrong kind (a text where a list is
// expected, a number where text is expected). This turns every list into a list and every text
// into text, so the page never calls .map or string methods on the wrong thing. It adds nothing
// and invents nothing: values that are missing stay missing (the page then shows "unavailable").

const list = (value) => (Array.isArray(value) ? value : [])
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

// A text for the page: strings stay as they are; anything else becomes a plain string.
function text(value) {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return ''
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}
const texts = (value) => list(value).map(text).filter(Boolean)

function cleanSimbad(result) {
  if (!isObject(result)) return null
  return {
    ...result,
    query_name: text(result.query_name),
    message: text(result.message),
    // null means "SIMBAD could not give them": kept as null (the page says so); anything else becomes a list
    magnitudes: result.magnitudes == null ? result.magnitudes : list(result.magnitudes).filter(isObject),
    distances: result.distances == null ? result.distances : list(result.distances).filter(isObject),
    warnings: texts(result.warnings),
  }
}

function cleanNasa(images) {
  if (!isObject(images)) return null
  return { ...images, images: list(images.images).filter(isObject) }
}

export function cleanImageResult(data) {
  const result = isObject(data) ? data : {}
  const ai = isObject(result.ai_interpretation) ? result.ai_interpretation : null
  const facts = isObject(result.retrieved_facts) ? result.retrieved_facts : {}
  return {
    ...result,
    cached: Boolean(result.cached),
    ai_interpretation: ai && {
      ...ai,
      visible_features: texts(ai.visible_features),
      possible_categories: texts(ai.possible_categories),
      possible_object_names: texts(ai.possible_object_names),
      search_clues: texts(ai.search_clues),
      limitations: texts(ai.limitations),
      needs_user_input: Boolean(ai.needs_user_input),
      cached: Boolean(ai.cached),
    },
    retrieved_facts: {
      ...facts,
      simbad: list(facts.simbad).map(cleanSimbad).filter(Boolean),
      nasa_images: cleanNasa(facts.nasa_images),
    },
    notes: texts(result.notes),
    limitations: texts(result.limitations),
  }
}
