"""
Gemini setup for AstroLens.

- get_client(user_key): builds a Gemini client. Uses the user's own key if they
  sent one (X-Gemini-Key header), otherwise GEMINI_API_KEY from backend/.env.
- generate(...): calls the model named in GEMINI_MODEL. If Gemini is busy (503)
  or rate-limited (429) it waits and retries, up to 3 tries; then it falls back
  to another available Flash model.

Keys are NEVER printed, logged, stored or returned. Error messages are built
from status codes only, and any key text is scrubbed from them just in case.
"""

import os
import time

import httpx
from google import genai
from google.genai import errors, types

# Without a time limit, one stuck Gemini call could make a request hang forever.
REQUEST_TIMEOUT_SECONDS = 45
RETRY_STATUS_CODES = {429, 503}  # 429 = too many requests, 503 = model overloaded
TRIES_PER_MODEL = 3
WAIT_BEFORE_RETRY_SECONDS = [2, 5]  # wait before try 2, and before try 3
MAX_FALLBACK_MODELS = 2


class GeminiError(Exception):
    """Gemini could not give an answer (all models busy or unavailable)."""


class GeminiKeyError(GeminiError):
    """There is no key, or Gemini rejected the key."""


class GeminiBadRequestError(GeminiError):
    """Gemini refused the request itself (for example an image it cannot read)."""


def _server_key() -> str:
    return os.environ.get("GEMINI_API_KEY", "").strip()


def _scrub(text: str, user_key: str | None) -> str:
    """Safety net: remove any key text from a message before it leaves this file."""
    for key in (user_key, _server_key()):
        if key:
            text = text.replace(key, "***")
    return text


def get_client(user_key: str | None = None) -> genai.Client:
    """A Gemini client for this one request. The key is only held in memory, never saved."""
    key = (user_key or "").strip() or _server_key()
    if not key:
        raise GeminiKeyError(
            "No Gemini API key available. Add GEMINI_API_KEY to backend/.env "
            "or send your own key in the X-Gemini-Key header."
        )
    # HttpOptions.timeout is in milliseconds.
    return genai.Client(api_key=key, http_options=types.HttpOptions(timeout=REQUEST_TIMEOUT_SECONDS * 1000))


def _is_key_problem(error: errors.APIError) -> bool:
    text = str(error)
    return error.code in (401, 403) or "API_KEY_INVALID" in text or "API key not valid" in text


def _fallback_models(client: genai.Client, exclude: str) -> list[str]:
    """Other stable Flash models this key can use (no lite/image/preview), newest first."""
    try:
        models = list(client.models.list())
    except Exception:
        return []
    names = []
    for model in models:
        name = (model.name or "").removeprefix("models/")
        if (
            "flash" in name
            and not any(word in name for word in ("lite", "image", "preview"))
            and "generateContent" in (model.supported_actions or [])
            and name != exclude
        ):
            names.append(name)
    names.sort(reverse=True)
    return names[:MAX_FALLBACK_MODELS]


def _models_to_try(client: genai.Client, primary: str):
    """GEMINI_MODEL first; the fallback list is only fetched if that model fails."""
    if primary:
        yield primary
    yield from _fallback_models(client, exclude=primary)


def generate(contents, config, user_key: str | None = None):
    """Call Gemini with retries and model fallback. Returns (response, model_name)."""
    client = get_client(user_key)
    primary = os.environ.get("GEMINI_MODEL", "").strip()
    problems = []

    for model in _models_to_try(client, primary):
        for attempt in range(1, TRIES_PER_MODEL + 1):
            try:
                response = client.models.generate_content(model=model, contents=contents, config=config)
                return response, model
            except errors.APIError as error:
                if _is_key_problem(error):
                    raise GeminiKeyError(
                        "The Gemini API key was rejected. Check that it is correct and active."
                    ) from None
                if error.code == 400:
                    raise GeminiBadRequestError(
                        _scrub(f"Gemini could not process this request (HTTP 400 {error.status}).", user_key)
                    ) from None
                if error.code == 429 and "PerDay" in str(error):
                    # Daily free-tier limit (e.g. 20 requests/day per model): retrying won't help today.
                    problems.append(f"{model}: daily free-tier limit reached")
                    break
                if error.code in RETRY_STATUS_CODES and attempt < TRIES_PER_MODEL:
                    time.sleep(WAIT_BEFORE_RETRY_SECONDS[attempt - 1])
                    continue
                problems.append(f"{model}: HTTP {error.code} {error.status}")
                break  # give up on this model, try the next one
            except httpx.HTTPError as error:
                problems.append(f"{model}: network problem ({type(error).__name__})")
                break

    raise GeminiError(
        _scrub(
            "No Gemini model could answer right now ("
            + "; ".join(problems or ["no model available"])
            + "). Please try again in a minute.",
            user_key,
        )
    )
