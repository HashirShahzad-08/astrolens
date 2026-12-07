"""
Test Gemini vision with structured JSON output.

1. Downloads a real NASA image (PIA04921, Andromeda Galaxy) to sample_andromeda.jpg.
2. Sends it to Gemini WITHOUT telling it what the object is.
3. Forces the answer into a Pydantic schema (structured JSON output).

LIVE test: exactly ONE Gemini call, only runs when RUN_LIVE_GEMINI=1.

Run from the project root (PowerShell):
  $env:RUN_LIVE_GEMINI = "1"
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_gemini_vision.py
"""

import sys
from pathlib import Path

import httpx
from google.genai import types

from gemini_helpers import generate_once, require_live

require_live()  # LIVE test: exactly ONE Gemini call, only when RUN_LIVE_GEMINI=1

# The schema and the confidence rules now live in backend/schemas.py.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from schemas import ImageAnalysis, apply_rules  # noqa: E402

IMAGE_URL = "https://images-assets.nasa.gov/image/PIA04921/PIA04921~medium.jpg"
IMAGE_PATH = Path(__file__).resolve().parent / "sample_andromeda.jpg"

PROMPT = (
    "You are an astronomy assistant. Describe the visible features. "
    "Do NOT claim to be certain what the object is. Give possible object categories, "
    "your confidence (low/medium/high), search clues, and what cannot be concluded "
    "from the image alone. "
    "Never output 'high' confidence for specific catalog identifications (such as "
    "Messier or NGC numbers) from visual inspection alone. Set confidence to 'medium' "
    "or 'low' and frame specific objects strictly as unverified visual candidates."
)


# Step 1: download the image (only once).
if not IMAGE_PATH.exists():
    print("Downloading", IMAGE_URL)
    response = httpx.get(IMAGE_URL, timeout=30)
    response.raise_for_status()
    IMAGE_PATH.write_bytes(response.content)
print(f"Image: {IMAGE_PATH.name} ({IMAGE_PATH.stat().st_size // 1024} KB)")

# Step 2: send image + instruction, asking for JSON that matches ImageAnalysis.
image_part = types.Part.from_bytes(data=IMAGE_PATH.read_bytes(), mime_type="image/jpeg")
config = types.GenerateContentConfig(
    response_mime_type="application/json",
    response_schema=ImageAnalysis,
)
response, model_name = generate_once([image_part, PROMPT], config)
print("Model used:", model_name)

# Step 3: the SDK turns the JSON into an ImageAnalysis object; then the code rules run.
print("Gemini's raw confidence:", response.parsed.confidence)
result, notes = apply_rules(response.parsed, user_object_name=None)
for note in notes:
    print("NOTE:", note)
print("\nconfidence:", result.confidence)
print("needs_user_input:", result.needs_user_input, "| question:", result.question_for_user)
for field in ("visible_features", "possible_categories", "possible_object_names", "search_clues", "limitations"):
    print(f"\n{field}:")
    for item in getattr(result, field):
        print("  -", item)
