# AstroLens — Autonomous AI Space Scientist

Hackathon project, category "Best Use of Google Gemini API". 7-day deadline. Two students; the main developer is a beginner, so keep code simple, well-commented, and explainable to judges.

## What AstroLens is
An AI research assistant for astronomy. Gemini understands the question or image, CHOOSES research tools via real function calling, the backend runs those tools against real NASA/astronomy databases, Python does all numerical filtering/comparison, and Gemini writes a structured report that clearly separates RETRIEVED FACTS from AI INTERPRETATION, with sources.

## Three core workflows
A. Image Investigation: upload JPG/PNG -> preview -> Gemini Vision returns JSON (visible features, possible object categories, search clues, confidence) -> if not confident, ask user for object name/source -> look up object (SIMBAD + NASA Images) -> report with identification confidence, features, background, verified numbers, sources, and "what cannot be concluded from this image". Never claim a NASA image is the same object unless reliably matched.
B. Space Explorer: search/filter exoplanets from the NASA Exoplanet Archive (planet name, radius, mass, orbital period, host star, stellar temp, equilibrium temp, etc.). Python filters/compares. Table + Recharts charts. Missing values shown as "unavailable".
C. AI Scientist: natural-language question -> Gemini function-calling loop (max ~6 tool calls) -> show each tool call and its real result in the UI -> structured JSON report -> follow-up questions in the same session.

## Extra features (part of the MVP)
1. Report Fact-Checker: after Gemini writes a report, a deterministic Python function compares every number in the report to the actual tool results. Mark each value "verified" (matches retrieved data, show its source) or "unverified" (not found in retrieved data). Show badges in the UI.
2. SIMBAD lookup: implement get_astronomical_object_information() using the SIMBAD TAP service (https://simbad.cds.unistra.fr/simbad/sim-tap/sync, no API key). Return object type, coordinates (RA/Dec), and available measurements, with the SIMBAD URL as source.
3. Compare-to-Earth card: for an exoplanet, compute simple Earth comparisons in Python (radius in Earth radii, surface gravity = mass/radius^2 in Earth units ONLY if both mass and radius exist, etc.). Show "unavailable" when inputs are missing. Never call a planet "habitable" or "supports life".
4. Sky Position Viewer: embed Aladin Lite (free JS widget from CDS) in the frontend, centered on the object's RA/Dec from SIMBAD or the Exoplanet Archive.
5. Export Report: download the research report as Markdown (and PDF if easy), including sources and limitations.

## Data sources (real data only)
- NASA Exoplanet Archive TAP: https://exoplanetarchive.ipac.caltech.edu/TAP/sync (table pscomppars, format=json)
- NASA Image and Video Library: https://images-api.nasa.gov/search
- NASA APOD: https://api.nasa.gov/planetary/apod (check it works before relying on it)
- SIMBAD TAP (see above)
Keep for every result: source name, source URL, object name/ID, measurement fields, observation/publication date if available.

## Gemini
- Official Python SDK: google-genai (from google import genai).
- Do NOT hardcode a model name. Read it from GEMINI_MODEL in .env. Use client.models.list() to find a current Flash model.
- Use: vision, function calling (model chooses tools; backend executes and returns real results), structured JSON output via Pydantic schemas, multi-turn chat.
- Gemini must never invent measurements or URLs. Tools are fixed Python functions with parameters; Gemini does NOT write SQL/ADQL.

## Tech stack
Frontend: React + Vite + Tailwind CSS + Recharts + lucide-react. Dark navy/black scientific theme, subtle stars, clean dashboard.
Backend: Python + FastAPI + httpx + Pydantic + python-dotenv.
No database, no authentication, no extra services.

## Folder structure
astrolens/
  backend/
    main.py            (FastAPI routes)
    gemini_client.py   (Gemini setup)
    agent.py           (function-calling loop)
    schemas.py         (Pydantic report models)
    fact_checker.py    (feature 1)
    tools/ exoplanets.py, nasa_images.py, apod.py, simbad.py, earth_compare.py
    tests/             (small API check scripts)
    .env               (GEMINI_API_KEY, GEMINI_MODEL, NASA_API_KEY — never commit)
    requirements.txt
  frontend/
    src/pages/ Home, ImageInvestigation, SpaceExplorer, AIScientist, Report
  .gitignore (must include .env, node_modules, .venv)

## Pages
Home/Dashboard, Image Investigation, Space Explorer, AI Scientist, Research Report (object details, measurements with sources, charts, Earth card, sky viewer, fact-check badges, limitations, export button).

## 7-day plan
Day 1: Verify all APIs (Exoplanet TAP, NASA Images, APOD, SIMBAD) + minimal Gemini text, vision, and function-call test. Teammate: React + Tailwind setup and page routing.
Day 2: Exoplanet tool + FastAPI routes + Space Explorer table.
Day 3: Image upload + Gemini Vision + NASA images + SIMBAD tool.
Day 4: Agent loop with real function calling + AI Scientist chat UI showing tool steps.
Day 5: Structured report + sources + follow-ups + Fact-Checker.
Day 6: Compare-to-Earth card, Aladin Lite viewer, Export, charts, error handling, cached fallback (clearly labelled "cached", never shown as live).
Day 7: Polish, README, demo rehearsal, backup demo video.

## Rules for working on this project
- Work in small stages. After each stage: explain what you built and why in simple words, run it or test it, fix errors before moving on.
- Do NOT generate large amounts of untested code. Do NOT build features from future days unless asked.
- Never use fake API responses as real data. If an API fails, say so clearly and use a labelled fallback.
- Never expose API keys in frontend code or commit them.
- Do not replace working functionality just to improve appearance.
- Keep deterministic calculations in Python. Gemini interprets evidence; it does not create it.
- The user is a beginner: explain things simply and practically.
