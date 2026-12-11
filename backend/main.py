"""
AstroLens backend: FastAPI routes.

Start it from the backend/ folder:
  .venv\\Scripts\\python.exe -m uvicorn main:app --reload --port 8000
Then open http://127.0.0.1:8000/docs to try the routes in the browser.
Online (Render): uvicorn main:app --host 0.0.0.0 --port $PORT   (see render.yaml and .env.example)
"""

import copy
import hashlib
import json
import os
import queue
import threading
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Header, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, StreamingResponse
from google.genai import types
from pydantic import BaseModel

from agent import (
    AgentInputError,
    AgentStopped,
    SessionBusyError,
    SessionNotFoundError,
    run_agent,
    session_summary,
    sessions,
)
from gemini_client import (
    GeminiBadRequestError,
    GeminiBudgetError,
    GeminiCallLimitError,
    GeminiDailyLimitError,
    GeminiError,
    GeminiKeyError,
    budget,
    generate,
    server_key_configured,
    state_is_ephemeral,
)
from rate_limit import RateLimitError, client_ip, limiter
from schemas import ImageAnalysis, apply_rules
from tools.exoplanets import (
    ExoplanetArchiveError,
    InvalidInputError,
    compare_exoplanets,
    get_exoplanet_details,
    search_exoplanets,
)
from tools.nasa_images import InvalidImageQueryError, NasaImagesError, search_nasa_images
from tools.simbad import get_object_info

# Load secrets/settings from backend/.env (keys are never sent to the frontend).
load_dotenv(Path(__file__).resolve().parent / ".env")

app = FastAPI(title="AstroLens API")

# Which websites may call this API from a browser (CORS).
#   - Always: the local dev servers (Vite on 5173, `npm run preview` on 4173).
#   - Online: ALLOWED_ORIGINS = your frontend address(es), comma separated, e.g.
#       ALLOWED_ORIGINS=https://astrolens.vercel.app
#     (no trailing slash needed; "*" is ignored on purpose: this API accepts a header that can carry
#     a visitor's own key, so only named websites are allowed.)
# Cookies/credentials are NOT allowed (the API does not use them). The X-Gemini-Key header is allowed
# because the "use my own key" setting sends it.
LOCAL_ORIGINS = [
    "http://localhost:5173", "http://127.0.0.1:5173",
    "http://localhost:4173", "http://127.0.0.1:4173",
]


def allowed_origins() -> list[str]:
    extra = [o.strip().rstrip("/") for o in os.environ.get("ALLOWED_ORIGINS", "").split(",")]
    return list(dict.fromkeys(LOCAL_ORIGINS + [o for o in extra if o and o != "*"]))


app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins(),
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-Gemini-Key"],
)


# ---------- speed limit for the routes that can use Gemini (see rate_limit.py) ----------

def gemini_rate_limit(request: Request, x_gemini_key: str | None = Header(None)):
    """Runs before image analysis and the AI Scientist. Only checks IF a key header exists; never reads it."""
    limiter.check(client_ip(request), own_key=bool((x_gemini_key or "").strip()))


@app.exception_handler(RateLimitError)
def rate_limited(request: Request, error: RateLimitError):
    return JSONResponse(
        status_code=429,
        headers={"Retry-After": str(error.retry_after)},
        content={"error": "rate_limited", "message": error.message, "retry_after_seconds": error.retry_after},
    )


# ---------- turn known problems into clear JSON errors (instead of crashes) ----------

@app.exception_handler(ExoplanetArchiveError)
def archive_error(request: Request, error: ExoplanetArchiveError):
    # 502 = "the server we depend on (NASA) failed"
    return JSONResponse(status_code=502, content={"error": "nasa_archive_unavailable", "message": str(error)})


@app.exception_handler(NasaImagesError)
def images_error(request: Request, error: NasaImagesError):
    return JSONResponse(status_code=502, content={"error": "nasa_images_unavailable", "message": str(error)})


