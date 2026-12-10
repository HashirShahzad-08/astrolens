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

Pick a scenario with words in the question:
    (normal question)   -> 3 tool steps (one fails), then a report
    "timeout"           -> 1 step, then a Gemini timeout error (502)
    "limit"             -> the daily Gemini limit is reached at once (429)
"""

if __name__ != "__main__":
    raise ImportError("fake_agent_server.py is a UI test tool (FAKE DATA). Run it as a script; never import it.")

import asyncio
import json
import uuid

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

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


def fake_report(question: str, session_id: str, steps: list[dict]) -> dict:
    ok_ids = [s["id"] for s in steps if s["ok"]]
    return {
        "session_id": session_id,
        "question": question,
        "steps": steps,
        "report": {
            "title": "FAKE REPORT (UI test only)",
            "summary": "FAKE DATA: this report is made up to test the page layout. FAKE-PLANET-1 b is about Earth-sized.",
            "findings": [
                {"statement": "FAKE: FAKE-PLANET-1 b has a radius of 1.02 Earth radii.", "kind": "retrieved",
                 "evidence": [ok_ids[1]]},
                {"statement": "FAKE: 3 planets matched the radius filter.", "kind": "retrieved", "evidence": [ok_ids[0]]},
                {"statement": "FAKE: its short period suggests it orbits close to its star.", "kind": "interpretation",
                 "evidence": [ok_ids[1]]},
            ],
            "comparison_notes": ["FAKE: FAKE-PLANET-1 b is 2% larger than Earth by radius."],
            "missing_data": ["FAKE: mass of FAKE-PLANET-2 c is not in the source."],
            "limitations": ["FAKE: this is test data only."],
            "suggested_follow_ups": ["FAKE follow-up: what is its host star?", "FAKE follow-up: compare all three"],
        },
        "retrieved_data": {
            ok_ids[0]: {"tool": "search_exoplanets", "arguments": steps[0]["arguments"], "result": {}, "source": FAKE_SOURCE},
            ok_ids[1]: {"tool": "get_exoplanet_details", "arguments": steps[1]["arguments"], "result": {}, "source": FAKE_SOURCE},
        },
        "notes": ["FAKE note: a link that was not in the tool results was removed."],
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
            yield sse("report", fake_report(body.question, session_id, steps))
        yield sse("done", {})

    return StreamingResponse(events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})


print("FAKE DATA, UI TEST ONLY: fake agent server on http://127.0.0.1:%d (Ctrl+C to stop)" % PORT)
uvicorn.run(app, host="127.0.0.1", port=PORT)
