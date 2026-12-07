"""
Check which Gemini models our API key can use.

What it does:
  1. Loads GEMINI_API_KEY from backend/.env (the key is never printed).
  2. Creates a google-genai client.
  3. Lists every model that supports "generateContent" (= can write text).

LIVE test: listing models talks to Gemini (it does not use the daily generate
quota), so it also only runs when RUN_LIVE_GEMINI=1.

Run from the project root (PowerShell):
  $env:RUN_LIVE_GEMINI = "1"
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_gemini_models.py
"""

from google import genai

from gemini_helpers import require_live  # also loads backend/.env

require_live()

# genai.Client() automatically reads GEMINI_API_KEY from the environment.
client = genai.Client()

print("Models that support generateContent:")
for model in client.models.list():
    # Each model lists the actions it supports, e.g. "generateContent".
    actions = model.supported_actions or []
    if "generateContent" in actions:
        print(" ", model.name)
