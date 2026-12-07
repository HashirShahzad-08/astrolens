# AstroLens — Autonomous AI Space Scientist

AstroLens is an AI research assistant for astronomy, built for the "Best Use of Google Gemini API" hackathon category. Gemini understands your question or image and **chooses** research tools through real function calling. The backend runs those tools against real NASA and astronomy databases, and Python does all the number crunching. Gemini then writes a report that keeps **retrieved facts** apart from **AI interpretation** and lists its sources.

> Status: work in progress. The backend API (exoplanets, SIMBAD, NASA images, image analysis) is working; the frontend is coming next.

## Setup (Windows)

You need **Python 3.10+** and **Git**. You'll also need **Node.js** for the frontend later.

```powershell
# 1. Clone the project
git clone https://github.com/HashirShahzad-08/astrolens.git
cd astrolens

# 2. Create a virtual environment for the backend
python -m venv backend\.venv

# 3. Install the backend packages
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt

# 4. Create your own settings file from the template
copy backend\.env.example backend\.env
```

Then open `backend\.env` and fill in:

| Variable | What to put there |
|---|---|
| `GEMINI_API_KEY` | A free key from https://aistudio.google.com/apikey |
| `GEMINI_MODEL` | A Flash model your key can use, e.g. `gemini-3.6-flash`. To see the list, run `$env:RUN_LIVE_GEMINI = "1"` and then `backend\.venv\Scripts\python.exe backend\tests\test_gemini_models.py`. |
| `GEMINI_DAILY_BUDGET` | Optional, default `15`. Maximum Gemini calls per day made with the server's own key. When it is used up, the API refuses politely instead of calling Gemini. |
| `NASA_API_KEY` | A free key from https://api.nasa.gov |
| `SIMBAD_TAP_URLS`, `SIMBAD_TIMEOUT_SECONDS` | Already filled in. Leave as is. |

## Run the backend

```powershell
cd backend
.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

- API: http://127.0.0.1:8000
- Interactive docs (try every route in the browser): **http://127.0.0.1:8000/docs**

## API routes

| Route | What it does | Example |
|---|---|---|
| `GET /api/health` | Checks the server is running | http://127.0.0.1:8000/api/health |
| `GET /api/status` | Gemini calls used today, the daily budget and calls left (never shows a key) | http://127.0.0.1:8000/api/status |
| `GET /api/exoplanets/search` | Filters planets by `min_radius`, `max_radius` (Earth radii), `min_period`, `max_period` (days), `min_eq_temp`, `max_eq_temp` (K), `host_star`, `limit` (1–100) | http://127.0.0.1:8000/api/exoplanets/search?min_radius=0.8&max_radius=1.5&max_period=20 |
| `GET /api/exoplanets/{name}` | Details for one planet (exact name) | http://127.0.0.1:8000/api/exoplanets/TRAPPIST-1%20e |
| `GET /api/exoplanets/compare` | Compares 2–10 planets: size ratio, period ratio, and rank by closeness to 1 Earth radius | http://127.0.0.1:8000/api/exoplanets/compare?names=TRAPPIST-1%20d,TRAPPIST-1%20e,TRAPPIST-1%20f |
| `GET /api/objects/{name}` | SIMBAD facts for a named object: type, RA/Dec, magnitudes and all published distances | http://127.0.0.1:8000/api/objects/M%2031 |
| `GET /api/images/search` | NASA images for `q` (only relevant ones), `limit` 1–20 | http://127.0.0.1:8000/api/images/search?q=Orion%20Nebula&limit=6 |
| `POST /api/image/analyze` | Upload a JPG/PNG (max 8 MB, form field `file`, optional `object_name`). Gemini describes it, then SIMBAD facts and NASA images are added. AI interpretation and retrieved facts are kept in separate sections. | Use the "Try it out" button on http://127.0.0.1:8000/docs |

Missing values come back as `null`, never as a guess. Every response includes a `source` object that says where the data came from and when it was fetched.

**Bring your own Gemini key (optional):** `POST /api/image/analyze` accepts your own Gemini API key in the `X-Gemini-Key` request header. If you leave it out, the server's `GEMINI_API_KEY` from `backend/.env` is used. Keys are never stored, logged or sent back in responses. Calls made with your own key do not count towards `GEMINI_DAILY_BUDGET`.

**Saving Gemini calls:** the same image (with the same object name) is analysed only once; repeats return the saved result marked `"cached": true` with the original analysis time.

## Data sources

All data is real. If a source fails, the app says so and does not invent data.

- **NASA Exoplanet Archive** (TAP service, table `pscomppars`): https://exoplanetarchive.ipac.caltech.edu/
- **NASA Image and Video Library**: https://images-api.nasa.gov/search
- **SIMBAD** (CDS astronomical object database): the main server (simbad.cds.unistra.fr) was **down on 7 Dec 2026**, so the app falls back to the official **Harvard mirror** (https://simbad.cfa.harvard.edu/simbad/sim-tap/sync). The mirror's data is from **14 Oct 2026**.
- **APOD** (Astronomy Picture of the Day): the new feed at https://science.nasa.gov/wp-json/wp/v2/apod-basic. It needs no key and is more reliable than the old api.nasa.gov endpoint.

## Testing

Test scripts are in `backend/tests/`. Run them from the project root, for example:

```powershell
backend\.venv\Scripts\python.exe backend\tests\test_gemini_offline.py
```

- The Gemini free tier allows only **about 20 requests per day per model**, so tests that call Gemini are **skipped** unless you switch them on with `$env:RUN_LIVE_GEMINI = "1"`.
- Each live Gemini test makes **at most one** Gemini call.
- `test_gemini_offline.py` checks the retry rules, the daily budget and the image cache with a clearly labelled fake Gemini client, so it uses no Gemini calls at all.

## ⚠️ Never commit `backend/.env`

`backend/.env` holds your private API keys. It is listed in `.gitignore`, so Git ignores it. Never force-add it, paste keys into code, or put keys in the frontend. Only `backend/.env.example` (with empty values) belongs in the repository.
