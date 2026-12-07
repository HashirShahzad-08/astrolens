"""
Test Gemini vision with structured JSON output.

1. Downloads a real NASA image (PIA04921, Andromeda Galaxy) to sample_andromeda.jpg.
2. Sends it to Gemini WITHOUT telling it what the object is.
3. Forces the answer into a Pydantic schema (structured JSON output).

Run from the project root:
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_gemini_vision.py
"""

import re
from pathlib import Path
from typing import Literal

import httpx
from google.genai import types
from pydantic import BaseModel

from gemini_helpers import generate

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

# Matches catalog IDs like "M31", "M 42", "NGC 224", "IC 1396", "Messier 31".
CATALOG_ID = re.compile(r"\b(M|NGC|IC|Messier)\s?\d+\b", re.IGNORECASE)


# The exact shape we want Gemini's answer in.
class VisionResult(BaseModel):
    visible_features: list[str]
    possible_categories: list[str]
    confidence: Literal["low", "medium", "high"]
    search_clues: list[str]
    limitations: list[str]


def clamp_confidence(result: VisionResult) -> VisionResult:
    """Hard rule in code (not just the prompt): a specific catalog ID seen only
    in a picture is an unverified candidate, so confidence can be at most 'medium'
    until a SIMBAD lookup confirms it (that check comes on Day 3)."""
    has_catalog_id = any(CATALOG_ID.search(category) for category in result.possible_categories)
    if has_catalog_id and result.confidence == "high":
        print("NOTE: Gemini said 'high' for a catalog ID -> capped to 'medium' (unverified).")
        result.confidence = "medium"
    return result


# Step 1: download the image (only once).
if not IMAGE_PATH.exists():
    print("Downloading", IMAGE_URL)
    response = httpx.get(IMAGE_URL, timeout=30)
    response.raise_for_status()
    IMAGE_PATH.write_bytes(response.content)
print(f"Image: {IMAGE_PATH.name} ({IMAGE_PATH.stat().st_size // 1024} KB)")

# Step 2: send image + instruction, asking for JSON that matches VisionResult.
image_part = types.Part.from_bytes(data=IMAGE_PATH.read_bytes(), mime_type="image/jpeg")
config = types.GenerateContentConfig(
    response_mime_type="application/json",
    response_schema=VisionResult,
)
response, model_name = generate([image_part, PROMPT], config)
print("Model used:", model_name)

# Step 3: the SDK turns the JSON into a VisionResult object for us.
print("Gemini's raw confidence:", response.parsed.confidence)
result: VisionResult = clamp_confidence(response.parsed)
print("\nconfidence:", result.confidence)
for field in ("visible_features", "possible_categories", "search_clues", "limitations"):
    print(f"\n{field}:")
    for item in getattr(result, field):
        print("  -", item)
