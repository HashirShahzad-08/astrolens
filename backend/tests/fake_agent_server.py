"""
FAKE DATA, UI TEST ONLY.

A tiny pretend backend that sends the same LIVE EVENTS as POST /api/agent/stream,
so the AI Scientist page can be tested WITHOUT Gemini (no key, no quota used).

Everything it sends is made up and labelled "FAKE": planet names, numbers, sources.
It is NOT part of the app: main.py never imports it, and it refuses to be imported.
Never point the real app at it except to test the page layout.

Run it (from the astrolens folder):
    backend\\.venv\\Scripts\\python.exe backend\\tests\\fake_agent_server.py
It listens on http://127.0.0.1:8001. Then start the frontend pointed at it (PowerShell):
    cd frontend; $env:VITE_API_BASE_URL = "http://127.0.0.1:8001"; npm run dev

AI Scientist (POST /api/agent/stream): pick a scenario with words in the question:
    (normal question)   -> 3 tool steps (one fails), then a report with a fact_check made by the
                           REAL backend/fact_checker.py on the FAKE data (verified, derived and
                           unverified numbers)
    "checkfail"         -> the same report, but the fact-checker "fails" (fact_check.ok = false)
    "timeout"           -> 1 step, then a Gemini timeout error (502)
    "limit"             -> the daily Gemini limit is reached at once (429)

Image Investigation (POST /api/image/analyze): pick a scenario with words in the FILE NAME:
    (normal name)       -> full result: AI interpretation (confidence capped), 2 SIMBAD lookups
                           (one found on the "mirror", one not found), 4 NASA images
    "unknown"           -> needs_user_input: Gemini asks for the name (send object_name to continue)
    "timeout"           -> Gemini timeout (502)        "limit" -> daily limit (429)
    not .jpg/.jpeg/.png -> unsupported_file (400)
    The same file bytes + the same object name a second time -> "cached": true (like the real cache).
    "realfull" / "realnull" / "realerr" / "realempty" -> FAKE responses in the REAL shape with odd edge cases
                           (missing NASA dates, null SIMBAD parts, 160 distances...): see fixtures_real_shape.py
"""

if __name__ != "__main__":
    raise ImportError("fake_agent_server.py is a UI test tool (FAKE DATA). Run it as a script; never import it.")

import asyncio
import copy
import hashlib
import json
import os
import sys
import uuid
from pathlib import Path

import uvicorn
from fastapi import FastAPI, File, Form, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response, StreamingResponse
from pydantic import BaseModel

# The REAL fact-checker (plain Python, no Gemini), so fact_check has exactly its structure.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import fact_checker  # noqa: E402

PORT = 8001
STEP_DELAY = 0.9  # seconds between events, so you can watch the steps appear
FAKE_URL = "https://example.invalid/FAKE-UI-TEST-ONLY"
FAKE_SOURCE = {"name": "FAKE SOURCE (UI test only)", "url": FAKE_URL, "retrieved_at": "2000-01-01T00:00:00+00:00"}

app = FastAPI(title="FAKE AstroLens agent (UI test only)")
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1):\d+",
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

next_call = {}  # FAKE session id -> next call number (so follow-ups continue call_4, call_5...)


class Question(BaseModel):
    question: str
    session_id: str | None = None


def sse(kind: str, data: dict) -> str:
    return f"event: {kind}\ndata: {json.dumps(data)}\n\n"


@app.get("/api/health")
def health():
    return {"status": "ok", "fake": "FAKE DATA, UI TEST ONLY"}


@app.get("/api/status")
def status():
    return {"gemini": {"calls_left_today": 12, "daily_budget": 15, "calls_used_today": 3}, "fake": True}


def fake_steps(first: int) -> list[dict]:
    ids = [f"call_{first + n}" for n in range(3)]
    return [
        {"id": ids[0], "tool": "search_exoplanets", "arguments": {"min_radius": 0.8, "max_radius": 1.2, "limit": 3},
         "result_summary": "FAKE: 3 planets found (3 shown).", "duration_ms": 1840, "error": False, "ok": True},
        {"id": ids[1], "tool": "get_exoplanet_details", "arguments": {"name": "FAKE-PLANET-1 b"},
         "result_summary": "FAKE: FAKE-PLANET-1 b: radius 1.02 R_earth, period 4.1 days.", "duration_ms": 950,
         "error": False, "ok": True},
        {"id": ids[2], "tool": "search_exoplanets", "arguments": {"min_radius": 5, "max_radius": 1},
         "result_summary": "Invalid input: min_radius (5.0) is bigger than max_radius (1.0)", "duration_ms": 2,
         "error": True, "ok": False},
    ]


