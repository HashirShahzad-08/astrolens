"""
Gemini setup for AstroLens, built to use as few Gemini calls as possible.

- get_client(user_key): builds a Gemini client. Uses the user's own key if they
  sent one (X-Gemini-Key header), otherwise GEMINI_API_KEY from backend/.env.
- generate(...): calls the model named in GEMINI_MODEL.

Rules for spending calls (the free tier only allows ~20 calls per model per day):
  - Daily limit reached (429 "per day")  -> stop at once. No retry, no other model.
  - Busy (503) or per-minute limit (429)  -> retry, at most 2 retries in total, short waits.
  - Busy (503) on the last retry, or model not found (404) -> switch to ONE other model.
  - Anything else (bad key, bad request, timeout) -> stop with a clear error.
  - Server key only: a daily budget (GEMINI_DAILY_BUDGET, default 15) is counted
    here. When it is used up, we refuse BEFORE calling Gemini. Calls made with a
    user's own key are not counted.
  - Optional per-job limit: pass a CallCounter (e.g. one per agent run) to count
    EVERY request of that job, retries included, and refuse once it is used up.

Keys are NEVER printed, logged, stored or returned. Error messages are built
from status codes only, and any key text is scrubbed from them just in case.
"""

import os
import threading
import time
from datetime import datetime, timedelta, timezone

import httpx
from google import genai
from google.genai import errors, types

# The Gemini SDK sends its requests with "httpx2" (a fork of httpx) when it is installed.
# httpx2's errors (e.g. httpx2.ReadTimeout) are NOT httpx errors, so we catch both kinds.
try:
    import httpx2

    NETWORK_ERRORS = (httpx.HTTPError, httpx2.HTTPError)
    TIMEOUT_ERRORS = (httpx.TimeoutException, httpx2.TimeoutException)
    _HTTP_LIBRARIES = (httpx, httpx2)
except ImportError:  # httpx2 not installed: the SDK uses plain httpx
    NETWORK_ERRORS = (httpx.HTTPError,)
    TIMEOUT_ERRORS = (httpx.TimeoutException,)
    _HTTP_LIBRARIES = (httpx,)

# The connection broke (server closed it, could not connect, reading/writing failed).
# These are often one-off network hiccups, so they are retried ONCE (see generate()).
# Timeouts are NOT in this list: a slow Gemini is not retried (it would only be slow again).
CONNECTION_ERRORS = tuple(
    getattr(library, name)
    for library in _HTTP_LIBRARIES
    for name in ("RemoteProtocolError", "ConnectError", "ReadError", "WriteError")
)
CONNECTION_RETRY_WAIT_SECONDS = 2

# Without a time limit, one stuck Gemini call could make a request hang forever.
# Set GEMINI_TIMEOUT_SECONDS in backend/.env to change it (default 90 seconds).
# A timeout is never retried, so a slow answer cannot use up the daily quota.
DEFAULT_TIMEOUT_SECONDS = 90


def timeout_seconds() -> int:
    """The Gemini time limit in seconds, from .env (default 90)."""
    try:
        value = int(os.environ.get("GEMINI_TIMEOUT_SECONDS", DEFAULT_TIMEOUT_SECONDS))
        return value if value > 0 else DEFAULT_TIMEOUT_SECONDS
    except ValueError:
        return DEFAULT_TIMEOUT_SECONDS

MAX_RETRIES = 2  # in total, for one generate() call
WAIT_BEFORE_RETRY_SECONDS = [2, 5]  # before retry 1, before retry 2
DEFAULT_DAILY_BUDGET = 15
# Google resets free-tier limits at midnight Pacific time; UTC-8 is close enough for our counter.
GOOGLE_RESET_TIMEZONE = timezone(timedelta(hours=-8))


class GeminiError(Exception):
    """Gemini could not give an answer."""


class GeminiKeyError(GeminiError):
    """There is no key, or Gemini rejected the key."""


class GeminiBadRequestError(GeminiError):
    """Gemini refused the request itself (for example an image it cannot read)."""


class GeminiDailyLimitError(GeminiError):
    """Google says the daily free limit is used up."""


class GeminiBudgetError(GeminiError):
    """This server's own daily budget (GEMINI_DAILY_BUDGET) is used up."""


