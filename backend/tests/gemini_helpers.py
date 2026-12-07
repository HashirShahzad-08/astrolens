"""
Shared helpers for the Gemini test scripts.

- Loads backend/.env (GEMINI_API_KEY, GEMINI_MODEL). The key is never printed.
- generate(): calls Gemini, retrying "503 high demand" errors up to 3 times,
  then falling back to the next Flash model the key has access to.
"""

import os
import time
from pathlib import Path

from dotenv import load_dotenv
from google import genai
from google.genai import errors

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

API_KEY = os.environ.get("GEMINI_API_KEY", "")
client = genai.Client()  # reads GEMINI_API_KEY from the environment

RETRIES_PER_MODEL = 3
WAIT_SECONDS = 5


def hide_key(text: str) -> str:
    """Make sure the API key never appears on screen."""
    return text.replace(API_KEY, "***") if API_KEY else text


def candidate_models() -> list[str]:
    """GEMINI_MODEL first, then other stable Flash models (no lite/image/preview), newest first."""
    preferred = os.environ.get("GEMINI_MODEL", "").strip()
    others = []
    for model in client.models.list():
        name = model.name.removeprefix("models/")
        if (
            "flash" in name
            and not any(word in name for word in ("lite", "image", "preview"))
            and "generateContent" in (model.supported_actions or [])
            and name != preferred
        ):
            others.append(name)
    others.sort(reverse=True)  # e.g. 3.8 before 3.7 before 2.5
    return ([preferred] if preferred else []) + others


# Remembers which model worked, so a multi-step conversation stays on one model.
_working_model: str | None = None


def generate(contents, config):
    """Call Gemini with retries + model fallback. Returns (response, model_name)."""
    global _working_model
    models = [_working_model] if _working_model else candidate_models()

    for model_name in models:
        for attempt in range(1, RETRIES_PER_MODEL + 1):
            try:
                response = client.models.generate_content(
                    model=model_name, contents=contents, config=config
                )
                _working_model = model_name
                return response, model_name
            except errors.APIError as error:
                message = hide_key(str(error))[:300]
                if error.code == 503 and attempt < RETRIES_PER_MODEL:
                    print(f"  [{model_name}] 503 high demand, retry {attempt}/{RETRIES_PER_MODEL - 1} in {WAIT_SECONDS}s")
                    time.sleep(WAIT_SECONDS)
                    continue
                print(f"  [{model_name}] FAILED: {message}")
                break  # give up on this model, try the next one

    raise RuntimeError("No Gemini model answered. See the errors above.")
