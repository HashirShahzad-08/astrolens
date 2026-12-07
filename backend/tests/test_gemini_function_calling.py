"""
Test real Gemini function calling with exactly ONE Gemini call.

Gemini gets two tools (real Python functions that call real NASA APIs).
Automatic function calling is OFF, so this script does each step itself:
  (a) Gemini says which tool it wants and with which arguments   <- the 1 Gemini call
  (b) we run the real function and print the real result          <- no Gemini call
  (c) sending the result back for a final answer would need a 2nd call,
      so it is skipped here to save the free daily quota (Day 4's agent does it).

LIVE test: only runs when RUN_LIVE_GEMINI=1. Pick the question with
FC_QUESTION=images to test the other tool instead.

Run from the project root (PowerShell):
  $env:RUN_LIVE_GEMINI = "1"
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_gemini_function_calling.py
"""

import json
import os
import sys
from pathlib import Path

import httpx
from google.genai import types

from gemini_helpers import generate_once, require_live

require_live()

QUESTIONS = {
    "exoplanets": ("Find small exoplanets with a radius under 1.5 Earth radii and an orbital period under 10 days.",
                   "search_exoplanets"),
    "images": ("Show me NASA images of the Orion Nebula", "search_nasa_images"),
}


# ---------- Tool 1: real Exoplanet Archive query ----------
def search_exoplanets(max_radius_earth: float, max_orbital_period_days: float) -> dict:
    """Search the NASA Exoplanet Archive for planets smaller than a radius and
    with an orbital period shorter than a limit. Returns up to 5 planets.

    Args:
        max_radius_earth: Maximum planet radius, in Earth radii.
        max_orbital_period_days: Maximum orbital period, in days.
    """
    # float() makes sure only numbers ever go into the query.
    adql = (
        "SELECT TOP 5 pl_name, pl_rade, pl_orbper, pl_eqt FROM pscomppars "
        f"WHERE pl_rade < {float(max_radius_earth)} "
        f"AND pl_orbper < {float(max_orbital_period_days)} "
        "ORDER BY pl_rade"
    )
    url = "https://exoplanetarchive.ipac.caltech.edu/TAP/sync"
    response = httpx.get(url, params={"query": adql, "format": "json"}, timeout=30)
    response.raise_for_status()
    return {
        "source": "NASA Exoplanet Archive (pscomppars)",
        "source_url": "https://exoplanetarchive.ipac.caltech.edu/",
        "planets": response.json(),
    }


# ---------- Tool 2: real NASA Image Library search ----------
# The image tool (with its relevance filter) now lives in backend/tools/nasa_images.py.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from tools.nasa_images import search_nasa_images  # noqa: E402


# Map tool names (as Gemini sees them) to the real Python functions.
TOOLS = {"search_exoplanets": search_exoplanets, "search_nasa_images": search_nasa_images}

SYSTEM_INSTRUCTION = (
    "You are an astronomy research assistant. Only state facts that come from tool results. "
    "Review all returned items from search_nasa_images before presenting them. Omit any item "
    "whose title or description is clearly unrelated to the user's requested astronomical target. "
    "Do not use LaTeX, MathJax, or dollar-sign math formatting (such as $R_\\oplus$). "
    "Write units in plain text, such as 'Earth radii' or 'R_Earth'."
)

config = types.GenerateContentConfig(
    system_instruction=SYSTEM_INSTRUCTION,
    tools=list(TOOLS.values()),  # SDK builds the tool declarations from signatures + docstrings
    automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
)


question, expected_tool = QUESTIONS[os.environ.get("FC_QUESTION", "exoplanets")]
print("QUESTION:", question)
contents = [types.Content(role="user", parts=[types.Part(text=question)])]

response, model_name = generate_once(contents, config)  # the ONE Gemini call
calls = response.function_calls or []
if not calls:
    print(f"FAIL: Gemini ({model_name}) answered without choosing a tool:\n{response.text}")
    sys.exit(1)

for call in calls:
    print(f"\n(a) Gemini ({model_name}) chose tool '{call.name}' with args {dict(call.args)}")
    try:
        result = TOOLS[call.name](**call.args)
    except Exception as error:
        result = {"error": f"{type(error).__name__}: {error}"}  # real error, not fake data
    print("(b) Real result:", json.dumps(result, indent=2)[:2000])

print("\n(c) Final answer skipped: it would need a second Gemini call.")
chosen = [call.name for call in calls]
print(f"\n{'PASS' if expected_tool in chosen else 'FAIL'}: expected tool '{expected_tool}', Gemini chose {chosen}")
sys.exit(0 if expected_tool in chosen else 1)
