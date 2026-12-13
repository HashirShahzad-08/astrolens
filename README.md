# AstroLens

An AI research assistant for astronomy that has to show its homework.

**Live demo: https://astrolens-alhy.vercel.app**
It runs on free hosting, so the first load can be slow, and the daily AI quota is limited. Space Explorer uses no AI.

![AstroLens home page: a large Jupiter, the AstroLens title and a question box](docs/screenshots/01-home-hero.png)

## Why I built this

I am a 3rd-semester BS Artificial Intelligence student at NUTECH, and I have been obsessed with space for as long as I can remember. I kept staring at the sky and asking "is that what I think it is?"

AI chatbots are happy to answer that. They answer everything, in the same calm voice, whether they know it or are making it up with great confidence. A planet's radius is not a matter of vibes.

So I wanted an assistant that fetches the data, shows where it came from, and admits when it does not know. My patience for invented exoplanets has a very short orbital period.

## The problem, and who it is for

When you ask an AI about space, facts and confident guessing look exactly the same. AstroLens is for:

- **Students** who need numbers with a source behind them.
- **Space fans** with a photo and a "what on Earth (or not) is this?"
- **Anyone** who has asked an AI about space and wondered whether to believe it.

The solution: the AI chooses what to look up, real catalogues answer, plain code checks, and everything is labelled.

## What it does

### Image Investigation

![Home page section for Image Investigation, with a Hubble image of the galaxy M51](docs/screenshots/02-home-image-section.png)

- Upload a JPG or PNG (up to 8 MB). The AI describes what is visible and suggests what it *could* be.
- It then looks up to two candidate names in SIMBAD and searches NASA's image library for related pictures.
- If it cannot suggest an object, it asks you for the name or the image source.
- Every result lists what cannot be concluded from the picture.

### Space Explorer