def fake_planet(name, radius, period, mass, basis, provenance, eqt, err=(0.05, -0.04)):
    """FAKE planet row with the same columns as the real exoplanet tools."""
    return {"pl_name": name, "hostname": name.rsplit(" ", 1)[0].replace("PLANET", "STAR"),
            "pl_rade": radius, "pl_radeerr1": err[0] if radius is not None else None,
            "pl_radeerr2": err[1] if radius is not None else None,
            "pl_bmasse": mass, "pl_bmasseerr1": 0.2 if mass is not None and provenance == "Mass" else None,
            "pl_bmasseerr2": -0.18 if mass is not None and provenance == "Mass" else None,
            "pl_bmassprov": provenance, "mass_basis": basis, "pl_orbper": period, "pl_eqt": eqt,
            "pl_insol": None, "st_teff": 3400, "st_rad": 0.3, "sy_dist": 40.5, "disc_year": 2019,
            "discoverymethod": "Transit", "ra": 10.0, "dec": -20.0, "st_spectype": None}


def fake_report(question: str, session_id: str, steps: list[dict], checker_fails: bool = False) -> dict:
    ok_ids = [s["id"] for s in steps if s["ok"]]
    planets = [
        fake_planet("FAKE-PLANET-1 b", 1.02, 4.1, 1.1, "measured mass", "Mass", 288),
        fake_planet("FAKE-PLANET-2 c", 0.87, 12.35, None, None, None, None),
        fake_planet("FAKE-PLANET-3 d", 1.31, None, 2.4,
                    "estimated from a mass-radius relation, not directly measured", "M-R relationship", 412),
    ]
    report = {
        "title": "FAKE REPORT (UI test only)",
        "summary": ("FAKE DATA: this report is made up to test the page layout. FAKE-PLANET-1 b has a radius of "
                    "1.02 Earth radii (+0.05 / -0.04) and orbits in 4.1 days."),
        "findings": [
            {"statement": "FAKE: FAKE-PLANET-1 b has a radius of 1.02 Earth radii.", "kind": "retrieved",
             "evidence": [ok_ids[1]]},
            {"statement": "FAKE: 3 planets matched the radius filter.", "kind": "retrieved", "evidence": [ok_ids[0]]},
            # planted wrong number (UNVERIFIED): the FAKE row says 12.35 days
            {"statement": "FAKE: FAKE-PLANET-2 c orbits its star in 9.8 days.", "kind": "retrieved",
             "evidence": [ok_ids[0]]},
            # a number that belongs to another planet (UNVERIFIED, the note says which)
            {"statement": "FAKE: FAKE-PLANET-3 d has a radius of 0.87 Earth radii.", "kind": "retrieved",
             "evidence": [ok_ids[0]]},
            # a unit the archive never uses (UNVERIFIED: light-years, the data gives parsecs)
            {"statement": "FAKE: FAKE-PLANET-1 b is about 132 light-years away.", "kind": "retrieved",
             "evidence": [ok_ids[1]]},
            {"statement": "FAKE: its short period suggests it orbits close to its star.", "kind": "interpretation",
             "evidence": [ok_ids[1]]},
        ],
        "comparison_notes": [
            # DERIVED: 1.31 / 0.87 and 1.02 - 0.87
            # DERIVED 1.51, then an UNVERIFIED period (FAKE-PLANET-3 d has no period in the FAKE data)
            "FAKE: FAKE-PLANET-3 d is 1.51 times larger than FAKE-PLANET-2 c and orbits in 30 days.",
            "FAKE: FAKE-PLANET-1 b is 0.15 Earth radii larger than FAKE-PLANET-2 c, which is smaller than "
            "the stated uncertainties allow us to rank clearly.",
        ],
        "missing_data": ["FAKE: mass of FAKE-PLANET-2 c is not in the source.",
                         "FAKE: orbital period of FAKE-PLANET-3 d is not in the source."],
        "limitations": ["FAKE: this is test data only."],
        "suggested_follow_ups": ["FAKE follow-up: what is its host star?", "FAKE follow-up: compare all three"],
    }
    retrieved = {
        ok_ids[0]: {"tool": "search_exoplanets", "arguments": steps[0]["arguments"],
                    "result": {"planets": copy.deepcopy(planets), "count": 3, "total_matches": 3}, "source": FAKE_SOURCE},
        ok_ids[1]: {"tool": "get_exoplanet_details", "arguments": steps[1]["arguments"],
                    "result": {"found": True, "planet": copy.deepcopy(planets[0])}, "source": FAKE_SOURCE},
    }
    notes = ["FAKE note: a link that was not in the tool results was removed.",
             "FAKE note: Comparison notes: retrieved planets not mentioned in the ranking: FAKE-PLANET-9 z "
             "(their radius is as close to 1.0 Earth radius as the ranked planets, or closer), so the ranking "
             "or tie described there may be incomplete."]
    if checker_fails:  # the REAL failure path: a broken input makes the checker raise inside safe_fact_check
        fact_check, note = fact_checker.safe_fact_check({**report, "findings": 5}, retrieved)
    else:
        fact_check, note = fact_checker.safe_fact_check(report, retrieved)
    if note:
        notes.append(note)
    return {
        "session_id": session_id,
        "question": question,
        "steps": steps,
        "report": report,
        "retrieved_data": retrieved,
        "fact_check": fact_check,
        "notes": notes,
        "gemini_calls_used": 4,
        "tool_calls_used": 3,
        "model": "FAKE-MODEL",
    }


