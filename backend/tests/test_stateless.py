"""
Offline checks for running on serverless hosting (Vercel), where a NEW function instance can start
between two requests and all in-memory state (sessions, caches, rate limiter, Gemini call counter)
is gone. No network, no Gemini, no real keys. The fake Gemini client here is a TEST FAKE.

Run from the project root (PowerShell):
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_stateless.py
"""

import os
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

os.environ.update({
    "GEMINI_API_KEY": "TESTSERVERKEY-not-a-real-key-333333", "GEMINI_MODEL": "gemini-test-flash",
    "GEMINI_DAILY_BUDGET": "15", "RATE_LIMIT_PER_MINUTE": "3", "RATE_LIMIT_PER_HOUR": "50",
})
os.environ.pop("STATE_IS_EPHEMERAL", None)

from fastapi.testclient import TestClient  # noqa: E402
from google.genai import errors  # noqa: E402

import agent  # noqa: E402
import gemini_client  # noqa: E402
import main  # noqa: E402
from tools import simbad  # noqa: E402

client = TestClient(main.app, raise_server_exceptions=False)
results = []


def check(label, ok, info=""):
    results.append(bool(ok))
    print(f"[{'PASS' if ok else 'FAIL'}] {label} {info}".rstrip())


def wipe_all_state():
    """What a brand-new function instance looks like: every in-memory store is empty."""
    agent.sessions._sessions.clear()
    main._analysis_cache.clear()
    simbad._cache.clear()
    main.limiter.reset()
    gemini_client.budget.__init__()


FRIENDLY = "This session expired. Please ask your question again."

# ---- 1. follow-up on a session that is gone
session = agent.sessions.start(None)  # a real session object, made without calling Gemini
sid = session.id
session.running = False
check("session exists before the wipe", agent.sessions.count() == 1)
wipe_all_state()
r = client.post("/api/agent/run", json={"question": "And what about its mass?", "session_id": sid})
check("follow-up after wipe (run) -> 404, not 500", r.status_code == 404 and r.json().get("error") == "session_not_found", f"(HTTP {r.status_code})")
check("... with the friendly message the UI shows", r.json().get("message") == FRIENDLY, repr(r.json().get("message")))
r = client.post("/api/agent/stream", json={"question": "And its radius?", "session_id": sid})
check("follow-up after wipe (stream) -> plain JSON 404 with the same message",
      r.status_code == 404 and r.headers["content-type"].startswith("application/json") and r.json().get("message") == FRIENDLY)
r = client.get(f"/api/agent/session/{sid}")
check("reading a vanished session -> 404, not 500", r.status_code == 404, f"(HTTP {r.status_code})")
r = client.get("/api/agent/session/not-a-real-id")
check("reading a made-up session id -> 404", r.status_code == 404)

# ---- 2. image cache just misses
main._analysis_cache["dummy"] = {"x": 1}
wipe_all_state()
check("image cache empty after wipe", len(main._analysis_cache) == 0 and client.get("/api/status").json()["image_analysis_cache_entries"] == 0)


class FakeModels:
    calls = 0

    def generate_content(self, **_):
        FakeModels.calls += 1
        raise errors.ServerError(503, {"error": {"code": 503, "status": "TEST", "message": "test outage"}})

    def list(self):
        return []


class FakeClient:
    models = FakeModels()


gemini_client.get_client = lambda user_key=None: FakeClient()
gemini_client.time.sleep = lambda seconds: None
JPEG = {"file": ("photo.jpg", b"\xff\xd8\xff\xe0" + b"0" * 64, "image/jpeg")}
r = client.post("/api/image/analyze", files=JPEG)
check("image request after wipe reaches Gemini (cache miss) and fails cleanly, no 500",
      FakeModels.calls >= 1 and r.status_code in (502, 503) and "error" in r.json(), f"(HTTP {r.status_code})")

# ---- 3. rate limit is best-effort: a wipe resets it, nothing crashes
wipe_all_state()  # the request above already used one of the 3 per minute
TEXT = {"file": ("n.txt", b"not an image", "text/plain")}
codes = [client.post("/api/image/analyze", files=TEXT).status_code for _ in range(4)]
check("limit works inside one instance (4th request is 429)", codes[-1] == 429 and 429 not in codes[:3], str(codes))
wipe_all_state()
check("after a wipe the visitor can ask again (best-effort limit)", client.post("/api/image/analyze", files=TEXT).status_code != 429)

# ---- 4. Gemini counter: fresh instance starts at 0 and says so when STATE_IS_EPHEMERAL=1
status = client.get("/api/status").json()
check("local: counter is exact (approximate = false)", status["gemini"]["approximate"] is False and status["state_is_ephemeral"] is False)
os.environ["STATE_IS_EPHEMERAL"] = "1"
wipe_all_state()
status = client.get("/api/status").json()
check("STATE_IS_EPHEMERAL=1: /api/status says approximate", status["gemini"]["approximate"] is True and status["state_is_ephemeral"] is True)
check("... and still gives numbers after a wipe", status["gemini"]["calls_left_today"] == 15 and status["gemini"]["daily_budget"] == 15)
os.environ["STATE_IS_EPHEMERAL"] = "true"
check("'true' also counts", client.get("/api/status").json()["state_is_ephemeral"] is True)
check("/api/health unaffected", client.get("/api/health").json() == {"status": "ok"})

print(f"\n{sum(results)} of {len(results)} checks passed")
sys.exit(0 if all(results) else 1)