![Home page section for Space Explorer, with NASA's 3D model of the James Webb Space Telescope](docs/screenshots/03-home-explorer-section.png)

- Search and filter real planets from the NASA Exoplanet Archive: radius, orbital period, temperature, host star.
- Table, radius versus period chart, and a details panel for each planet.
- Compare 2 to 10 planets. Ratios and rankings are calculated in Python.
- No AI here. Just the archive and arithmetic.

### AI Scientist

![Home page section for AI Scientist, with NASA's 3D model of the International Space Station](docs/screenshots/04-home-scientist-section.png)

- Ask a question. The AI picks from five research tools, and you watch each call and its result live.
- At most 6 tool calls and 8 model requests per question.
- You get a structured report with sources, fact-check marks, limitations and suggested follow-ups.
- Follow-ups reuse what was already retrieved.

### Report page

- Collects the reports from your current browser tab, from both AI workflows.
- Download as Markdown, save as PDF through the browser's print dialog, or copy the summary.

## The honesty rules

- **Real data only.** If a source fails, the app says so instead of filling the hole with fiction.
- **Python does the maths.** Filtering, sorting, comparing and checking.
- **Labels.** Facts from a database are marked RETRIEVED, the model's reasoning is marked AI INTERPRETATION, and missing values show as UNAVAILABLE.
- **Fact-checker.** In AI Scientist reports, the numbers in the summary, findings and comparison notes are compared with the retrieved data. Each is marked **verified** (it matches), **derived** (a ratio or difference of retrieved values) or **unverified** (not found).
- **Code checks on the report.** Links that did not come from a tool are removed. A "retrieved" claim with no tool call behind it is downgraded to interpretation.
- **Humble image guesses.** If the model says "high" confidence and names a catalogue ID (like M 31) that you did not type yourself, code lowers it to "medium".
- **No alien announcements.** The model is instructed never to call a planet habitable or say it supports life.
- **A picture is not proof.** Related NASA images and a SIMBAD match are never presented as confirming what is in your photo.

"Verified" means the number is in the retrieved data, not that the science in the sentence is right.

## How it works

```mermaid
flowchart LR
    U([You]) --> F[React website]
    F -->|search, upload or question| B[FastAPI backend]
    B <-->|image and tool choices| M[AI model]
    B --> E[(NASA Exoplanet Archive)]
    B --> N[(NASA Image Library)]
    B --> S[(SIMBAD or Harvard mirror)]
    B --> C[Fact-checker, plain Python]
    C --> B
    B -->|live steps over SSE, then report| F
```

The website talks only to my FastAPI backend. Through the Gemini API, the model reads images and calls the tools. Those tools are fixed Python functions with checked parameters, so the model never writes database queries. The backend attaches the data tables from the real tool results, checks the report, and streams each step to the browser as Server-Sent Events (SSE). Space Explorer skips the model completely.

## Technology stack

| Part | What I used |
|---|---|
| Backend | Python 3.12, FastAPI 0.165.2, Uvicorn 0.56.0, HTTPX 0.29.0, Pydantic 2.14.4 |
| Frontend | React, Vite, React Router, Tailwind CSS, shadcn/ui styles, Motion, lucide-react |
| AI | Gemini API through the `google-genai` 3.7.0 SDK (vision, function calling, structured output) |
| Data sources | NASA Exoplanet Archive (TAP), NASA Image and Video Library, SIMBAD (TAP) |
| 3D | three.js with NASA's Webb and ISS models |
| Charts | Recharts |
| Hosting | Vercel (one project for the website, one for the backend) |

## Run it locally

You need Git, Python 3.12 or newer, and Node.js 20.19+ or 22.12+.

**Windows (PowerShell), terminal 1: backend**

```powershell
git clone https://github.com/HashirShahzad-08/astrolens.git
cd astrolens
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
copy backend\.env.example backend\.env
```

Open `backend\.env` and add your own API key (free at https://aistudio.google.com/apikey) and a Flash model name in the two `GEMINI_` lines. The other lines can stay empty. **Never commit this file.** Then:

```powershell
cd backend
.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

**Terminal 2: website**

```powershell
cd astrolens\frontend
npm install
npm run dev
```

Open http://localhost:5173. The interactive API docs are at http://127.0.0.1:8000/docs.

**macOS / Linux:** same steps, with `python3`, `cp`, forward slashes, and `backend/.venv/bin/python` in place of `backend\.venv\Scripts\python.exe`.

**Bring your own key (optional):** under **Settings** on the AI Scientist or Image Investigation page, paste your own key. It is used instead of the server's key and does not count against the server's daily budget.

## Run the tests

From the project folder. None of these make a live AI call (the image route's one live check is skipped unless you set `RUN_LIVE_GEMINI=1`).

```powershell
backend\.venv\Scripts\python.exe backend\tests\test_fact_checker.py
backend\.venv\Scripts\python.exe backend\tests\test_agent_offline.py
backend\.venv\Scripts\python.exe backend\tests\test_gemini_offline.py
backend\.venv\Scripts\python.exe backend\tests\test_image_route.py
backend\.venv\Scripts\python.exe backend\tests\test_stateless.py
backend\.venv\Scripts\python.exe backend\tests\test_deploy_safety.py
```

| Suite | What it covers | Passing |
|---|---|---|
| Fact checker | Matching, rounding, wrong numbers, wrong planet, derived values | 59/59 |
| Agent offline | Tool loop, limits, evidence and link rules, follow-ups, live stream | 134/134 |
| AI client offline | Retries, daily budget, image cache | 35/35 |
| Image route | Upload checks and image rules | 11/11 (live part skipped) |
| Stateless | Behaviour when the server's memory is wiped | 15/15 |
| Deploy safety | Allowed websites, rate limits, no keys in responses or logs | 29/29 |

The fake clients and test data exist only inside `backend/tests/`. The app never imports them.

## Deployment

The demo runs as two free Vercel projects, one for `backend` and one for `frontend`.
Step-by-step instructions are in [docs/DEPLOY.md](docs/DEPLOY.md).

## Security and privacy

- The server's key lives only in environment variables. It is never in the frontend or the repository.
- A key you enter yourself stays in that browser tab (sessionStorage). It is sent only in a request header to the backend, which uses it for your request and does not store or log it.
- **Images you upload are sent to Google for analysis. Do not upload private photos.** AstroLens itself does not save the image.
- Rate limits per visitor on the AI routes: 6 a minute and 40 an hour (20 and 200 with your own key). The server key also has a daily budget, 15 calls by default.

## Honest limitations

- **Free-tier quotas are small.** When they run out, AI features wait until tomorrow or need your own key.
- **The hosted backend has a short memory.** A new copy can start at any time, so the "calls left" figure is approximate, rate limits are best-effort, and a follow-up session can expire.
- **SIMBAD can be unavailable.** The app then tries the Harvard mirror, whose data is older (dated 14 Oct 2026 when I checked).
- **Search results are not identification.** A nice matching nebula proves nothing about your nebula.
- **The fact-checker reads nearby words.** It can be fooled, usually into "unverified", and skips numbers written as words.
- **The AI can still be wrong.** The labels and checks make mistakes easier to spot, not impossible.
- **Reports are temporary.** Download them if you want to keep them.
- **It does not replace astronomers.** They have telescopes, training and much better coffee stories.

## Team and contributions

| Name | What they built |
|---|---|
| Syed Ruidar Ali Shah | Author |
| TODO: add teammates and their real contributions before submission | |

## License

[MIT](LICENSE). It covers the code, not NASA's images and models or other third-party material.

## Acknowledgements and credits

- **NASA Exoplanet Archive**, operated by Caltech under contract with NASA under the Exoplanet Exploration Program.
- **NASA Image and Video Library**, and **NASA 3D Resources** for the James Webb and ISS models. Full details in [CREDITS.md](frontend/public/images/CREDITS.md).
- **SIMBAD**, operated at CDS, Strasbourg, France, plus its Harvard mirror.
- **Libraries:** FastAPI, React, Vite, Tailwind CSS, three.js, Motion, Recharts, shadcn/ui. Fonts: Barlow and Geist Mono.
- **Gemini API** (Google) for image reading, tool calling and report writing.
- **Claude Code** (Anthropic), an AI coding assistant, helped write the code, as the commit history shows.

AstroLens is an independent student project and is not affiliated with or endorsed by NASA.
No AWS or Kiro services are used in this project.