class GeminiCallLimitError(GeminiError):
    """One job (e.g. one agent run) has used all the Gemini calls it was allowed."""


class CallCounter:
    """Counts the Gemini requests of ONE job (for example one agent run), retries included.

    check() refuses (raises GeminiCallLimitError) once `maximum` requests were made;
    add() counts one request. generate() calls both, just before each real request.
    """

    def __init__(self, maximum: int | None = None):
        self.maximum = maximum
        self.used = 0

    def calls_left(self) -> int | None:
        return None if self.maximum is None else max(0, self.maximum - self.used)

    def check(self) -> None:
        if self.maximum is not None and self.used >= self.maximum:
            raise GeminiCallLimitError(
                f"This request used all of its {self.maximum} allowed Gemini calls."
            )

    def add(self) -> None:
        self.used += 1


# ---------- daily budget for the server's own key ----------

class DailyBudget:
    """Counts Gemini calls made with the server's .env key, per day, in memory.

    The count starts again at 0 when the server restarts or the day changes.
    """

    def __init__(self):
        self._lock = threading.Lock()  # several requests can run at the same time
        self._day = None
        self._used = 0
        self._google_limit_reached = False

    @staticmethod
    def _today() -> str:
        return datetime.now(GOOGLE_RESET_TIMEZONE).date().isoformat()

    @staticmethod
    def limit() -> int:
        try:
            return max(0, int(os.environ.get("GEMINI_DAILY_BUDGET", DEFAULT_DAILY_BUDGET)))
        except ValueError:
            return DEFAULT_DAILY_BUDGET

    def _roll_over(self) -> None:
        """New day: start counting from zero again (call with the lock held)."""
        today = self._today()
        if today != self._day:
            self._day, self._used, self._google_limit_reached = today, 0, False

    def use_one(self) -> None:
        """Count one call, or refuse if the budget (or Google's daily limit) is used up."""
        with self._lock:
            self._roll_over()
            if self._google_limit_reached:
                raise GeminiDailyLimitError(
                    "Gemini's daily free limit has been reached. Try again later or enter your own key."
                )
            if self._used >= self.limit():
                raise GeminiBudgetError(
                    f"This server's daily Gemini budget ({self.limit()} calls) is used up. "
                    "Try again tomorrow or enter your own key."
                )
            self._used += 1

    def mark_google_limit_reached(self) -> None:
        """Google said 'daily limit reached': stop calling with the server key until tomorrow."""
        with self._lock:
            self._roll_over()
            self._google_limit_reached = True

    def status(self) -> dict:
        with self._lock:
            self._roll_over()
            return {
                "day": self._day,
                "calls_used_today": self._used,
                "daily_budget": self.limit(),
                "calls_left_today": max(0, self.limit() - self._used),
                "google_daily_limit_reached": self._google_limit_reached,
                "counts_only": "calls made with the server's own key (not calls made with a user's key)",
                "resets": "at midnight Pacific time (UTC-8), or when the server restarts",
                # On serverless hosting (Vercel) every new function instance starts at 0,
                # so the number above is only a best-effort guess.
                "approximate": state_is_ephemeral(),
            }


def state_is_ephemeral() -> bool:
    """STATE_IS_EPHEMERAL=1 means: this host may start fresh instances at any time (e.g. Vercel),
    so sessions, caches and counters can vanish between requests. Set it there; leave it empty locally."""
    return os.environ.get("STATE_IS_EPHEMERAL", "").strip().lower() in ("1", "true", "yes")


budget = DailyBudget()


# ---------- client ----------

def _server_key() -> str:
    return os.environ.get("GEMINI_API_KEY", "").strip()


def server_key_configured() -> bool:
    return bool(_server_key())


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
    return genai.Client(api_key=key, http_options=types.HttpOptions(timeout=timeout_seconds() * 1000))


# ---------- what kind of error is it? ----------

def _kind_of_error(error: errors.APIError) -> str:
    text = str(error)
    if error.code in (401, 403) or "API_KEY_INVALID" in text or "API key not valid" in text:
        return "bad_key"
    if error.code == 429:
        return "daily_limit" if "PerDay" in text else "minute_limit"
    if error.code == 503:
        return "busy"
    if error.code == 404:
        return "model_not_found"
    if error.code == 400:
        return "bad_request"
    return "other"


