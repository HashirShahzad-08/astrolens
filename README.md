# AstroLens — Autonomous AI Space Scientist

AstroLens is an AI research assistant for astronomy, built for the "Best Use of Google Gemini API" hackathon category. Gemini understands your question or image and **chooses** research tools through real function calling. The backend runs those tools against real NASA and astronomy databases, and Python does all the number crunching. Gemini then writes a report that keeps **retrieved facts** apart from **AI interpretation** and lists its sources.

> Status: work in progress. The backend API (exoplanets, SIMBAD, NASA images, image analysis and the AI Scientist agent) is working; the frontend is being connected to it.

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
| `GEMINI_TIMEOUT_SECONDS` | Optional, default `90`. How long to wait for one Gemini answer. A timeout is not retried (to protect the daily quota); the API answers **502** with the steps gathered so far. |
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
| `GET /api/exoplanets/search` | Filters planets by `min_radius`, `max_radius` (Earth radii), `min_period`, `max_period` (days), `min_eq_temp`, `max_eq_temp` (K), `host_star`, `limit` (1–100), and orders them with `sort_by`: `name` (default), `closest_to_earth_radius`, `shortest_period` or `largest_radius`. All matching planets are sorted first, then the first `limit` are returned (`total_matches` says how many matched). | http://127.0.0.1:8000/api/exoplanets/search?max_radius=1.5&max_period=15&sort_by=closest_to_earth_radius&limit=5 |
| `GET /api/exoplanets/{name}` | Details for one planet (exact name) | http://127.0.0.1:8000/api/exoplanets/TRAPPIST-1%20e |
| `GET /api/exoplanets/compare` | Compares 2–10 planets: size ratio, period ratio, and rank by closeness to 1 Earth radius (exact ties share a rank and are listed in `ties`; equal masses that come from an estimate are flagged in `mass_notes`) | http://127.0.0.1:8000/api/exoplanets/compare?names=TRAPPIST-1%20d,TRAPPIST-1%20e,TRAPPIST-1%20f |
| `GET /api/objects/{name}` | SIMBAD facts for a named object: type, RA/Dec, magnitudes and all published distances | http://127.0.0.1:8000/api/objects/M%2031 |
| `GET /api/images/search` | NASA images for `q` (only relevant ones), `limit` 1–20 | http://127.0.0.1:8000/api/images/search?q=Orion%20Nebula&limit=6 |
| `POST /api/image/analyze` | Upload a JPG/PNG (max 8 MB, form field `file`, optional `object_name`). Gemini describes it, then SIMBAD facts and NASA images are added. AI interpretation and retrieved facts are kept in separate sections. | Use the "Try it out" button on http://127.0.0.1:8000/docs |
| `POST /api/agent/run` | The AI Scientist. JSON body `{"question": "...", "session_id": "..."}` (`session_id` only for a follow-up). Returns `session_id`, `steps`, `report`, `retrieved_data`, `fact_check`, `notes`, `gemini_calls_used`. See below. | Use "Try it out" on http://127.0.0.1:8000/docs |
| `POST /api/agent/stream` | The same AI Scientist run, sent **live** as Server-Sent Events (used by the AI Scientist page). Events in order: `start` (session_id), `status` (which Gemini call), `step_started` and `step` (each tool call: id, tool, arguments, summary, duration, ok), then `report` (the same JSON as `/api/agent/run`) **or** `error` (message, status, steps so far), then `done`. Problems before the run starts (empty question, unknown session) are normal JSON errors (400/404/409). | — |
| `GET /api/agent/session/{id}` | Everything in one session: each question, its steps and report, and all retrieved data. Sessions last 2 hours after their last question. | — |

Missing values come back as `null`, never as a guess. Numbers keep the archive's full precision (no rounding). Planet results also include the mass provenance (`pl_bmassprov`, explained in plain words in `mass_basis`, e.g. "estimated from a mass-radius relation, not directly measured"), radius and mass uncertainties (`pl_radeerr1/2`, `pl_bmasseerr1/2`) and the host star's spectral type (`st_spectype`, often `null`).

> Note: the Exoplanet Archive applies `SELECT TOP n` *before* `ORDER BY` (checked 10 Dec 2026), so a "top 5 sorted" query returns 5 arbitrary planets. AstroLens therefore never uses `TOP`: it fetches all matching rows and sorts them in Python. Every response includes a `source` object that says where the data came from and when it was fetched.

**Bring your own Gemini key (optional):** `POST /api/image/analyze`, `POST /api/agent/run` and `POST /api/agent/stream` accept your own Gemini API key in the `X-Gemini-Key` request header. If you leave it out, the server's `GEMINI_API_KEY` from `backend/.env` is used. Keys are never stored, logged or sent back in responses. Calls made with your own key do not count towards `GEMINI_DAILY_BUDGET`.

