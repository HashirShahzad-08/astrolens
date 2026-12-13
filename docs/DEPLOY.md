# Deploying AstroLens on Vercel (two projects, no credit card)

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

**Optional: Render** ([`render.yaml`](../render.yaml)) also works but asks for a credit card. Start command: `uvicorn main:app --host 0.0.0.0 --port $PORT`; set the same variables as above (without `STATE_IS_EPHEMERAL`).

Never commit `backend/.env`. Keys belong only in that local file or in the host's secret settings.

[Back to the README](../README.md)