@app.exception_handler(InvalidInputError)
@app.exception_handler(InvalidImageQueryError)
def invalid_input(request: Request, error: ValueError):
    return JSONResponse(status_code=400, content={"error": "invalid_input", "message": str(error)})


# The SIMBAD tool returns error results (instead of raising); map them to HTTP codes.
SIMBAD_ERROR_STATUS = {"invalid_input": 400, "not_found": 404, "simbad_unavailable": 502}


class UploadError(Exception):
    """A problem with the uploaded file or form fields (wrong type, too big...)."""

    def __init__(self, status_code: int, error: str, message: str):
        super().__init__(message)
        self.status_code, self.error, self.message = status_code, error, message


@app.exception_handler(UploadError)
def upload_error(request: Request, error: UploadError):
    return JSONResponse(status_code=error.status_code, content={"error": error.error, "message": error.message})


# Gemini errors never contain a key (see gemini_client.py). Most specific class wins.
@app.exception_handler(GeminiKeyError)
def gemini_key_error(request: Request, error: GeminiKeyError):
    return JSONResponse(status_code=401, content={"error": "gemini_key_problem", "message": str(error)})


@app.exception_handler(GeminiBadRequestError)
def gemini_bad_request(request: Request, error: GeminiBadRequestError):
    return JSONResponse(status_code=400, content={"error": "gemini_rejected_request", "message": str(error)})


@app.exception_handler(GeminiDailyLimitError)
def gemini_daily_limit(request: Request, error: GeminiDailyLimitError):
    # 429 = "too many requests"
    return JSONResponse(status_code=429, content={"error": "gemini_daily_limit", "message": str(error)})


@app.exception_handler(GeminiBudgetError)
def gemini_budget_used_up(request: Request, error: GeminiBudgetError):
    return JSONResponse(status_code=429, content={"error": "gemini_budget_used_up", "message": str(error)})


@app.exception_handler(GeminiCallLimitError)
def gemini_call_limit(request: Request, error: GeminiCallLimitError):
    return JSONResponse(status_code=429, content={"error": "agent_call_limit", "message": str(error)})


@app.exception_handler(GeminiError)
def gemini_error(request: Request, error: GeminiError):
    return JSONResponse(status_code=502, content={"error": "gemini_unavailable", "message": str(error)})


# ---------- routes ----------

@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/status")
def status():
    """How much of today's Gemini budget is used. Never includes any key."""
    return {
        "gemini": budget.status(),
        "gemini_model": os.environ.get("GEMINI_MODEL", "").strip() or None,
        "server_key_configured": server_key_configured(),
        "image_analysis_cache_entries": len(_analysis_cache),
        "agent_sessions": sessions.count(),
        "state_is_ephemeral": state_is_ephemeral(),  # true = counts/sessions/caches are best-effort
    }


@app.get("/api/exoplanets/search")
def exoplanets_search(
    min_radius: float | None = None,
    max_radius: float | None = None,
    min_period: float | None = None,
    max_period: float | None = None,
    max_eq_temp: float | None = None,
    min_eq_temp: float | None = None,
    host_star: str | None = None,
    limit: int = Query(25, ge=1, le=100),
    sort_by: str = Query(
        "name", description="name, closest_to_earth_radius, shortest_period or largest_radius"
    ),
):
    return search_exoplanets(
        min_radius=min_radius,
        max_radius=max_radius,
        min_period=min_period,
        max_period=max_period,
        max_eq_temp=max_eq_temp,
        min_eq_temp=min_eq_temp,
        host_star=host_star,
        limit=limit,
        sort_by=sort_by,
    )


# NOTE: /compare must come BEFORE /{name}, otherwise "compare" would be read as a planet name.
@app.get("/api/exoplanets/compare")
def exoplanets_compare(names: str = Query(..., description="Comma-separated, e.g. TRAPPIST-1 d,TRAPPIST-1 e")):
    return compare_exoplanets(names.split(","))


