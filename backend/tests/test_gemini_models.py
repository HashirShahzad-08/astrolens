"""
Check which Gemini models our API key can use.

What it does:
  1. Loads GEMINI_API_KEY from backend/.env (the key is never printed).
  2. Creates a google-genai client.
  3. Lists every model that supports "generateContent" (= can write text).

Run from the project root:
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_gemini_models.py
"""

from pathlib import Path

from dotenv import load_dotenv
from google import genai

# backend/.env sits one folder above this tests/ folder.
ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(ENV_PATH)

# genai.Client() automatically reads GEMINI_API_KEY from the environment.
client = genai.Client()

print("Models that support generateContent:")
for model in client.models.list():
    # Each model lists the actions it supports, e.g. "generateContent".
    actions = model.supported_actions or []
    if "generateContent" in actions:
        print(" ", model.name)
