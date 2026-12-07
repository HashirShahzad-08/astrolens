"""
Checks for POST /api/image/analyze and the confidence rules in schemas.py.

Starts its own uvicorn server on port 8001, runs the checks with httpx,
then stops the server. Uses the REAL Gemini, SIMBAD and NASA services.

Run from the project root:
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_image_route.py
"""

import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx
from dotenv import dotenv_values

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))
from schemas import ImageAnalysis, apply_rules  # noqa: E402

PORT = 8001
BASE = f"http://127.0.0.1:{PORT}"
SAMPLE = Path(__file__).resolve().parent / "sample_andromeda.jpg"
FAKE_KEY = "fake-key-for-testing-1234567890"

# Real key values, ONLY used to check they never appear in any output. Never printed.
SECRETS = [v for k, v in dotenv_values(BACKEND / ".env").items() if k.endswith("_KEY") and v and len(v) >= 8]

results = []
all_text_seen = []  # every response body + server log, scanned for keys at the end


def check(label: str, condition: bool, info: str = "") -> None:
    results.append(bool(condition))
    print(f"[{'PASS' if condition else 'FAIL'}] {label}  {info}")


def analysis(**changes) -> ImageAnalysis:
    """A fake Gemini answer for the unit tests (no network)."""
    base = dict(
        visible_features=["spiral arms"], possible_categories=["spiral galaxy"], possible_object_names=[],
        confidence="low", search_clues=["spiral galaxy"], limitations=[], needs_user_input=False,
        question_for_user=None,
    )
    return ImageAnalysis(**{**base, **changes})


def post_image(data: bytes, filename: str, object_name: str | None = None, headers: dict | None = None):
    form = {"object_name": object_name} if object_name else {}
    start = time.perf_counter()
    response = httpx.post(BASE + "/api/image/analyze", files={"file": (filename, data)},
                          data=form, headers=headers or {}, timeout=300)
    all_text_seen.append(response.text)
    return response, time.perf_counter() - start


def show_result(body: dict) -> None:
    ai = body["ai_interpretation"]
    print(f"   AI INTERPRETATION ({ai['model']}): confidence {ai['confidence_from_gemini']} -> {ai['confidence']}")
    print(f"     names: {ai['possible_object_names']} | categories: {ai['possible_categories']}")
    print(f"     features: {ai['visible_features'][:3]}")
    print(f"     needs_user_input: {ai['needs_user_input']} | question: {ai['question_for_user']}")
    print("   RETRIEVED FACTS:")
    for s in body["retrieved_facts"]["simbad"]:
        if s["found"]:
            print(f"     SIMBAD '{s['query_name']}' -> {s['name']} | {s['object_type']['label']} | "
                  f"RA {s['ra_deg']:.4f}, Dec {s['dec_deg']:.4f} | {s['distance_count']} distances | "
                  f"mirror={s['source']['is_mirror']} | cached={s['cached']}")
        else:
            print(f"     SIMBAD '{s['query_name']}' -> {s['error']}: {s['message']}")
    images = body["retrieved_facts"]["nasa_images"]
    if images and "images" in images:
        print(f"     NASA images for '{images['query']}': {images['count']} -> "
              + "; ".join(i["title"] for i in images["images"]))
    else:
        print(f"     NASA images: {images}")
    print("   NOTES:")
    for note in body["notes"]:
        print("     -", note)
    print("   LIMITATIONS:")
    for limitation in body["limitations"]:
        print("     -", limitation)


# ---------- unit tests (no server, no network) ----------
print("UNIT TESTS")
capped, notes = apply_rules(analysis(confidence="high", possible_object_names=["M31"]), None)
check("(d) fake 'high' + catalog ID -> capped to 'medium'", capped.confidence == "medium", notes[0] if notes else "")
capped, _ = apply_rules(analysis(confidence="high", possible_categories=["galaxy, maybe NGC 224"]), None)
check("(d) catalog ID only in a category is also capped", capped.confidence == "medium")
kept, _ = apply_rules(analysis(confidence="high", possible_object_names=["M31"]), "M 31")
check("(d) not capped when the user typed the name", kept.confidence == "high")

