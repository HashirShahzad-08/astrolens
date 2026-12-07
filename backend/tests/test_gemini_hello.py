"""
Send a tiny prompt to Gemini to confirm our key works.

Tries each candidate Flash model in order and stops at the first one
that answers. Errors are printed, but the API key is never printed.

Run from the project root:
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_gemini_hello.py
"""

import os
from pathlib import Path

from dotenv import load_dotenv
from google import genai

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(ENV_PATH)

# Newest stable Flash models first (no preview, lite or image variants).
CANDIDATES = [
    "gemini-3.8-flash",
    "gemini-3.7-flash",
    "gemini-3.6-flash",
    "gemini-3.5-flash",
    "gemini-2.5-flash",
]

client = genai.Client()
api_key = os.environ.get("GEMINI_API_KEY", "")

for model_name in CANDIDATES:
    print(f"Trying {model_name} ...")
    try:
        response = client.models.generate_content(
            model=model_name,
            contents="Say hello in one sentence",
        )
        print(f"  SUCCESS. Gemini replied: {response.text.strip()}")
        print(f"WORKING_MODEL={model_name}")
        break
    except Exception as error:
        # Safety: hide the key in case it ever appears inside an error message.
        message = str(error).replace(api_key, "***") if api_key else str(error)
        print(f"  FAILED: {message[:500]}")
else:
    print("No candidate model worked.")
