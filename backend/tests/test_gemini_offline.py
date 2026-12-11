"""
OFFLINE checks for the Gemini call rules, the daily budget and the image cache.

No real Gemini call is made: the real client is swapped for FakeGeminiClient,
a TEST FAKE that only replays scripted answers/errors inside this script.
The app itself never uses or returns it. No SIMBAD or NASA call is made either
(the fake image analysis has no object names or search clues).

Run from the project root:
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_gemini_offline.py
"""

import os
import sys
from pathlib import Path
from types import SimpleNamespace

from dotenv import dotenv_values

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

# Settings for this test run only (set BEFORE importing the app, so .env does not override them).
# The real key is not loaded into this process at all.
FAKE_SERVER_KEY = "fake-server-key-for-offline-tests"
os.environ["GEMINI_API_KEY"] = FAKE_SERVER_KEY
os.environ["GEMINI_MODEL"] = "gemini-test-primary-flash"
# these tests send many requests from one address: switch the public rate limit (rate_limit.py) off
os.environ["RATE_LIMIT_PER_MINUTE"] = os.environ["RATE_LIMIT_PER_HOUR"] = "1000000"

from fastapi.testclient import TestClient  # noqa: E402
from google.genai import errors  # noqa: E402

import gemini_client  # noqa: E402
import main  # noqa: E402
from gemini_client import (  # noqa: E402
    GeminiBudgetError,
    GeminiDailyLimitError,
    GeminiError,
    GeminiKeyError,
    generate,
)
from schemas import ImageAnalysis  # noqa: E402

REAL_KEYS = [v for k, v in dotenv_values(BACKEND / ".env").items() if k.endswith("_KEY") and v and len(v) >= 8]
PRIMARY = "gemini-test-primary-flash"
FALLBACK = "gemini-test-other-flash"

results = []


def check(label: str, condition: bool, info: str = "") -> None:
    results.append(bool(condition))
    print(f"[{'PASS' if condition else 'FAIL'}] {label}  {info}")


# ======================================================================
# TEST FAKE - stands in for google.genai.Client in THIS script only.
# It never talks to Google. Its answers are made up for testing the
# rules and are never shown as real data.
# ======================================================================
class FakeGeminiClient:
    def __init__(self, outcomes):
        self.outcomes = list(outcomes)  # what each call does, in order (error or answer)
        self.calls = []                 # model name used for every generate_content call
        self.list_calls = 0
        self.models = self              # so code can call client.models.generate_content(...)

    def generate_content(self, model, contents, config=None):
        self.calls.append(model)
        outcome = self.outcomes.pop(0) if self.outcomes else fake_answer()
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    def list(self):
        self.list_calls += 1
        return [SimpleNamespace(name=f"models/{name}", supported_actions=["generateContent"])
                for name in (PRIMARY, FALLBACK, "gemini-test-flash-lite")]


def fake_answer():
    """TEST FAKE answer: no object names and no search clues, so no SIMBAD/NASA calls follow."""
    return SimpleNamespace(text="(test fake)", parsed=ImageAnalysis(
        visible_features=["TEST FAKE feature"], possible_categories=["TEST FAKE category"],
        possible_object_names=[], confidence="low", search_clues=[], limitations=["TEST FAKE"],
        needs_user_input=False, question_for_user=None,
    ))


def api_error(code: int, status: str, message: str) -> errors.APIError:
    """Build the same error class the real SDK raises."""
    error_class = errors.ServerError if code >= 500 else errors.ClientError
    return error_class(code, {"error": {"code": code, "status": status, "message": message}})


def daily_limit():
    return api_error(429, "RESOURCE_EXHAUSTED", "Quota exceeded. quotaId: GenerateRequestsPerDayPerProjectPerModel-FreeTier")


def minute_limit():
    return api_error(429, "RESOURCE_EXHAUSTED", "Quota exceeded. quotaId: GenerateRequestsPerMinutePerProjectPerModel-FreeTier")


def busy():
    return api_error(503, "UNAVAILABLE", "The model is overloaded. Please try again later.")


def not_found():
    return api_error(404, "NOT_FOUND", "models/gemini-test-primary-flash is not found.")


def bad_key():
    return api_error(400, "INVALID_ARGUMENT", "API key not valid. Please pass a valid API key.")


waits = []