asked, notes = apply_rules(analysis(possible_object_names=[]), None)
check("(e) no name + no candidate -> needs_user_input", asked.needs_user_input and bool(asked.question_for_user),
      asked.question_for_user or "")
named, _ = apply_rules(analysis(possible_object_names=[]), "M 31")
check("(e) user gave a name -> no question", named.needs_user_input is False and named.question_for_user is None)
latex, _ = apply_rules(analysis(visible_features=["about 1.1 $R_\\oplus$ wide"]), None)
check("(extra) LaTeX turned into plain text", latex.visible_features == ["about 1.1 Earth radii wide"],
      str(latex.visible_features))

# ---------- route tests (real server on port 8001) ----------
print(f"\nROUTE TESTS (starting uvicorn on port {PORT})")
server = subprocess.Popen(
    [sys.executable, "-m", "uvicorn", "main:app", "--port", str(PORT)],
    cwd=BACKEND, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
)
try:
    for _ in range(60):
        try:
            if httpx.get(BASE + "/api/health", timeout=2).status_code == 200:
                break
        except httpx.HTTPError:
            time.sleep(0.5)
    else:
        raise SystemExit("server did not start")

    # (a) + (f): real image, no object name, NO X-Gemini-Key header (server key is used)
    response, seconds = post_image(SAMPLE.read_bytes(), "sample_andromeda.jpg")
    check("(a) sample image analysed", response.status_code == 200, f"HTTP {response.status_code} in {seconds:.1f}s")
    check("(f) works with X-Gemini-Key omitted", response.status_code == 200)
    if response.status_code == 200:
        body = response.json()
        check("(a) separate sections present",
              all(k in body for k in ("ai_interpretation", "retrieved_facts", "notes", "limitations")))
        check("(a) NASA-image limitation always present",
              any("NOT verified to show the same object" in x for x in body["limitations"]))
        show_result(body)
    else:
        print("   ", response.text[:300])

    # (a2) same image, user types the name
    response, seconds = post_image(SAMPLE.read_bytes(), "sample_andromeda.jpg", object_name="M 31")
    check("(a2) with object_name='M 31'", response.status_code == 200, f"HTTP {response.status_code} in {seconds:.1f}s")
    if response.status_code == 200:
        body = response.json()
        check("(a2) SIMBAD limitation present when found",
              any("does NOT verify that the uploaded image shows" in x for x in body["limitations"]))
        images = body["retrieved_facts"]["nasa_images"] or {}
        check("(a2) relevant NASA images found (falls back from 'M 31' if needed)",
              bool(images.get("images")), f"tried {images.get('queries_tried')}")
        show_result(body)

    # (b) a text file renamed to .jpg
    response, _ = post_image(b"This is just text, not an image.\n", "not_really.jpg")
    check("(b) .txt renamed to .jpg rejected", response.status_code == 400, f"HTTP {response.status_code} {response.json()}")

    # (c) a file over 8 MB (valid PNG signature + padding, so only the size is wrong)
    big = b"\x89PNG\r\n\x1a\n" + b"\0" * (8 * 1024 * 1024)
    response, _ = post_image(big, "huge.png")
    check("(c) file over 8 MB rejected", response.status_code == 413, f"HTTP {response.status_code} {response.json()}")

    # (extra) wrong key in the header -> clean 401, and the key is NOT echoed back
    response, _ = post_image(SAMPLE.read_bytes(), "sample_andromeda.jpg", headers={"X-Gemini-Key": FAKE_KEY})
    check("(extra) wrong X-Gemini-Key -> 401", response.status_code == 401, f"HTTP {response.status_code} {response.json()}")
    check("(extra) wrong key not echoed in the error", FAKE_KEY not in response.text)
finally:
    server.terminate()
    server.wait(timeout=10)
    log = server.stdout.read()
    all_text_seen.append(log)

# Server really stopped?
with socket.socket() as s:
    s.settimeout(1)
    port_free = s.connect_ex(("127.0.0.1", PORT)) != 0
check(f"server on port {PORT} stopped", port_free)

# No real key and no test key anywhere in responses or the server log.
leaked = any(secret in text for text in all_text_seen for secret in SECRETS + [FAKE_KEY])
check("no API key in any response or server log", not leaked)

print(f"\n{sum(results)}/{len(results)} checks passed")
sys.exit(0 if all(results) else 1)
