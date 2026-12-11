"""FAKE DATA, UI TEST ONLY: responses in the REAL shape of POST /api/image/analyze (backend/main.py).

Every value here is made up. These fixtures exist to test how the page copes with the odd cases the real
backend can produce: missing NASA fields, null SIMBAD parts, very long lists, cached results, strange text.
Never import this from the app: it is only used by fake_agent_server.py (a test tool).
"""
import sys

if "fake_agent_server" not in (getattr(sys.modules.get("__main__"), "__file__", "") or ""):
    raise ImportError("fixtures_real_shape.py is FAKE test data for fake_agent_server.py only.")

FAKE = "FAKE DATA, UI TEST ONLY"
WHEN = "2000-01-01T00:00:00+00:00"
ODD_TEXT = ("FAKE odd text: <b>not html</b> & \"quotes\" 'single' éè 中文 \U0001f30c "
            + "Supercalifragilistic" * 40)


def _simbad_found(query: str, many: bool) -> dict:
    n = 160 if many else 3
    distances = []
    for i in range(n):
        distances.append({
            "value": None if i % 17 == 5 else round(0.7 + i * 0.013, 4),
            "unit": None if i % 23 == 7 else ("Mpc" if i % 2 else "kpc"),
            "plus_error": None if i % 3 else 0.02, "minus_error": None if i % 4 else -0.03,
            "method": None if i % 5 else f"FAKE method {i}", "reference": None if i % 11 == 3 else f"FAKE{2000 + i}...REF",
        })
    magnitudes = [{"band": None if i == 4 else "UBVRIJHK"[i % 8], "magnitude": None if i % 9 == 2 else 3.4 + i * 0.1,
                   "error": None if i % 2 else 0.01, "reference": None if i == 6 else f"FAKE-MAG-REF-{i}"}
                  for i in range(30 if many else 2)]
    return {
        "found": True, "name": "FAKE  OBJECT   31", "query_name": query,
        "object_type": {"code": "G", "label": "FAKE Galaxy"},
        "ra_deg": 10.684793, "dec_deg": 41.26875, "magnitudes": magnitudes, "distances": distances,
        "distance_count": len(distances), "warnings": ["FAKE warning: one catalogue column was slow."] if many else [],
        "cached": many, "first_fetched_at": WHEN,
        "source": {"name": "SIMBAD (CDS)", "server": "https://example.invalid/simbad/sim-tap/sync",
                   "is_mirror": many, "url": "https://example.invalid/simbad/sim-id?Ident=FAKE+OBJECT+31",
                   "retrieved_at": WHEN, "data_note": "FAKE data note about a mirror server.",
                   "servers_failed": [{"server": "https://example.invalid", "problem": "FAKE ReadTimeout"}] if many else []},
    }


def _nasa_images(many_gaps: bool) -> dict:
    images = [{
        "nasa_id": f"FAKE_{n}", "title": None if (many_gaps and n == 2) else f"FAKE NASA title {n} {ODD_TEXT if n == 3 and many_gaps else ''}".strip(),
        "description": None if many_gaps else "FAKE description",
        "date_created": None if (many_gaps and n in (1, 3)) else f"200{n}-05-0{n}T00:00:00Z",
        "image_url": None if (many_gaps and n == 4) else "http://127.0.0.1:8001/fake-thumb/%d.svg" % n,
        "nasa_page_url": f"https://example.invalid/details/FAKE_{n}",
    } for n in range(1, 5)]
    return {"query": "FAKE object 31", "key_terms": ["fake"], "images": images, "count": 4, "items_checked": 40,
            "items_relevant": 4, "queries_tried": ["FAKE object 31", "FAKE clue"],
            "source": {"name": "NASA Image and Video Library", "url": "https://example.invalid/search?q=fake&media_type=image",
                       "retrieved_at": WHEN}}


def build(case: str, filename: str, size: int, object_name: str | None, cached: bool) -> dict:
    """case: 'realfull' | 'realnull' | 'realerr' | 'realempty'. The shape is the one main.py returns."""
    needs_input = case == "realnull"
    ai = {
        "visible_features": [f"{FAKE}: feature one", f"{FAKE}: feature one", ODD_TEXT] if case == "realfull" else [],
        "possible_categories": ["FAKE spiral galaxy"] if case != "realnull" else [],
        "possible_object_names": [] if needs_input else ["FAKE Object 31", "FAKE Object 31", "FAKE Nebula"],  # a repeat on purpose
        "confidence": "low" if needs_input else "medium", "search_clues": [] if needs_input else ["FAKE clue"],
        "limitations": [ODD_TEXT] if case == "realfull" else [], "needs_user_input": needs_input,
        "question_for_user": None if needs_input else None,
        "confidence_from_gemini": "high", "model": "FAKE-MODEL-NOT-GEMINI", "cached": cached, "analysed_at": WHEN,
    }
    if case == "realnull":
        simbad, nasa = [], None
    elif case == "realerr":
        found = _simbad_found("FAKE Object 31", many=False)
        found["distances"], found["magnitudes"], found["distance_count"] = None, None, None
        found["warnings"] = ["Distances could not be fetched: FAKE", "Magnitudes could not be fetched: FAKE"]
        simbad = [found, {"found": False, "error": "simbad_timeout", "query_name": "FAKE Nebula",
                          "message": "SIMBAD did not answer within 45 seconds. FAKE."}]
        nasa = {"error": "nasa_images_timeout", "message": "NASA Image Library did not answer in time. FAKE."}
    elif case == "realempty":
        simbad = [_simbad_found("FAKE Object 31", many=False)]
        nasa = {**_nasa_images(False), "images": [], "count": 0}
    else:  # realfull
        simbad = [_simbad_found("FAKE Object 31", many=True),
                  {"found": False, "error": "not_found", "query_name": "FAKE Nebula", "message": "SIMBAD has no object named 'FAKE Nebula'.",
                   "servers_failed": []}]
        nasa = _nasa_images(True)
    notes = [] if case == "realnull" else [f"{FAKE}: note one", f"{FAKE}: note one"[:-1] + "!", ODD_TEXT]
    return {
        "cached": cached, "ai_interpretation": ai, "retrieved_facts": {"simbad": simbad, "nasa_images": nasa},
        "notes": notes, "limitations": [] if case == "realnull" else [f"{FAKE}: limitation"],
        "input": {"filename": filename, "detected_type": "image/jpeg", "size_bytes": size,
                  "object_name_from_user": object_name, "used_own_gemini_key": False},
    }