@app.post("/api/agent/stream")
async def stream(body: Question):
    session_id = body.session_id or uuid.uuid4().hex
    first = next_call.get(session_id, 1)
    text = body.question.lower()

    async def events():
        yield sse("start", {"session_id": session_id, "question": body.question, "follow_up": bool(body.session_id)})
        yield sse("status", {"stage": "Gemini call 1 (research)"})
        await asyncio.sleep(STEP_DELAY)

        if "limit" in text:
            yield sse("error", {"error": "gemini_daily_limit", "status": 429, "steps": [], "retrieved_data": {},
                                "notes": [], "failed_stage": "Gemini call 1 (research)",
                                "message": "FAKE: Gemini's daily free limit for this key is reached."})
            yield sse("done", {})
            return

        steps = fake_steps(first)
        count = 1 if "timeout" in text else 3
        for step in steps[:count]:
            yield sse("step_started", {"id": step["id"], "tool": step["tool"], "arguments": step["arguments"]})
            await asyncio.sleep(STEP_DELAY)
            yield sse("step", step)
        next_call[session_id] = first + count
        yield sse("status", {"stage": "Gemini call 2 (research)"})
        await asyncio.sleep(STEP_DELAY)

        if "timeout" in text:
            yield sse("error", {"error": "gemini_unavailable", "status": 502, "steps": steps[:1], "retrieved_data": {},
                                "notes": [], "failed_stage": "Gemini call 2 (research)",
                                "message": "FAKE: Gemini did not answer within 90 seconds (ReadTimeout). "
                                           "Please try again in a minute."})
        else:
            yield sse("status", {"stage": "Gemini call 3 (report)"})
            await asyncio.sleep(STEP_DELAY)
            yield sse("report", fake_report(body.question, session_id, steps, checker_fails="checkfail" in text))
        yield sse("done", {})

    return StreamingResponse(events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})


# ======================================================================
# FAKE image analysis (same JSON shape as the real POST /api/image/analyze in main.py)
# ======================================================================

IMAGE_DELAY = float(os.environ.get("FAKE_IMAGE_DELAY", "2.5"))  # seconds (set FAKE_IMAGE_DELAY to mimic the slow real backend)
fake_image_cache = {}  # sha256(bytes + name) -> time of the first fake analysis


@app.get("/fake-thumb/{number}.svg")
def fake_thumb(number: int):
    """A grey square saying FAKE, used as the fake NASA thumbnails."""
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300">'
        f'<rect width="300" height="300" fill="#{(20 + number * 9):02x}{(20 + number * 9):02x}{(24 + number * 9):02x}"/>'
        '<text x="150" y="140" fill="#888" font-family="monospace" font-size="34" text-anchor="middle">FAKE</text>'
        f'<text x="150" y="180" fill="#666" font-family="monospace" font-size="16" text-anchor="middle">thumbnail {number}</text>'
        "</svg>"
    )
    return Response(svg, media_type="image/svg+xml")