@app.get("/api/exoplanets/{name}")
def exoplanet_details(name: str):
    result = get_exoplanet_details(name)
    if not result["found"]:
        return JSONResponse(status_code=404, content=result)
    return result


@app.get("/api/objects/{name}")
def object_info(name: str):
    """SIMBAD lookup, e.g. /api/objects/M 31"""
    result = get_object_info(name)
    if not result["found"]:
        return JSONResponse(status_code=SIMBAD_ERROR_STATUS[result["error"]], content=result)
    return result


@app.get("/api/images/search")
def images_search(
    q: str = Query(..., min_length=1, max_length=100, description="e.g. Orion Nebula"),
    limit: int = Query(6, ge=1, le=20),
):
    return search_nasa_images(q, limit)


# ======================================================================
# Image Investigation: POST /api/image/analyze
# ======================================================================

MAX_UPLOAD_BYTES = 8 * 1024 * 1024  # 8 MB
ALLOWED_EXTENSIONS = (".jpg", ".jpeg", ".png")
FACTS_TIME_BUDGET_SECONDS = 45  # how long we wait for SIMBAD + NASA images before answering anyway
MAX_SIMBAD_LOOKUPS = 2
NASA_IMAGES_TO_SHOW = 4

# Runs SIMBAD and NASA image lookups at the same time. If SIMBAD is too slow, we answer
# without it; the lookup keeps running here and fills the SIMBAD cache for next time.
_lookup_pool = ThreadPoolExecutor(max_workers=4)

# Cache of finished Gemini image analyses, so the same image never costs a second call.
# Key = fingerprint (SHA-256 hash) of the image bytes + the object name. The image itself is NOT stored.
MAX_CACHED_ANALYSES = 50
_analysis_cache: dict[str, dict] = {}
_analysis_cache_lock = threading.Lock()

ALWAYS_LIMITATIONS = [
    "Retrieved NASA images are related search results. They are NOT verified to show "
    "the same object as the uploaded image.",
    "The AI interpretation is based on how the image looks. It is not a measurement.",
]


