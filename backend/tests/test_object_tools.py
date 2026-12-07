"""
Checks for backend/tools/simbad.py and backend/tools/nasa_images.py,
using the REAL SIMBAD and NASA services.

Run from the project root:
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_object_tools.py
"""

import sys
import time
from pathlib import Path

from dotenv import load_dotenv

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))
load_dotenv(BACKEND / ".env")  # SIMBAD_TAP_URLS and SIMBAD_TIMEOUT_SECONDS

from tools.nasa_images import search_nasa_images  # noqa: E402
from tools.simbad import get_object_info  # noqa: E402

results = []


def check(label: str, condition: bool, info: str = "") -> None:
    results.append(bool(condition))
    print(f"[{'PASS' if condition else 'FAIL'}] {label}  {info}")


def timed(function, *args):
    start = time.perf_counter()
    value = function(*args)
    return value, time.perf_counter() - start


# (a) M 31: type, coordinates, several distances
m31, seconds = timed(get_object_info, "M 31")
print(f"\nM 31 lookup took {seconds:.1f}s")
check("(a) M 31 found", m31["found"], m31.get("message", ""))
if m31.get("warnings"):
    print("      WARNINGS:", m31["warnings"])
if m31["found"] and m31["distances"] is not None:
    check("(a) type has code + label", m31["object_type"]["code"] and m31["object_type"]["label"], str(m31["object_type"]))
    check("(a) coordinates present", m31["ra_deg"] is not None and m31["dec_deg"] is not None, f"RA {m31['ra_deg']}, Dec {m31['dec_deg']}")
    check("(a) several distances", (m31["distance_count"] or 0) >= 3, f"{m31['distance_count']} distances")
    check("(a) extra spaces trimmed", m31["name"] == "M 31" and all(d["unit"] == d["unit"].strip() for d in m31["distances"] if d["unit"]), f"name={m31['name']!r}")
    for d in m31["distances"][:3]:
        print(f"      distance {d['value']} {d['unit']} (+{d['plus_error']}/-{d['minus_error']}), method {d['method']}, ref {d['reference']}")
    print("      magnitudes:", ", ".join(f"{m['band']}={m['magnitude']}" for m in m31["magnitudes"] or []))
    print("      source:", m31["source"]["server"], "| mirror:", m31["source"]["is_mirror"])
    print("      data_note:", m31["source"]["data_note"])
    print("      page:", m31["source"]["url"])

# (b) M 42
m42, seconds = timed(get_object_info, "M 42")
check("(b) M 42 found", m42["found"], f"{seconds:.1f}s")
if m42["found"]:
    print(f"      type {m42['object_type']}, RA {m42['ra_deg']}, Dec {m42['dec_deg']}, "
          f"{m42['distance_count']} distances, magnitudes: {m42['magnitudes'] or 'none in SIMBAD'}")

# (c) nonsense name -> clean "not found"
r, _ = timed(get_object_info, "Xyzzy Not A Real Object 12345")
check("(c) nonsense name -> not_found", r["found"] is False and r["error"] == "not_found", r.get("message", ""))

# (d) a quote in the name must not break the query (would show up as simbad_unavailable)
r, _ = timed(get_object_info, "O'Brien's Nebula")
check("(d) name with a quote -> clean not_found", r["found"] is False and r["error"] == "not_found", r.get("message", ""))

# (e) image search: relevant results with NASA page links
r, seconds = timed(search_nasa_images, "Orion Nebula")
check("(e) Orion Nebula images returned", r["count"] > 0, f"{r['count']} kept of {r['items_checked']} checked ({seconds:.1f}s)")
check("(e) every image has a nasa_page_url", all(i["nasa_page_url"].startswith("https://images.nasa.gov/details/") for i in r["images"]))
check("(e) filter kept only some or all, never more", r["items_relevant"] <= r["items_checked"])
check("(e) top image has all key words in its title (title matches first)",
      bool(r["images"]) and all(t in r["images"][0]["title"].lower() for t in r["key_terms"]), r["images"][0]["title"] if r["images"] else "")
for image in r["images"][:3]:
    print(f"      {image['title']} | {image['date_created'][:10]} | {image['nasa_page_url']}")

# (f) nonsense image search -> empty list + message
r, _ = timed(search_nasa_images, "qwxzv blorptastic")
check("(f) nonsense search -> empty list + message", r["images"] == [] and "message" in r, r.get("message", ""))

# (g) second M 31 lookup comes from the cache and says so
again, seconds = timed(get_object_info, "M 31")
check("(g) second M 31 lookup marked cached", again.get("cached") is True, f"{seconds:.3f}s")
check("(g) cached result keeps first fetch time", again.get("first_fetched_at") == m31.get("first_fetched_at"), str(again.get("first_fetched_at")))
check("(g) first lookup was NOT marked cached", m31.get("cached") is False)

print(f"\n{sum(results)}/{len(results)} checks passed")
sys.exit(0 if all(results) else 1)