def fake_simbad_found(name: str) -> dict:
    return {
        "found": True, "name": "FAKE-OBJECT 1", "query_name": name,
        "object_type": {"code": "G", "label": "FAKE: Galaxy"},
        "ra_deg": 10.6847, "dec_deg": 41.2687,
        "magnitudes": [
            {"band": "B", "magnitude": 4.36, "error": 0.02, "reference": "FAKE-REF-1"},
            {"band": "V", "magnitude": 3.44, "error": None, "reference": "FAKE-REF-2"},
        ],
        "distances": [
            {"value": 761, "unit": "kpc", "plus_error": 11, "minus_error": -11, "method": None, "reference": "FAKE-REF-3"},
            {"value": 0.77, "unit": "Mpc", "plus_error": None, "minus_error": None, "method": "FAKE-method-a", "reference": "FAKE-REF-4"},
            {"value": 0.82, "unit": "Mpc", "plus_error": None, "minus_error": None, "method": "FAKE-method-b", "reference": "FAKE-REF-5"},
        ],
        "distance_count": 3, "warnings": [], "cached": False, "first_fetched_at": "2000-01-01T00:00:00+00:00",
        "source": {
            "name": "FAKE SIMBAD (UI test only)", "server": FAKE_URL, "is_mirror": True,
            "url": FAKE_URL, "retrieved_at": "2000-01-01T00:00:00+00:00",
            "data_note": "FAKE: data from a pretend mirror, to show how the mirror note looks.",
            "servers_failed": [],
        },
    }


@app.post("/api/image/analyze")
async def fake_image_analyze(file: UploadFile = File(...), object_name: str | None = Form(None)):
    filename = (file.filename or "").lower()
    data = await file.read()
    name = " ".join((object_name or "").split()) or None
    if not filename.endswith((".jpg", ".jpeg", ".png")):
        return JSONResponse(status_code=400, content={"error": "unsupported_file",
                                                      "message": "FAKE: Only JPG, JPEG or PNG images are accepted."})
    await asyncio.sleep(IMAGE_DELAY)
    if "limit" in filename:
        return JSONResponse(status_code=429, content={"error": "gemini_daily_limit",
                                                      "message": "FAKE: Gemini's daily free limit has been reached."})
    if "timeout" in filename:
        return JSONResponse(status_code=502, content={"error": "gemini_unavailable",
                                                      "message": "FAKE: Gemini did not answer within 90 seconds "
                                                                 "(ReadTimeout). Please try again in a minute."})

    key = hashlib.sha256(data + b"\0" + (name or "").lower().encode()).hexdigest()
    cached = key in fake_image_cache
    for case in ("realfull", "realnull", "realerr", "realempty"):
        if case in filename:  # FAKE responses in the REAL shape (see fixtures_real_shape.py)
            import fixtures_real_shape
            fake_image_cache.setdefault(key, "2000-01-01T00:00:00+00:00")
            return fixtures_real_shape.build(case, file.filename, len(data), name, cached)
    analysed_at = fake_image_cache.setdefault(key, "2000-01-01T00:00:00+00:00" if not cached else fake_image_cache[key])
    unknown = "unknown" in filename and not name

    candidates = [] if unknown else list(dict.fromkeys(([name] if name else []) + ["FAKE-OBJECT 1", "FAKE-NOT-IN-SIMBAD"]))
    simbad = [] if unknown else [
        fake_simbad_found(candidates[0]),
        {"found": False, "error": "not_found", "query_name": "FAKE-NOT-IN-SIMBAD",
         "message": "FAKE: SIMBAD has no object named 'FAKE-NOT-IN-SIMBAD'.", "servers_failed": []},
    ]
    notes = ["FAKE note: Gemini said 'high'; lowered to 'medium' because catalog IDs cannot be confirmed from an image."]
    if cached:
        notes.insert(0, f"FAKE: The AI interpretation is a saved result from an earlier analysis of this same image "
                        f"(made at {analysed_at}). No new Gemini call was made.")
    if unknown:
        notes.append("FAKE: No candidate object name was found, so the user is asked for the name or image source.")
    return {
        "cached": cached,
        "ai_interpretation": {
            "visible_features": ["FAKE: bright oval core", "FAKE: dust lanes"],
            "possible_categories": ["FAKE: spiral galaxy"],
            "possible_object_names": candidates,
            "confidence": "low" if unknown else "medium",
            "search_clues": ["FAKE spiral galaxy"],
            "limitations": ["FAKE: distance cannot be measured from one image."],
            "needs_user_input": unknown,
            "question_for_user": "FAKE: Do you know the object's name, or where the image comes from?" if unknown else None,
            "confidence_from_gemini": "low" if unknown else "high",
            "model": "FAKE-MODEL", "cached": cached, "analysed_at": analysed_at,
        },
        "retrieved_facts": {
            "simbad": simbad,
            "nasa_images": {
                "query": candidates[0] if candidates else "FAKE spiral galaxy",
                "images": [
                    {"nasa_id": f"FAKE-{n}", "title": f"FAKE NASA image title {n}", "description": "FAKE",
                     "date_created": f"200{n}-01-01T00:00:00Z",
                     "image_url": f"http://127.0.0.1:{PORT}/fake-thumb/{n}.svg",
                     "nasa_page_url": f"{FAKE_URL}/nasa-page-{n}"}
                    for n in range(1, 5)
                ],
                "count": 4, "queries_tried": [candidates[0] if candidates else "FAKE spiral galaxy"],
                "source": {"name": "FAKE NASA Image Library (UI test only)", "url": FAKE_URL,
                           "retrieved_at": "2000-01-01T00:00:00+00:00"},
            },
        },
        "notes": notes + ["FAKE: The uploaded image was analysed in memory and was not saved."],
        "limitations": [
            "FAKE: Retrieved NASA images are related search results, not verified to show the same object.",
            "FAKE: The AI interpretation is based on how the image looks. It is not a measurement.",
        ],
        "input": {"filename": file.filename, "detected_type": "image/jpeg", "size_bytes": len(data),
                  "object_name_from_user": name, "used_own_gemini_key": False},
    }