def use_fake(outcomes, budget: int = 15) -> FakeGeminiClient:
    """Fresh fake client, fresh budget counter, no real waiting."""
    fake = FakeGeminiClient(outcomes)
    gemini_client.get_client = lambda user_key=None: fake
    gemini_client.time.sleep = lambda seconds: waits.append(seconds)
    os.environ["GEMINI_DAILY_BUDGET"] = str(budget)
    gemini_client.budget.__init__()  # start counting from zero again (same object the app uses)
    waits.clear()
    return fake


def expect_error(error_class, **kwargs):
    try:
        generate("test prompt", None, **kwargs)
        return None
    except error_class as error:
        return error


# ---------- 1. daily limit: no retry, no other model ----------
print("DAILY LIMIT")
fake = use_fake([daily_limit()])
error = expect_error(GeminiDailyLimitError)
check("daily-limit 429 -> clear error", error is not None, str(error))
check("daily-limit 429 -> NOT retried (1 call)", fake.calls == [PRIMARY], f"calls={fake.calls}")
check("daily-limit 429 -> NO fallback model", fake.list_calls == 0 and waits == [])
error = expect_error(GeminiDailyLimitError)
check("after Google's daily limit, next request is refused WITHOUT calling Gemini", error is not None and len(fake.calls) == 1)

# ---------- 2. per-minute limit: retried, max 2 retries, same model ----------
print("\nPER-MINUTE LIMIT")
fake = use_fake([minute_limit(), minute_limit(), minute_limit()])
error = expect_error(GeminiError)
check("per-minute 429 -> at most 2 retries (3 calls in total)", len(fake.calls) == 3, f"calls={fake.calls}")
check("per-minute 429 -> same model, no fallback", set(fake.calls) == {PRIMARY} and fake.list_calls == 0)
check("short waits between retries", waits == [2, 5], f"waits={waits}")
fake = use_fake([minute_limit()])
response, model = generate("test prompt", None)
check("per-minute 429 then success -> answer returned", model == PRIMARY and len(fake.calls) == 2)

# ---------- 3. busy (503): retry, then ONE other model ----------
print("\nBUSY (503)")
fake = use_fake([busy(), busy(), busy()])
error = expect_error(GeminiError)
check("503 -> retry, then ONE fallback model, then stop", fake.calls == [PRIMARY, PRIMARY, FALLBACK], f"calls={fake.calls}")
fake = use_fake([busy()])
response, model = generate("test prompt", None)
check("503 then success -> no fallback needed", model == PRIMARY and fake.calls == [PRIMARY, PRIMARY])

# ---------- 4. model not found: ONE other model ----------
print("\nMODEL NOT FOUND (404)")
fake = use_fake([not_found()])
response, model = generate("test prompt", None)
check("404 -> switches to ONE other model", fake.calls == [PRIMARY, FALLBACK] and model == FALLBACK, f"calls={fake.calls}")
fake = use_fake([not_found(), not_found()])
error = expect_error(GeminiError)
check("404 twice -> stops (only one fallback)", fake.calls == [PRIMARY, FALLBACK])

# ---------- 5. bad key ----------
print("\nBAD KEY")
user_key = "user-test-key-1234567890"
fake = use_fake([bad_key()])
error = expect_error(GeminiKeyError, user_key=user_key)
check("bad key -> clear error, not retried", error is not None and len(fake.calls) == 1, str(error))
check("bad key -> the key is not in the message", user_key not in str(error) and FAKE_SERVER_KEY not in str(error))

# ---------- 6. daily budget for the server key ----------
print("\nDAILY BUDGET")
fake = use_fake([], budget=2)
generate("test prompt", None)
generate("test prompt", None)
error = expect_error(GeminiBudgetError)
check("budget 2: third call refused", error is not None, str(error))
check("budget refusal happens BEFORE calling Gemini", len(fake.calls) == 2, f"calls={len(fake.calls)}")
generate("test prompt", None, user_key=user_key)
status = gemini_client.budget.status()
check("calls with the user's own key still work and are NOT counted",
      len(fake.calls) == 3 and status["calls_used_today"] == 2, f"used={status['calls_used_today']}/{status['daily_budget']}")

# ---------- 6b. dropped connection: retried ONCE after 2 s; timeouts never retried ----------
print("\nDROPPED CONNECTION")
import httpx  # noqa: E402
import httpx2  # noqa: E402  (the HTTP library the Gemini SDK uses)