def _detect_image_type(data: bytes) -> str | None:
    """Look at the file's first bytes (its 'signature'), not its name."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    return None


def _read_upload(file: UploadFile) -> tuple[bytes, str]:
    """Check the upload: allowed extension, real JPG/PNG signature, not empty, max 8 MB."""
    filename = (file.filename or "").lower()
    if not filename.endswith(ALLOWED_EXTENSIONS):
        raise UploadError(400, "unsupported_file", "Only JPG, JPEG or PNG images are accepted.")
    data = file.file.read(MAX_UPLOAD_BYTES + 1)  # read one byte more than allowed, to detect "too big"
    if len(data) > MAX_UPLOAD_BYTES:
        raise UploadError(413, "file_too_large", "The image is larger than 8 MB. Please upload a smaller file.")
    if not data:
        raise UploadError(400, "empty_file", "The uploaded file is empty.")
    mime_type = _detect_image_type(data)
    if mime_type is None:
        raise UploadError(
            400, "not_an_image", "This file is not a real JPG or PNG image (its content does not match)."
        )
    return data, mime_type


def _clean_user_key(header_value: str | None) -> str | None:
    """Optional X-Gemini-Key header. Checked for shape only; never echoed back or stored."""
    key = (header_value or "").strip()
    if not key:
        return None
    if len(key) > 200 or not key.isascii() or not key.isprintable() or " " in key:
        raise UploadError(400, "invalid_key_header", "The X-Gemini-Key header does not look like an API key.")
    return key


def _clean_object_name(value: str | None) -> str | None:
    name = " ".join((value or "").split())
    if len(name) > 100:
        raise UploadError(400, "invalid_object_name", "object_name must be at most 100 characters.")
    return name or None


def _vision_prompt(object_name: str | None) -> str:
    prompt = (
        "You are an astronomy assistant looking at an uploaded image. Describe only what is visible. "
        "Do NOT claim to be certain what the object is.\n"
        "Fill in:\n"
        "- visible_features: what can actually be seen.\n"
        "- possible_categories: general kinds of object (e.g. spiral galaxy, emission nebula).\n"
        "- possible_object_names: specific objects this COULD be. Each entry is ONE name or catalog ID "
        "as used in astronomy catalogs (e.g. 'M 31' or 'Andromeda Galaxy', never both in one entry). "
        "Use an empty list if you cannot suggest a specific object.\n"
        "- confidence: low, medium or high.\n"
        "- search_clues: short search phrases for finding related pictures in NASA's image library.\n"
        "- limitations: what cannot be concluded from the image alone.\n"
        "- needs_user_input and question_for_user: if you cannot suggest a specific object, set "
        "needs_user_input to true and ask the user for the object's name or the image's source. "
        "Otherwise set needs_user_input to false and question_for_user to null.\n"
        "Never output 'high' confidence for specific catalog identifications (such as Messier or NGC "
        "numbers) from visual inspection alone. Use 'medium' or 'low' and treat specific objects "
        "strictly as unverified visual candidates.\n"
        "Write plain text only: no LaTeX, MathJax or dollar-sign math. Write units in words, "
        "e.g. 'Earth radii' or 'light-years'."
    )
    if object_name:
        prompt += (
            f"\nThe user says this object is \"{object_name}\". Treat this as the user's claim, not a fact: "
            "say whether the visible features look consistent with it, and include it in possible_object_names."
        )
    return prompt


def _analysis_cache_key(image_bytes: bytes, object_name: str | None) -> str:
    fingerprint = hashlib.sha256(image_bytes)
    fingerprint.update(b"\0" + (object_name or "").lower().encode("utf-8"))
    return fingerprint.hexdigest()


def _analyze_with_gemini(
    image_bytes: bytes, mime_type: str, object_name: str | None, user_key: str | None
) -> tuple[dict, bool]:
    """Gemini Vision + the code rules. Returns (analysis entry, came_from_cache).

    If this exact image (with the same object name) was analysed before, the saved
    result is reused and NO Gemini call is made. The caller marks it as cached.
    """
    cache_key = _analysis_cache_key(image_bytes, object_name)
    with _analysis_cache_lock:
        saved = _analysis_cache.get(cache_key)
    if saved:
        return copy.deepcopy(saved), True

    config = types.GenerateContentConfig(response_mime_type="application/json", response_schema=ImageAnalysis)
    contents = [types.Part.from_bytes(data=image_bytes, mime_type=mime_type), _vision_prompt(object_name)]
    response, model_name = generate(contents, config, user_key=user_key)
    gemini_answer = response.parsed
    if gemini_answer is None:
        raise GeminiError("Gemini's answer did not match the expected format. Please try again.")
    analysis, rule_notes = apply_rules(gemini_answer, object_name)

    entry = {
        "analysis": analysis.model_dump(),
        "rule_notes": rule_notes,
        "confidence_from_gemini": gemini_answer.confidence,
        "model": model_name,
        "analysed_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    with _analysis_cache_lock:
        if len(_analysis_cache) >= MAX_CACHED_ANALYSES:
            _analysis_cache.pop(next(iter(_analysis_cache)))  # forget the oldest one
        _analysis_cache[cache_key] = copy.deepcopy(entry)
    return entry, False


def _unique(items: list[str]) -> list[str]:
    """Remove repeats (ignoring upper/lower case), keep the order."""
    result, seen = [], set()
    for item in items:
        if item and item.lower() not in seen:
            seen.add(item.lower())
            result.append(item)
    return result


def _names_to_look_up(object_name: str | None, candidates: list[str]) -> list[str]:
    """User's name first, then Gemini's candidates; no duplicates; at most 2."""
    return _unique(([object_name] if object_name else []) + candidates)[:MAX_SIMBAD_LOOKUPS]


def _search_images_with_fallback(queries: list[str]) -> dict:
    """Try each search until one finds relevant pictures.

    NASA's search handles some names badly (e.g. "M 31" returns no Andromeda pictures,
    while "Andromeda Galaxy" does), so we try the next name instead of giving up.
    """
    result, tried = None, []
    for query in queries:
        try:
            result = search_nasa_images(query, NASA_IMAGES_TO_SHOW)
        except InvalidImageQueryError:
            continue  # e.g. a clue with no real search words
        tried.append(query)
        if result["images"]:
            break
    if result is None:
        raise InvalidImageQueryError("None of the names or clues had words to search for.")
    result["queries_tried"] = tried
    return result


@app.post("/api/image/analyze", dependencies=[Depends(gemini_rate_limit)])
def image_analyze(
    file: UploadFile = File(..., description="JPG or PNG image, max 8 MB"),
    object_name: str | None = Form(None, description="Optional: the object's name, if you know it"),
    x_gemini_key: str | None = Header(None, description="Optional: your own Gemini API key"),
):
    image_bytes, mime_type = _read_upload(file)
    object_name = _clean_object_name(object_name)
    user_key = _clean_user_key(x_gemini_key)

    # ---- Step 1: Gemini Vision -> ImageAnalysis (structured JSON), or the cached result ----
    entry, from_cache = _analyze_with_gemini(image_bytes, mime_type, object_name, user_key)
    analysis = ImageAnalysis(**entry["analysis"])
    rule_notes = entry["rule_notes"]

    # ---- Step 2: real data (SIMBAD facts + NASA images), at the same time ----
    names = _names_to_look_up(object_name, analysis.possible_object_names)
    # Image searches to try, best first: user's name, Gemini's names, then a search clue.
    image_queries = _unique(
        ([object_name] if object_name else []) + analysis.possible_object_names + analysis.search_clues[:1]
    )[:4]
    simbad_jobs = {name: _lookup_pool.submit(get_object_info, name) for name in names}
    images_job = _lookup_pool.submit(_search_images_with_fallback, image_queries) if image_queries else None
    jobs = list(simbad_jobs.values()) + ([images_job] if images_job else [])
    if jobs:
        wait(jobs, timeout=FACTS_TIME_BUDGET_SECONDS)

    notes = list(rule_notes)
    if from_cache:
        notes.insert(0, f"The AI interpretation is a saved result from an earlier analysis of this same image "
                        f"(made at {entry['analysed_at']}). No new Gemini call was made.")
    limitations = list(ALWAYS_LIMITATIONS)
    if object_name:
        limitations.append(
            f"The object name '{object_name}' was typed by the user and has not been checked against the image."
        )

    simbad_results = []
    found_objects = {}  # SIMBAD main name -> the name we searched for first
    for name, job in simbad_jobs.items():
        if not job.done():
            result = {
                "found": False,
                "error": "simbad_timeout",
                "query_name": name,
                "message": f"SIMBAD did not answer within {FACTS_TIME_BUDGET_SECONDS} seconds. "
                           "The lookup continues in the background; try again shortly for a cached result.",
            }
        else:
            try:
                result = job.result()
            except Exception as error:  # unexpected problem: report it, never invent data
                result = {"found": False, "error": "simbad_failed", "query_name": name,
                          "message": f"SIMBAD lookup failed ({type(error).__name__})."}
        if result["found"] and result["name"] in found_objects:
            # e.g. "Andromeda Galaxy" and "M 31" are the same object: keep one copy only.
            notes.append(
                f"'{name}' is the same SIMBAD object as '{found_objects[result['name']]}' ({result['name']})."
            )
            continue
        simbad_results.append(result)
        if result["found"]:
            found_objects[result["name"]] = name
            limitations.append(
                f"SIMBAD confirms that '{result['name']}' exists and provides its catalog facts, "
                f"but it does NOT verify that the uploaded image shows {result['name']}."
            )
            if result["source"]["is_mirror"]:
                notes.append(result["source"]["data_note"])
        else:
            notes.append(f"SIMBAD lookup for '{name}': {result['message']}")
    if not names:
        notes.append("No object name was given or suggested, so SIMBAD was not searched.")

    if images_job is None:
        nasa_images = None
        notes.append("There was no name or search clue, so NASA images were not searched.")
    elif not images_job.done():
        nasa_images = {"error": "nasa_images_timeout", "message": "NASA Image Library did not answer in time."}
        notes.append(nasa_images["message"])
    else:
        try:
            nasa_images = images_job.result()
            tried = ", ".join(f"'{q}'" for q in nasa_images["queries_tried"])
            if nasa_images["images"]:
                notes.append(f"NASA images were searched for: {tried} (showing results for '{nasa_images['query']}').")
            else:
                notes.append(f"NASA images were searched for: {tried}. No relevant pictures were found.")
        except (NasaImagesError, InvalidImageQueryError) as error:
            nasa_images = {"error": "nasa_images_failed", "message": str(error)}
            notes.append(f"NASA image search failed: {error}")

    notes.append("The uploaded image was analysed in memory and was not saved.")
    notes = list(dict.fromkeys(notes))  # remove repeated notes, keep order

    return {
        "cached": from_cache,  # true = the AI interpretation was reused, not made just now
        "ai_interpretation": {
            **entry["analysis"],
            "confidence_from_gemini": entry["confidence_from_gemini"],
            "model": entry["model"],
            "cached": from_cache,
            "analysed_at": entry["analysed_at"],
        },
        "retrieved_facts": {
            "simbad": simbad_results,
            "nasa_images": nasa_images,
        },
        "notes": notes,
        "limitations": limitations,
        "input": {
            "filename": file.filename,
            "detected_type": mime_type,
            "size_bytes": len(image_bytes),
            "object_name_from_user": object_name,
            "used_own_gemini_key": user_key is not None,
        },
    }


# ======================================================================
# AI Scientist: POST /api/agent/run and GET /api/agent/session/{id}
# ======================================================================

# Which HTTP status and error code each Gemini problem gets (most specific class first).
GEMINI_ERROR_RESPONSES = [
    (GeminiKeyError, 401, "gemini_key_problem"),
    (GeminiBadRequestError, 400, "gemini_rejected_request"),
    (GeminiDailyLimitError, 429, "gemini_daily_limit"),
    (GeminiBudgetError, 429, "gemini_budget_used_up"),
    (GeminiCallLimitError, 429, "agent_call_limit"),
    (GeminiError, 502, "gemini_unavailable"),
]


@app.exception_handler(AgentInputError)
def agent_input_error(request: Request, error: AgentInputError):
    return JSONResponse(status_code=400, content={"error": "invalid_question", "message": str(error)})


@app.exception_handler(SessionNotFoundError)
def agent_session_not_found(request: Request, error: SessionNotFoundError):
    return JSONResponse(status_code=404, content={"error": "session_not_found", "message": str(error)})


@app.exception_handler(SessionBusyError)
def agent_session_busy(request: Request, error: SessionBusyError):
    # 409 = "conflict": wait for the previous answer, then ask again
    return JSONResponse(status_code=409, content={"error": "session_busy", "message": str(error)})


def _stopped_content(error: AgentStopped) -> tuple[int, dict]:
    """HTTP status + body for a stopped run (shared by /api/agent/run and /api/agent/stream)."""
    status_code, code = next(
        ((s, c) for cls, s, c in GEMINI_ERROR_RESPONSES if isinstance(error.cause, cls)),
        (500, "agent_failed"),  # not a Gemini problem: an unexpected error inside the run
    )
    return status_code, {"error": code, "message": error.message, **error.partial}


@app.exception_handler(AgentStopped)
def agent_stopped(request: Request, error: AgentStopped):
    """Gemini stopped the run part-way: clear error + the steps and data gathered so far."""
    status_code, content = _stopped_content(error)
    return JSONResponse(status_code=status_code, content=content)


class AgentQuestion(BaseModel):
    question: str
    session_id: str | None = None  # leave out for a new conversation; send it back for a follow-up


@app.post("/api/agent/run", dependencies=[Depends(gemini_rate_limit)])
def agent_run(
    body: AgentQuestion,
    x_gemini_key: str | None = Header(None, description="Optional: your own Gemini API key"),
):
    """Ask the AI Scientist. Gemini chooses research tools; the backend runs them on real data.

    Returns {session_id, steps, report, retrieved_data, notes, gemini_calls_used, ...}.
    Send session_id back with the next question to ask a follow-up.
    """
    user_key = _clean_user_key(x_gemini_key)
    return run_agent(body.question, session_id=body.session_id, user_key=user_key)


def _sse(kind: str, data: dict) -> str:
    """One Server-Sent Event: an "event:" line, a "data:" line with JSON, then a blank line."""
    return f"event: {kind}\ndata: {json.dumps(data, ensure_ascii=False, default=str)}\n\n"


@app.post("/api/agent/stream", dependencies=[Depends(gemini_rate_limit)])
async def agent_stream(
    body: AgentQuestion,
    x_gemini_key: str | None = Header(None, description="Optional: your own Gemini API key"),
):
    """The same AI Scientist run as /api/agent/run, sent LIVE as Server-Sent Events.

    Events, in order:
      start        {session_id, question, follow_up}
      status       {stage}                          before each Gemini call (optional to show)
      step_started {id, tool, arguments}            a tool call begins
      step         {id, tool, arguments, result_summary, duration_ms, error, ok}   it finished
      report       {...the same JSON as /api/agent/run returns...}
        OR error   {error, message, status, steps, retrieved_data, notes, failed_stage, ...}
      done         {}
    Problems found BEFORE the run starts (empty question, unknown session, session busy,
    bad key header) are normal JSON errors (400/404/409), exactly like /api/agent/run.
    """
    user_key = _clean_user_key(x_gemini_key)
    events: queue.Queue = queue.Queue()

    def work():
        # Runs in its own thread: run_agent is ordinary (blocking) code.
        try:
            result = run_agent(body.question, session_id=body.session_id, user_key=user_key,
                               on_event=lambda kind, data: events.put((kind, data)))
            events.put(("report", result))
        except AgentStopped as stopped:
            status_code, content = _stopped_content(stopped)
            events.put(("error", {**content, "status": status_code}))
        except Exception as error:  # refused before it started (raised before the "start" event)
            events.put(("refused", error))
        events.put(("done", {}))

    threading.Thread(target=work, daemon=True).start()

    # Wait for the first event: either "start" or a refusal (then answer with a normal JSON error).
    first = await run_in_threadpool(events.get)
    if first[0] == "refused":
        raise first[1]  # handled by the exception handlers above (400/404/409)

    def stream():
        kind, data = first
        while True:
            if kind == "refused":  # should not happen after "start", but never send a raw exception
                kind, data = "error", {"error": "agent_failed", "status": 500, "steps": [],
                                       "message": f"The run stopped unexpectedly ({type(data).__name__})."}
            yield _sse(kind, data)
            if kind == "done":
                return
            kind, data = events.get()

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/agent/session/{session_id}")
def agent_session(session_id: str):
    """All questions, steps, reports and retrieved data of one session (kept 2 hours after its last use)."""
    summary = session_summary(session_id)
    if summary is None:
        return JSONResponse(
            status_code=404,
            content={"error": "session_not_found", "message": "This session does not exist or has expired."},
        )
    return summary
