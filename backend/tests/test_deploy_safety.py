"""
Offline checks for going online (no network, no Gemini, no real keys):
  1. CORS: allowed websites are let in, others are not, no wildcard, X-Gemini-Key header allowed.
  2. Rate limit: too many requests to the routes that can use Gemini -> clear 429; own-key visitors
     get more room; other visitors are not blocked; /api/health and /api/status are not limited.
  3. No keys in responses, logs or output: a fake server key and a fake visitor key (both made up
     here, NOT real) never appear in /api/status, /api/health, error responses, or the log.

Run from the project root (PowerShell):
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_deploy_safety.py
"""

import io
import logging
import os
import sys
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

# Settings for this test. They are set BEFORE the app is imported, and they win over backend/.env.
SERVER_KEY = "TESTSERVERKEY-not-a-real-key-111111"
USER_KEY = "TESTUSERKEY-not-a-real-key-222222"
os.environ.update({
    "GEMINI_API_KEY": SERVER_KEY, "GEMINI_MODEL": "gemini-test-flash", "GEMINI_DAILY_BUDGET": "15",
    "ALLOWED_ORIGINS": "https://astrolens-test.example.com/, https://other-test.example.com, *",
    "RATE_LIMIT_PER_MINUTE": "3", "RATE_LIMIT_PER_HOUR": "5",
    "RATE_LIMIT_OWN_KEY_PER_MINUTE": "8", "RATE_LIMIT_OWN_KEY_PER_HOUR": "50", "RATE_LIMIT_PROXY_HOPS": "1",
})

from fastapi.testclient import TestClient  # noqa: E402
from google.genai import errors  # noqa: E402

import gemini_client  # noqa: E402
import main  # noqa: E402
from rate_limit import RateLimiter, RateLimitError  # noqa: E402

client = TestClient(main.app, raise_server_exceptions=False)
results = []


def check(label, ok, info=""):
    results.append(bool(ok))
    print(f"[{'PASS' if ok else 'FAIL'}] {label} {info}".rstrip(), file=sys.__stdout__)  # also while output is captured


def visitor(ip, key=None):
    """Headers of one visitor: the proxy (Render) puts the real address last in X-Forwarded-For."""
    headers = {"X-Forwarded-For": f"6.6.6.6, {ip}"}  # 6.6.6.6 = a spoofed first entry (must be ignored)
    if key:
        headers["X-Gemini-Key"] = key
    return headers


TEXT_FILE = {"file": ("notes.txt", b"not an image", "text/plain")}  # rejected AFTER the limit check, no Gemini


# ---------------------------------------------------------------- 1. CORS
print("== CORS ==")
ALLOWED = "https://astrolens-test.example.com"
r = client.options("/api/status", headers={"Origin": ALLOWED, "Access-Control-Request-Method": "GET"})
check("allowed website: preflight ok", r.status_code == 200 and r.headers.get("access-control-allow-origin") == ALLOWED)
r = client.options("/api/image/analyze", headers={
    "Origin": ALLOWED, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "x-gemini-key"})
check("allowed website: X-Gemini-Key header is allowed", r.status_code == 200 and "x-gemini-key" in r.headers.get("access-control-allow-headers", "").lower())
r = client.get("/api/health", headers={"Origin": ALLOWED})
check("allowed website: GET answers with its origin", r.headers.get("access-control-allow-origin") == ALLOWED)
r = client.get("/api/health", headers={"Origin": "http://localhost:5173"})
check("local dev server is always allowed", r.headers.get("access-control-allow-origin") == "http://localhost:5173")
r = client.options("/api/status", headers={"Origin": "https://evil.example.com", "Access-Control-Request-Method": "GET"})
check("other website: preflight refused", r.status_code == 400 and "access-control-allow-origin" not in r.headers)
r = client.get("/api/health", headers={"Origin": "https://evil.example.com"})
check("other website: no CORS permission on GET", "access-control-allow-origin" not in r.headers)
check('no wildcard ("*" in ALLOWED_ORIGINS is ignored)', "*" not in main.allowed_origins() and r.headers.get("access-control-allow-origin") != "*")
check("trailing slash in ALLOWED_ORIGINS is fixed", ALLOWED in main.allowed_origins() and not any(o.endswith("/") for o in main.allowed_origins()))
r = client.get("/api/health", headers={"Origin": ALLOWED})
check("no credentials allowed", "access-control-allow-credentials" not in r.headers)

