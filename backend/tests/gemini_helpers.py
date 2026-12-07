"""
Shared helpers for the LIVE Gemini test scripts.

The free tier allows only ~20 Gemini calls per model per day, so:
  - No live test calls Gemini unless RUN_LIVE_GEMINI=1 is set.
    PowerShell:  $env:RUN_LIVE_GEMINI = "1"
  - generate_once() makes exactly ONE call: no retries, no other models.
  - The API key is never printed.
"""

import os
import sys
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

API_KEY = os.environ.get("GEMINI_API_KEY", "")
LIVE = os.environ.get("RUN_LIVE_GEMINI") == "1"
SKIP_MESSAGE = "SKIPPED: this test calls Gemini. Set RUN_LIVE_GEMINI=1 to run it (uses 1 of today's free calls)."


def require_live() -> None:
    """Stop the script here (as 'skipped', not failed) unless live Gemini tests are switched on."""
    if not LIVE:
        print(SKIP_MESSAGE)
        sys.exit(0)


def hide_key(text: str) -> str:
    """Make sure the API key never appears on screen."""
    return text.replace(API_KEY, "***") if API_KEY else text


def generate_once(contents, config=None):
    """Exactly ONE Gemini call with GEMINI_MODEL. Returns (response, model_name)."""
    require_live()
    from google import genai  # imported here so offline runs never create a client

    model_name = os.environ.get("GEMINI_MODEL", "").strip()
    if not model_name:
        raise SystemExit("GEMINI_MODEL is missing from backend/.env")
    client = genai.Client()  # reads GEMINI_API_KEY from the environment
    try:
        return client.models.generate_content(model=model_name, contents=contents, config=config), model_name
    except Exception as error:
        raise SystemExit(f"Gemini call failed ({model_name}): {hide_key(str(error))[:400]}")
