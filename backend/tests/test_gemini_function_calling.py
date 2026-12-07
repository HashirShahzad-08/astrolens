"""
Test real Gemini function calling, step by step.

Gemini gets two tools (real Python functions that call real NASA APIs).
Automatic function calling is OFF, so this script does each step itself:
  (a) Gemini says which tool it wants and with which arguments
  (b) we run the real function and print the real result
  (c) we send the result back; Gemini writes the final answer

Run from the project root:
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_gemini_function_calling.py
"""

import json

import httpx
from google.genai import types

from gemini_helpers import generate

MAX_TOOL_CALLS = 6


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
# Words that say nothing about the target, so they are not used for filtering.
STOP_WORDS = {"nasa", "image", "images", "picture", "pictures", "photo", "photos", "of", "the", "a", "an", "show", "me"}


def search_nasa_images(query: str) -> dict:
    """Search the NASA Image and Video Library for images. Returns the top 3
    relevant results with their title, nasa_id and a short description.

    Args:
        query: What to search for, e.g. "Andromeda galaxy".
    """
    url = "https://images-api.nasa.gov/search"
    response = httpx.get(url, params={"q": query, "media_type": "image"}, timeout=30)
    response.raise_for_status()
    items = [item["data"][0] for item in response.json()["collection"]["items"]]

    # Backend relevance filter: every key word of the query must appear somewhere
    # in the item's title, keywords or description. Otherwise it is dropped.
    terms = [word for word in query.lower().split() if word not in STOP_WORDS]

    def text_of(data: dict) -> str:
        return " ".join([data.get("title", ""), " ".join(data.get("keywords", [])), data.get("description", "")]).lower()

    relevant = [data for data in items if all(term in text_of(data) for term in terms)]
    # Items with the key words in their TITLE come first (usually the clearest matches).
    relevant.sort(key=lambda data: not all(term in data.get("title", "").lower() for term in terms))

    return {
        "source": "NASA Image and Video Library",
        "source_url": "https://images.nasa.gov/",
        "items_checked": len(items),
        "items_relevant": len(relevant),
        "images": [
            {
                "title": data.get("title"),
                "nasa_id": data.get("nasa_id"),
                "description": (data.get("description") or "")[:200],
            }
            for data in relevant[:3]
        ],
    }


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


def ask(question: str) -> None:
    print("=" * 70)
    print("QUESTION:", question)
    contents = [types.Content(role="user", parts=[types.Part(text=question)])]

    for step in range(1, MAX_TOOL_CALLS + 1):
        response, model_name = generate(contents, config)
        calls = response.function_calls or []
        if not calls:
            print(f"\n(c) FINAL ANSWER ({model_name}):\n{response.text}")
            return

        # Keep Gemini's turn (including its tool request) in the conversation.
        contents.append(response.candidates[0].content)
        result_parts = []
        for call in calls:
            print(f"\n(a) Step {step}: Gemini chose tool '{call.name}' with args {dict(call.args)}")
            try:
                result = TOOLS[call.name](**call.args)
            except Exception as error:
                result = {"error": f"{type(error).__name__}: {error}"}  # real error, not fake data
            print("(b) Real result:", json.dumps(result, indent=2))
            result_parts.append(types.Part.from_function_response(name=call.name, response=result))
        contents.append(types.Content(role="user", parts=result_parts))

    print(f"\nStopped: reached the limit of {MAX_TOOL_CALLS} tool calls.")


ask("Find small exoplanets with a radius under 1.5 Earth radii and an orbital period under 10 days.")
ask("Show me NASA images of the Orion Nebula")