@app.get("/api/exoplanets/search")
def exoplanets_search():
    """FAKE search results for the Space Explorer page (UI test only): made-up planets, all named FAKE.
    Any filter values are ignored; the same FAKE rows come back every time."""
    from tools.exoplanets import UNITS  # column units only (no network)

    planets = [
        fake_planet("FAKE-PLANET-1 b", 1.02, 4.1, 1.1, "measured mass", "Mass", 288),
        fake_planet("FAKE-PLANET-2 c", 0.87, 12.35, None, None, None, None),
        fake_planet("FAKE-PLANET-3 d", 1.31, None, 2.4, "estimated from radius", "Mass (estimated)", 410),
        fake_planet("FAKE-PLANET-4 e", 2.6, 31.0, 7.9, "measured mass", "Mass", 350),
        # long names (with and without spaces) to test wrapping
        fake_planet("FAKE-PLANET-WITH-A-VERY-LONG-CATALOGUE-DESIGNATION-0001 b", 11.2, 3.5, 317.8,
                    "minimum mass (M sin i), measured", "Msini", 1450),
        fake_planet("FAKE PLANET with an unusually long multi word test name 2 c", 0.62, 0.74, None, None, None, None),
    ]
    # many rows: FAKE-PLANET-ROW-05 ... 30 (made-up values, UI test only)
    for i in range(5, 31):
        planets.append(fake_planet(f"FAKE-PLANET-ROW-{i:02d} b", round(0.5 + (i * 0.37) % 6, 2), round(1.3 ** i, 3),
                                   round(1 + (i * 1.7) % 40, 2) if i % 4 else None,
                                   "estimated from radius" if i % 3 == 0 else "measured mass",
                                   "Mass (estimated)" if i % 3 == 0 else "Mass", 200 + i * 31 if i % 5 else None))
    return {"planets": planets, "count": len(planets), "total_matches": len(planets), "sort_by": "pl_name",
            "sort_note": "FAKE DATA, UI TEST ONLY: these planets are made up.", "units": UNITS, "source": FAKE_SOURCE}


print("FAKE DATA, UI TEST ONLY: fake agent server on http://127.0.0.1:%d (Ctrl+C to stop)" % PORT)
uvicorn.run(app, host="127.0.0.1", port=PORT)