def _pick_fallback_model(client: genai.Client, exclude: str) -> str | None:
    """ONE other stable Flash model this key can use (no lite/image/preview), newest first."""
    try:
        models = list(client.models.list())  # listing models does not use the generate quota
    except Exception:
        return None
    names = sorted(
        (
            (model.name or "").removeprefix("models/")
            for model in models
            if "generateContent" in (model.supported_actions or [])
        ),
        reverse=True,
    )
    for name in names:
        if "flash" in name and not any(w in name for w in ("lite", "image", "preview")) and name != exclude:
            return name
    return None


# ---------- the main helper ----------

def generate(contents, config, user_key: str | None = None, counter: CallCounter | None = None):
    """Call Gemini following the rules at the top of this file. Returns (response, model_name).

    counter = optional CallCounter: every real request (retries too) is counted on it,
    and no request is made once its maximum is reached.
    """
    uses_server_key = not user_key
    client = get_client(user_key)
    model = os.environ.get("GEMINI_MODEL", "").strip() or _pick_fallback_model(client, exclude="")
    if not model:
        raise GeminiError("No Gemini model is configured (set GEMINI_MODEL in backend/.env).")

    retries_left = MAX_RETRIES
    fallback_used = False
    connection_retry_used = False  # a dropped connection is retried once per generate() call

    while True:
        if counter:
            counter.check()  # raises (without calling Gemini) if this job's calls are used up
        if uses_server_key:
            budget.use_one()  # raises (without calling Gemini) if the budget is used up
        if counter:
            counter.add()
        try:
            response = client.models.generate_content(model=model, contents=contents, config=config)
            return response, model
        except errors.APIError as error:
            # Keep what we need: Python deletes "error" when this except block ends.
            kind, code, status = _kind_of_error(error), error.code, error.status
        except TIMEOUT_ERRORS as error:
            raise GeminiError(
                f"Gemini did not answer within {timeout_seconds()} seconds "
                f"({type(error).__name__}, {model}). Please try again in a minute."
            ) from None
        except CONNECTION_ERRORS as error:
            # The connection dropped: wait 2 s and try ONCE more. The retry is a real request,
            # so it is counted like any other (per-question maximum and daily budget).
            if not connection_retry_used:
                connection_retry_used = True
                time.sleep(CONNECTION_RETRY_WAIT_SECONDS)
                continue
            raise GeminiError(
                f"Gemini's connection dropped twice ({type(error).__name__}, {model}). "
                "Please try again in a minute."
            ) from None
        except NETWORK_ERRORS as error:
            raise GeminiError(
                f"Gemini could not be reached ({type(error).__name__}, {model}). Please try again in a minute."
            ) from None

        if kind == "bad_key":
            raise GeminiKeyError("The Gemini API key was rejected. Check that it is correct and active.")
        if kind == "daily_limit":
            if uses_server_key:
                budget.mark_google_limit_reached()
                raise GeminiDailyLimitError(
                    "Gemini's daily free limit has been reached. Try again later or enter your own key."
                )
            raise GeminiDailyLimitError("Gemini's daily free limit has been reached for your key. Try again later.")
        if kind == "bad_request":
            raise GeminiBadRequestError(
                _scrub(f"Gemini could not process this request (HTTP 400 {status}).", user_key)
            )
        if kind == "model_not_found" and not fallback_used:
            fallback = _pick_fallback_model(client, exclude=model)
            if fallback:
                model, fallback_used = fallback, True
                continue
        if kind in ("busy", "minute_limit") and retries_left > 0:
            time.sleep(WAIT_BEFORE_RETRY_SECONDS[MAX_RETRIES - retries_left])
            retries_left -= 1
            # Still busy on the last retry? Try ONE other model for it (only for 503, not for 429).
            if kind == "busy" and retries_left == 0 and not fallback_used:
                fallback = _pick_fallback_model(client, exclude=model)
                if fallback:
                    model, fallback_used = fallback, True
            continue

        raise GeminiError(
            _scrub(
                f"Gemini could not answer right now ({model}: HTTP {code} {status}). "
                "Please try again in a minute.",
                user_key,
            )
        )