**Saving Gemini calls:** the same image (with the same object name) is analysed only once; repeats return the saved result marked `"cached": true` with the original analysis time.

## How the AI Scientist agent works (`backend/agent.py`)

1. **Research.** Gemini gets your question and five research tools: `search_exoplanets`, `get_exoplanet_details`, `compare_exoplanets`, `search_nasa_images` and `get_astronomical_object_information` (SIMBAD). Gemini **chooses** which tools to call and with which arguments (real function calling; nothing is hardcoded). The backend runs each call with the real Python function and sends the real result back. This repeats until Gemini has enough data. Gemini never writes database queries; the tools are fixed functions with checked parameters.
2. **Report.** One more Gemini call writes the report as structured JSON (`AgentReport` in `schemas.py`): title, summary, findings, comparison notes, missing data, limitations and follow-up questions. Each finding is either `retrieved` (with the tool call ids that back it, e.g. `call_2`) or `interpretation`.
3. **Checks in code.** A `retrieved` finding without a valid tool call id becomes `interpretation`. A link that did not come from a tool result is removed. LaTeX is turned into plain words. A mass called "measured" when the archive says it was estimated (or doesn't say) gets the correct wording added; negated wording such as "rather than directly measured", "not measured" or "unmeasured" is not a claim and is left alone. A spectral type (e.g. "M dwarf") stated without a retrieved `st_spectype` is marked as interpretation. Every change is listed in `notes`.

   Gemini is also told to: use "measured" only when the mass provenance supports it, show uncertainties when available, start every unsupported sentence in the summary and comparison notes with "Interpretation:", and use `sort_by="closest_to_earth_radius"` (saying the ranking is limited to the search limit) for "closest to Earth in size" questions.
4. **Data.** The backend attaches `retrieved_data` itself: the actual tool results, grouped by call id, each with its source (name, URL, retrieved time). Gemini never writes these tables.
5. **Fact-check.** `fact_checker.py` (plain Python, no AI) checks every number in the summary, findings and comparison notes against `retrieved_data` and attaches the result as `fact_check`. It never changes the report. See below.

Gemini is also told (rule 12) that when it ranks or ties planets it must say when the differences are smaller than the measurement uncertainties, and never present such a ranking as a clear order; and (rule 13) that a ranking or tie must include every retrieved planet with an equal or better value, or say which ones were left out and why.

**Ranking check (in code):** if the comparison notes rank or tie planets by closeness to 1.0 Earth radius but leave out retrieved planets that are just as close or closer (compared with exact decimals), a note lists them, e.g. "Comparison notes: retrieved planets not mentioned in the ranking: Kepler-1464 c, Kepler-1800 b (...)". The report text is not changed.

Each step in `steps` shows the call id, tool, arguments, a one-line result summary, how long it took and whether it failed. Unknown tools or bad arguments become an error result for Gemini (never a crash, never made-up data).

### Report Fact-Checker (`backend/fact_checker.py`)

For each number in the report the checker works out **who** it is about (the planet or object named just before it in the same sentence, or the one right after its unit, as in "20.35 days **for** Kepler-1417 b") and **what** it is (from the unit after it, such as "Earth radii", "days", "K", "parsecs", or a word before it, such as "period of"; "top 10" or "sample of 10" make it a count, and a signed number right after a value, as in "0.996 Earth radii +0.05 / -0.05", is that value's uncertainty). Then:

| Status | Meaning |
|---|---|
| `verified` | Equals a retrieved value for the same object and quantity, within the precision it is written at (0.92 accepts 0.915–0.925; 6.1 accepts 6.05–6.15), or a number the tools computed themselves (compare ratios, distance from 1 Earth radius, `total_matches`, counts). Also verified: a count equal to how many planets a search returned or asked for (its `limit`), an uncertainty equal to that planet's error field, and a value the sentence calls shared ("identical", "same", "all"...) that 2 or more retrieved planets really have (the note lists them). |
| `derived` | Equals a ratio or difference of two retrieved values of the same quantity (e.g. "1.17 times larger" = 0.920 / 0.788). The two values are shown. |
| `unverified` | Not found for that object and quantity. If it matches a **different** planet or quantity, the note says what it matched instead. Earth's own values ("Earth's orbital period of 365.25 days") stay unverified, with the reason "Earth reference value, not from the retrieved data". |

Not checked (listed as `ignored`, with the reason): call ids (`call_1`), list numbering, numbers inside names (TRAPPIST-**1** e), ordinals, years that match no retrieved discovery year, and Earth's own reference value ("closest to 1 Earth radius"). Numbers written as words are not read. Values in units the data does not use (light-years, hours) are `unverified`, because nothing is converted.

Shape: `fact_check = {ok, summary: {checked, verified, derived, unverified, ignored}, sections: [{section, numbers: [{text, start, end, value, quantity, status, matched: {call_id, planet, field, retrieved_value} or null, note}], ignored}], method}`. It is in `/api/agent/run`, the stream's `report` event, follow-up answers and the session history. If the checker itself fails, the answer still arrives with `fact_check.ok = false` and a note.

On the AI Scientist page the numbers are marked in the text (solid underline = verified, dotted = derived, amber = unverified). The fact-check bar has a "Show N unverified numbers" list (closed at first): each entry shows the number, its sentence and the reason, and clicking it jumps to the number in the report.

Limits: it matches by nearby words, so an unusual sentence can be attributed to the wrong planet (usually it then shows as `unverified` with an explanation). `verified` means only "this number exists in the retrieved data for that planet, quantity or count", not that the science behind a sentence is right. A "shared value" is verified because 2 or more retrieved planets have it; the checker does not check that the planets the sentence means are exactly those. Counts are compared with the number of planets returned, the search `limit` and `total_matches` only.

**Follow-ups:** send the `session_id` back with your next question. Gemini then sees the earlier questions, answers and tool results, may call tools again, and writes a new report. Call ids keep counting (`call_3`, `call_4`...), so earlier data can still be cited. The server keeps the last 20 sessions in memory, each for 2 hours after its last question (they are lost when the server restarts).

**Call budget per question:** at most **6 tool calls** and at most **8 Gemini calls** (retries included; one call is always kept for the report). A typical question uses 3–5 Gemini calls. With the server's key, each one also counts towards `GEMINI_DAILY_BUDGET`. If the budget or Google's daily limit runs out part-way, the API answers **429** with the steps and data gathered so far and a clear message. Other errors: **400** (empty or too-long question), **404** (unknown or expired session), **409** (the session is still answering), **401** (key problem), **502** (Gemini unavailable).

## Data sources

All data is real. If a source fails, the app says so and does not invent data.

- **NASA Exoplanet Archive** (TAP service, table `pscomppars`): https://exoplanetarchive.ipac.caltech.edu/
- **NASA Image and Video Library**: https://images-api.nasa.gov/search
- **SIMBAD** (CDS astronomical object database): the main server (simbad.cds.unistra.fr) was **down on 7 Dec 2026**, so the app falls back to the official **Harvard mirror** (https://simbad.cfa.harvard.edu/simbad/sim-tap/sync). The mirror's data is from **14 Oct 2026**.
- **APOD** (Astronomy Picture of the Day): the new feed at https://science.nasa.gov/wp-json/wp/v2/apod-basic. It needs no key and is more reliable than the old api.nasa.gov endpoint.

## Run the AI Scientist page

1. Start the backend (above), with `GEMINI_API_KEY` and `GEMINI_MODEL` in `backend/.env`.
2. In a second terminal:
   ```powershell
   cd frontend
   npm run dev
   ```
3. Open http://localhost:5173/ai-scientist and ask a question (or type one on Home: it opens this page and runs it).
   Each question uses about 3–5 Gemini calls (at most 8). The page shows how many calls the server key has left today.
   Under **Settings** you can paste your own free Gemini key (https://aistudio.google.com/apikey): it stays in that
   browser tab only (sessionStorage) and is sent to our backend in the `X-Gemini-Key` header.

**Try the page without Gemini (FAKE DATA, UI test only):** `backend/tests/fake_agent_server.py` is a pretend backend
that sends made-up events labelled "FAKE" on port 8001. It is never imported by the app.
```powershell
backend\.venv\Scripts\python.exe backend\tests\fake_agent_server.py
# second terminal:
cd frontend; $env:VITE_API_URL = "http://127.0.0.1:8001"; npm run dev
```
Questions containing "timeout" or "limit" show those error screens; "checkfail" shows a report whose fact-check could not run. A normal question shows a report with every fact-check mark (verified, derived, unverified), computed by the real `fact_checker.py` on the FAKE data. Stop it with Ctrl+C, and close that terminal
(or remove `$env:VITE_API_URL`) before using the real backend again.

## Testing

Test scripts are in `backend/tests/`. Run them from the project root, for example:

```powershell
backend\.venv\Scripts\python.exe backend\tests\test_gemini_offline.py
```

- The Gemini free tier allows only **about 20 requests per day per model**, so tests that call Gemini are **skipped** unless you switch them on with `$env:RUN_LIVE_GEMINI = "1"`.
- Each live Gemini test makes **at most one** Gemini call, except `test_agent_live.py` (up to 8).
- `test_gemini_offline.py` checks the retry rules, the daily budget and the image cache with a clearly labelled fake Gemini client, so it uses no Gemini calls at all.
- `test_agent_offline.py` checks the agent loop, the 6-tool-call limit, unknown tools, the evidence and link rules, budget stops, follow-up sessions, timeouts and the live stream (event order and error events). It uses a fake Gemini client and test fixtures instead of the network, so it needs no internet and no Gemini calls.
- `test_fact_checker.py` checks the Report Fact-Checker with labelled test fixtures: matching values, rounding tolerance, a planted wrong number, a number that belongs to a different planet, derived ratios and differences, ignored call ids, list numbers and years, and the fallback when the checker crashes. Section A7 uses sentences copied from a real run (labelled fixtures) to check that counts ("top 10"), uncertainties ("+0.05 / -0.05"), shared values and "20.35 days for <planet>" are verified, while wrong values, wrong counts and Earth's own values stay unverified. It also runs the agent with a fake Gemini client to check that `fact_check` reaches `/api/agent/run`, the live stream and follow-ups. No internet, no Gemini calls.
- `test_agent_live.py` asks the real agent one question (real Gemini and real NASA data). It uses **up to 8 Gemini calls**, so it only runs with `$env:RUN_LIVE_GEMINI = "1"`.

## Deploy for free on Vercel (two projects, no credit card)

You make **two Vercel projects from the same GitHub repo**: the backend first, then the website.

### Project 1: the backend (FastAPI)
1. On vercel.com choose **Add New > Project**, import this repo, and set **Root Directory** to `backend`. Vercel finds `main.py` (the `app` object) by itself and installs `requirements.txt`. `backend/vercel.json` sets the 300-second limit and leaves out the tests; `backend/.python-version` picks Python 3.12.
2. Under **Environment Variables** add these (tick **Sensitive** for the key):

   | Name | Value |
   |---|---|
   | `GEMINI_API_KEY` | your Gemini key (**Sensitive**) |
   | `GEMINI_MODEL` | the Gemini model name you use locally |
   | `ALLOWED_ORIGINS` | leave empty for now, fill in at step 5 |
   | `GEMINI_DAILY_BUDGET` | `15` |
   | `GEMINI_TIMEOUT_SECONDS` | `90` |
   | `SIMBAD_TIMEOUT_SECONDS` | `90` |
   | `SIMBAD_TAP_URLS` | `https://simbad.cds.unistra.fr/simbad/sim-tap/sync,https://simbad.cfa.harvard.edu/simbad/sim-tap/sync` |
   | `STATE_IS_EPHEMERAL` | `1` |
   | `RATE_LIMIT_PROXY_HOPS` | `1` |
   | optional | `RATE_LIMIT_PER_MINUTE` (6), `RATE_LIMIT_PER_HOUR` (40), `RATE_LIMIT_OWN_KEY_PER_MINUTE` (20), `RATE_LIMIT_OWN_KEY_PER_HOUR` (200) |

3. Click **Deploy**. Then open `https://<backend-project>.vercel.app/api/health`: it must show `{"status":"ok"}`.

### Project 2: the website (Vite)
4. **Add New > Project**, import the same repo, set **Root Directory** to `frontend`, and add one variable: `VITE_API_URL` = the backend address from step 3 (no trailing slash, no key: it is public). Deploy.
5. Go back to Project 1 > Settings > Environment Variables, set `ALLOWED_ORIGINS` to the website address (e.g. `https://astrolens.vercel.app`; several addresses are separated by commas), then **Redeploy** the backend.

### What is different on Vercel
- Vercel can start a **new copy of the backend at any time**, so things kept in memory can disappear: an AI Scientist session ("This session expired. Please ask your question again."), the image-result cache, the speed limit counter, and the "Gemini calls left" number. With `STATE_IS_EPHEMERAL=1` the number is shown as approximate ("~ ... (approx.)"). Nothing crashes; the app just starts fresh.
- If live streaming of the AI Scientist steps does not work on a connection, the page retries once without streaming and shows the finished report with a small note.
- The backend can still wake slowly after being idle; the website shows "Backend is waking up..." and retries by itself.

**Optional: Render** (`render.yaml`) also works but asks for a credit card. Start command: `uvicorn main:app --host 0.0.0.0 --port $PORT`; set the same variables as above (without `STATE_IS_EPHEMERAL`).

## ⚠️ Never commit `backend/.env`

`backend/.env` holds your private API keys. It is listed in `.gitignore`, so Git ignores it. Never force-add it, paste keys into code, or put keys in the frontend. Only `backend/.env.example` (with empty values) belongs in the repository.