fake = use_fake([httpx2.RemoteProtocolError("TEST FAKE: server disconnected")])
response, model = generate("test prompt", None)
check("one dropped connection, then success -> answer returned (2 calls, 2 s wait)",
      model == PRIMARY and fake.calls == [PRIMARY, PRIMARY] and waits == [2], f"calls={len(fake.calls)} waits={waits}")
fake = use_fake([httpx.ConnectError("TEST FAKE: connect failed"), httpx2.ReadError("TEST FAKE: read failed")])
error = expect_error(GeminiError)
check("dropped twice -> clear error that says 'connection dropped twice' (no third try)",
      error is not None and "connection dropped twice" in str(error) and len(fake.calls) == 2, str(error))
for timeout_error in (httpx2.ReadTimeout("TEST FAKE"), httpx.ConnectTimeout("TEST FAKE")):
    fake = use_fake([timeout_error])
    error = expect_error(GeminiError)
    check(f"{type(timeout_error).__module__}.{type(timeout_error).__name__} -> NOT retried (1 call, no wait)",
          error is not None and len(fake.calls) == 1 and waits == [] and "did not answer within" in str(error))
fake = use_fake([httpx2.RemoteProtocolError("TEST FAKE"), daily_limit()])
error = expect_error(GeminiDailyLimitError)
check("dropped, then daily limit -> stops (daily limit is not retried)", error is not None and len(fake.calls) == 2)
counter = gemini_client.CallCounter(1)
fake = use_fake([httpx2.RemoteProtocolError("TEST FAKE")])
error = expect_error(gemini_client.GeminiCallLimitError, counter=counter)
check("the retry counts towards the per-question maximum (max 1 -> no retry)",
      error is not None and len(fake.calls) == 1 and counter.used == 1, str(error))

# ---------- 7. image cache + routes (TestClient: no real server, no network) ----------
print("\nIMAGE CACHE AND ROUTES")
client = TestClient(main.app)
main._analysis_cache.clear()
fake_png = b"\x89PNG\r\n\x1a\n" + b"TEST FAKE IMAGE BYTES"  # passes the signature check; only the fake 'sees' it

fake = use_fake([])
first = client.post("/api/image/analyze", files={"file": ("test.png", fake_png)})
second = client.post("/api/image/analyze", files={"file": ("test.png", fake_png)})
body1, body2 = first.json(), second.json()
check("first upload -> analysed (not cached)", first.status_code == 200 and body1["cached"] is False)
check("same image again -> cached: true", second.status_code == 200 and body2["cached"] is True
      and body2["ai_interpretation"]["cached"] is True)
check("cache avoids a second Gemini call", len(fake.calls) == 1, f"Gemini calls={len(fake.calls)}")
check("cached result keeps the ORIGINAL analysis time",
      body2["ai_interpretation"]["analysed_at"] == body1["ai_interpretation"]["analysed_at"])
check("cached result says so in the notes", "saved result" in body2["notes"][0], body2["notes"][0])
check("no candidate name -> needs_user_input (through the route)", body1["ai_interpretation"]["needs_user_input"] is True)
check("cache key: same name in other letter case -> same key",
      main._analysis_cache_key(fake_png, "M 31") == main._analysis_cache_key(fake_png, "m 31"))
check("cache key: different object name -> different key (new analysis)",
      main._analysis_cache_key(fake_png, None) != main._analysis_cache_key(fake_png, "M 31"))

fake = use_fake([], budget=0)
response = client.post("/api/image/analyze", files={"file": ("other.png", fake_png + b"2")})
check("budget used up -> route answers 429 with clear JSON, Gemini not called",
      response.status_code == 429 and response.json()["error"] == "gemini_budget_used_up" and not fake.calls,
      response.json().get("message", ""))

fake = use_fake([daily_limit()])
response = client.post("/api/image/analyze", files={"file": ("third.png", fake_png + b"3")})
check("Google daily limit -> route answers 429 'gemini_daily_limit'",
      response.status_code == 429 and response.json()["error"] == "gemini_daily_limit", response.json().get("message", ""))

response = client.get("/api/status")
text = response.text
check("/api/status shows calls used and budget", response.status_code == 200 and "calls_used_today" in text,
      str(response.json()["gemini"]["calls_used_today"]) + "/" + str(response.json()["gemini"]["daily_budget"]))
check("/api/status contains no key", FAKE_SERVER_KEY not in text and not any(k in text for k in REAL_KEYS))

print(f"\n{sum(results)}/{len(results)} checks passed")
sys.exit(0 if all(results) else 1)
