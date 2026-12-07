"""
Check NASA's Astronomy Picture of the Day (APOD) API.

Uses NASA_API_KEY from backend/.env. The key is never printed: it is
removed from any error message before printing.

Run from the project root:
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_apod.py
"""

import os
import time
from pathlib import Path

import httpx
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
api_key = os.environ.get("NASA_API_KEY", "")

APOD_URL = "https://api.nasa.gov/planetary/apod"


def hide_key(text: str) -> str:
    """Replace the API key with *** so it never appears on screen."""
    return text.replace(api_key, "***") if api_key else text


try:
    start = time.perf_counter()
    response = httpx.get(APOD_URL, params={"api_key": api_key}, timeout=30)
    elapsed = time.perf_counter() - start
    print(f"HTTP {response.status_code} in {elapsed:.2f}s")

    # NASA tells us how many requests we have left this hour.
    print("Rate limit remaining:", response.headers.get("X-RateLimit-Remaining", "not reported"))

    if response.status_code != 200:
        print("ERROR body:", hide_key(response.text[:500]))
    else:
        data = response.json()
        print("  title:     ", data.get("title"))
        print("  date:      ", data.get("date"))
        print("  media_type:", data.get("media_type"))
        print("  url:       ", data.get("url"))
except httpx.HTTPError as error:
    print("REQUEST FAILED:", hide_key(f"{type(error).__name__}: {error}"))
