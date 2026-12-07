"""
Checks for backend/tools/exoplanets.py, using the REAL NASA archive.

Run from the project root:
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_exoplanet_tool.py
"""

import sys
from pathlib import Path

# Let this script import "tools" from the backend/ folder.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from tools import exoplanets  # noqa: E402
from tools.exoplanets import (  # noqa: E402
    ExoplanetArchiveError,
    InvalidInputError,
    compare_exoplanets,
    get_exoplanet_details,
    search_exoplanets,
)

results = []


def check(label: str, condition: bool, info: str = "") -> None:
    results.append(condition)
    print(f"[{'PASS' if condition else 'FAIL'}] {label}  {info}")


# (a) search: radius 0.8-1.5 Earth radii, period under 20 days
r = search_exoplanets(min_radius=0.8, max_radius=1.5, max_period=20, limit=10)
in_range = all(0.8 <= p["pl_rade"] <= 1.5 and p["pl_orbper"] <= 20 for p in r["planets"])
check("(a) search returns planets", r["count"] > 0, f"count={r['count']}")
check("(a) all results inside the filters", in_range)
check("(a) source object present", r["source"]["table"] == "pscomppars", r["source"]["retrieved_at"])
for p in r["planets"][:3]:
    print(f"      {p['pl_name']}: radius {p['pl_rade']}, period {p['pl_orbper']} d, eq temp {p['pl_eqt']}")

# (b) details for TRAPPIST-1 e
r = get_exoplanet_details("TRAPPIST-1 e")
check("(b) TRAPPIST-1 e found", r["found"])
if r["found"]:
    p = r["planet"]
    print(f"      radius {p['pl_rade']}, mass {p['pl_bmasse']}, period {p['pl_orbper']} d, "
          f"insol {p['pl_insol']}, dist {p['sy_dist']} pc, RA {p['ra']}, Dec {p['dec']}, method {p['discoverymethod']}")
    missing = [k for k, v in p.items() if v is None]
    print(f"      missing (null) fields: {missing or 'none'}")

# (c) compare TRAPPIST-1 d, e, f
r = compare_exoplanets(["TRAPPIST-1 d", "TRAPPIST-1 e", "TRAPPIST-1 f"])
check("(c) compare found all 3", len(r["planets"]) == 3 and not r["not_found"])
check("(c) ratios calculated", all(p["comparison"]["radius_ratio_vs_smallest"] is not None for p in r["planets"]))
for p in sorted(r["planets"], key=lambda p: p["comparison"]["rank_by_earth_radius_closeness"] or 99):
    c = p["comparison"]
    print(f"      #{c['rank_by_earth_radius_closeness']} {p['pl_name']}: radius {p['pl_rade']} "
          f"(x{c['radius_ratio_vs_smallest']} vs smallest), period {p['pl_orbper']} d "
          f"(x{c['period_ratio_vs_shortest']} vs shortest), |R-1| = {c['distance_from_1_earth_radius']}")

# (d) a fake name gives a clear "not found"
r = get_exoplanet_details("Fakeplanet-999 z")
check("(d) fake name -> not found", r["found"] is False and r["planet"] is None, r.get("message", ""))

# Extra safety checks (no network needed for the first two)
try:
    search_exoplanets(min_radius=2, max_radius=1)
    check("(extra) min > max is refused", False)
except InvalidInputError as e:
    check("(extra) min > max is refused", True, str(e))

r = get_exoplanet_details("O'Brien b")  # quote in name must not break the query
check("(extra) name with a quote is escaped safely", r["found"] is False)

# If NASA cannot be reached, we get a clear ExoplanetArchiveError (not a crash).
original_url = exoplanets.TAP_URL
exoplanets.TAP_URL = "https://exoplanetarchive.invalid/TAP/sync"
try:
    search_exoplanets(limit=1)
    check("(extra) unreachable archive -> clear error", False)
except ExoplanetArchiveError as e:
    check("(extra) unreachable archive -> clear error", True, str(e))
finally:
    exoplanets.TAP_URL = original_url

print(f"\n{sum(results)}/{len(results)} checks passed")
sys.exit(0 if all(results) else 1)
