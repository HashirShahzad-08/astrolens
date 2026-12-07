"""
AstroLens backend: FastAPI routes.

Start it from the backend/ folder:
  .venv\\Scripts\\python.exe -m uvicorn main:app --reload --port 8000
Then open http://127.0.0.1:8000/docs to try the routes in the browser.
"""

from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from tools.exoplanets import (
    ExoplanetArchiveError,
    InvalidInputError,
    compare_exoplanets,
    get_exoplanet_details,
    search_exoplanets,
)

# Load secrets/settings from backend/.env (keys are never sent to the frontend).
load_dotenv(Path(__file__).resolve().parent / ".env")

app = FastAPI(title="AstroLens API")

# Let the React dev server (Vite, port 5173) call this API from the browser.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET"],
    allow_headers=["*"],
)


# ---------- turn known problems into clear JSON errors (instead of crashes) ----------

@app.exception_handler(ExoplanetArchiveError)
def archive_error(request: Request, error: ExoplanetArchiveError):
    # 502 = "the server we depend on (NASA) failed"
    return JSONResponse(status_code=502, content={"error": "nasa_archive_unavailable", "message": str(error)})


@app.exception_handler(InvalidInputError)
def invalid_input(request: Request, error: InvalidInputError):
    return JSONResponse(status_code=400, content={"error": "invalid_input", "message": str(error)})


# ---------- routes ----------

@app.get("/api/health")
def health():
    return {"status": "ok"}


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