# ---------------------------------------------------------------- 2. rate limit
print("== rate limit ==")
main.limiter.reset()
codes = [client.post("/api/image/analyze", files=TEXT_FILE, headers=visitor("1.1.1.1")).status_code for _ in range(3)]
check("first 3 requests pass the limit (then fail for other reasons)", codes == [400, 400, 400], str(codes))
r = client.post("/api/image/analyze", files=TEXT_FILE, headers=visitor("1.1.1.1"))
body = r.json()
check("4th request in a minute: 429 rate_limited", r.status_code == 429 and body["error"] == "rate_limited")
check("429 has a clear message and Retry-After", "wait" in body["message"].lower() and int(r.headers["retry-after"]) > 0 and body["retry_after_seconds"] > 0)
r = client.post("/api/agent/run", json={"question": ""}, headers=visitor("1.1.1.1"))
check("same limit on the AI Scientist run route", r.status_code == 429)
r = client.post("/api/agent/stream", json={"question": ""}, headers=visitor("1.1.1.1"))
check("same limit on the AI Scientist stream route", r.status_code == 429 and r.json()["error"] == "rate_limited")
r = client.post("/api/image/analyze", files=TEXT_FILE, headers=visitor("2.2.2.2"))
check("another visitor is not blocked", r.status_code == 400)
r = client.post("/api/image/analyze", files=TEXT_FILE, headers={"X-Forwarded-For": "9.9.9.9, 1.1.1.1"})
check("a faked first X-Forwarded-For entry does not help (the proxy's entry counts)", r.status_code == 429)
codes = [client.post("/api/image/analyze", files=TEXT_FILE, headers=visitor("1.1.1.1", USER_KEY)).status_code for _ in range(5)]
check("a visitor with their own key has a more generous limit", codes == [400] * 5, str(codes))
codes = [client.get(path, headers=visitor("1.1.1.1")).status_code for path in ["/api/health", "/api/status"] * 6]
check("/api/health and /api/status are not rate limited", set(codes) == {200})
r = client.get("/api/exoplanets/search?limit=0", headers=visitor("1.1.1.1"))
check("archive routes (no Gemini) are not rate limited", r.status_code != 429)

# hourly limit with a fake clock
limiter = RateLimiter()
raised = None
try:
    for second in range(6):  # limit is 3/minute, 5/hour: one request every 30 s stays under the minute limit
        limiter.check("3.3.3.3", own_key=False, now=1000.0 + second * 30)
except RateLimitError as error:
    raised = error
check("hourly limit: 6th request within an hour is refused", raised is not None and "per hour" in raised.message)
try:
    limiter.check("3.3.3.3", own_key=False, now=1000.0 + 3700)
    later = True
except RateLimitError:
    later = False
check("hourly limit: allowed again after the hour", later)

# ---------------------------------------------------------------- 3. no keys anywhere
print("== no keys in responses or logs ==")


class FakeModels:
    def __init__(self, error):
        self.error = error

    def generate_content(self, **_):
        raise self.error

    def list(self):
        return []


class FakeClient:
    def __init__(self, error):
        self.models = FakeModels(error)


def api_error(code, message):
    cls = errors.ServerError if code >= 500 else errors.ClientError
    return cls(code, {"error": {"code": code, "status": "TEST", "message": message}})


JPEG = {"file": ("photo.jpg", b"\xff\xd8\xff\xe0" + b"0" * 64, "image/jpeg")}
log_stream = io.StringIO()
handler = logging.StreamHandler(log_stream)
logging.getLogger().addHandler(handler)
logging.getLogger().setLevel(logging.DEBUG)
captured_out, captured_err = io.StringIO(), io.StringIO()
bodies = []

main.limiter.reset()
os.environ["RATE_LIMIT_PER_MINUTE"] = "100"
os.environ["RATE_LIMIT_PER_HOUR"] = "1000"
with redirect_stdout(captured_out), redirect_stderr(captured_err):
    for label, error, key in [
        ("server key, Gemini error echoing the key", api_error(500, f"internal problem for key {SERVER_KEY}"), None),
        ("own key, Gemini says bad request and echoes the key", api_error(400, f"bad request, key {USER_KEY}"), USER_KEY),
        ("own key, Gemini says the key is bad", api_error(400, f"API key not valid. {USER_KEY}"), USER_KEY),
    ]:
        gemini_client.get_client = lambda user_key=None, e=error: FakeClient(e)
        gemini_client.time.sleep = lambda seconds: None
        gemini_client.budget.__init__()
        r = client.post("/api/image/analyze", files=JPEG, headers=visitor("4.4.4.4", key))
        bodies.append(r.text + str(dict(r.headers)))
        check(f"error response without keys: {label}", r.status_code >= 400 and SERVER_KEY not in r.text and USER_KEY not in r.text, f"(HTTP {r.status_code})")
    r = client.post("/api/image/analyze", files=JPEG, headers={"X-Gemini-Key": "bad key with spaces"})
    bodies.append(r.text)
    check("a malformed key header is refused without echoing it", r.status_code == 400 and "bad key" not in r.text)
    for path in ["/api/health", "/api/status"]:
        r = client.get(path, headers=visitor("5.5.5.5", USER_KEY))
        bodies.append(r.text + str(dict(r.headers)))
        check(f"{path} reveals no secrets", r.status_code == 200 and SERVER_KEY not in r.text and USER_KEY not in r.text and "AIza" not in r.text)
    status = client.get("/api/status").json()
    check("/api/status only says whether a server key exists (true/false)", status["server_key_configured"] is True and "key" not in {k for k in status if k not in ("server_key_configured",)})

everything = "\n".join(bodies) + log_stream.getvalue() + captured_out.getvalue() + captured_err.getvalue()
check("neither key appears in any response, log or output", SERVER_KEY not in everything and USER_KEY not in everything)

print(f"\n{sum(results)} of {len(results)} checks passed")
sys.exit(0 if all(results) else 1)
