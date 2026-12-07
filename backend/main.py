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
from tools.nasa_images import InvalidImageQueryError, NasaImagesError, search_nasa_images
from tools.simbad import get_object_info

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


@app.exception_handler(NasaImagesError)
def images_error(request: Request, error: NasaImagesError):
    return JSONResponse(status_code=502, content={"error": "nasa_images_unavailable", "message": str(error)})


@app.exception_handler(InvalidInputError)
@app.exception_handler(InvalidImageQueryError)
def invalid_input(request: Request, error: ValueError):
    return JSONResponse(status_code=400, content={"error": "invalid_input", "message": str(error)})


# The SIMBAD tool returns error results (instead of raising); map them to HTTP codes.
SIMBAD_ERROR_STATUS = {"invalid_input": 400, "not_found": 404, "simbad_unavailable": 502}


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
