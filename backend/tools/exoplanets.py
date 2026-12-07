"""
Exoplanet tool: real data from the NASA Exoplanet Archive.

Plain Python (no FastAPI here), so the same functions can be used by the
API routes now and by Gemini's function calling later.

Rules followed here:
  - Only validated NUMBERS go into the ADQL query; text (planet / star names)
    is quoted with single quotes escaped. Raw user text is never pasted in.
  - Missing values stay None (JSON null). Never 0, never a guess.
  - All calculations (ratios, ranking) are done in Python, not by Gemini.
  - Every result carries a "source" object saying where the data came from.
"""

import math
from datetime import datetime, timezone

import httpx

TAP_URL = "https://exoplanetarchive.ipac.caltech.edu/TAP/sync"
ARCHIVE_HOME = "https://exoplanetarchive.ipac.caltech.edu/"
TIMEOUT_SECONDS = 30
MAX_LIMIT = 100

COLUMNS = [
    "pl_name", "hostname", "pl_rade", "pl_bmasse", "pl_orbper", "pl_eqt",
    "pl_insol", "st_teff", "st_rad", "sy_dist", "disc_year", "discoverymethod",
    "ra", "dec",
]

# What each column means, so the frontend and reports can show units.
UNITS = {
    "pl_rade": "Earth radii",
    "pl_bmasse": "Earth masses",
    "pl_orbper": "days",
    "pl_eqt": "K (equilibrium temperature)",
    "pl_insol": "Earth flux (insolation)",
    "st_teff": "K (star surface temperature)",
    "st_rad": "Solar radii",
    "sy_dist": "parsecs",
    "ra": "degrees",
    "dec": "degrees",
}


class ExoplanetArchiveError(Exception):
    """The NASA archive did not answer, or answered with an error."""


class InvalidInputError(ValueError):
    """The caller gave a filter value we cannot use (e.g. min > max)."""


# ---------- small helpers ----------

def _source(query_url: str = ARCHIVE_HOME) -> dict:
    return {
        "name": "NASA Exoplanet Archive",
        "url": query_url,
        "table": "pscomppars",
        "retrieved_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }


def _number(value, label: str) -> float:
    """Turn a filter value into a real, finite number, or refuse it."""
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise InvalidInputError(f"{label} must be a number, got {value!r}")
    if not math.isfinite(number):
        raise InvalidInputError(f"{label} must be a finite number")
    return number


def _quote(text: str, label: str) -> str:
    """Make text safe to put inside an ADQL string: 'O''Brien' style escaping."""
    text = str(text).strip()
    if not text or len(text) > 100:
        raise InvalidInputError(f"{label} must be 1-100 characters")
    return "'" + text.replace("'", "''") + "'"


def run_query(adql: str) -> tuple[list[dict], str]:
    """Send one ADQL query. Tries twice (1 retry) on timeouts/server errors.

    Returns (rows, query_url). Raises ExoplanetArchiveError if it still fails.
    """
    last_problem = ""
    for attempt in (1, 2):
        try:
            response = httpx.get(
                TAP_URL, params={"query": adql, "format": "json"}, timeout=TIMEOUT_SECONDS
            )
        except httpx.TimeoutException:
            last_problem = f"no answer within {TIMEOUT_SECONDS} seconds"
            continue
        except httpx.HTTPError as error:
            last_problem = f"could not connect ({type(error).__name__})"
            continue

        if response.status_code >= 500:  # archive-side problem: worth one retry
            last_problem = f"archive server error HTTP {response.status_code}"
            continue
        if response.status_code != 200:  # our query was rejected: retrying won't help
            raise ExoplanetArchiveError(
                f"Archive rejected the query (HTTP {response.status_code}): {response.text[:200]}"
            )
        return response.json(), str(response.url)

    raise ExoplanetArchiveError(f"NASA Exoplanet Archive is not answering: {last_problem}")


# ---------- the three tool functions ----------

def search_exoplanets(
    min_radius=None,
    max_radius=None,
    min_period=None,
    max_period=None,
    max_eq_temp=None,
    min_eq_temp=None,
    host_star=None,
    limit=25,
) -> dict:
    """Find planets matching the filters. Any filter left as None is not used.

    Radius in Earth radii, period in days, temperatures in Kelvin.
    Planets with a missing value for a filtered column are not returned
    (the archive cannot compare an unknown value).
    """
    # (column, operator, value, label) for every numeric filter that was given
    numeric_filters = [
        ("pl_rade", ">=", min_radius, "min_radius"),
        ("pl_rade", "<=", max_radius, "max_radius"),
        ("pl_orbper", ">=", min_period, "min_period"),
        ("pl_orbper", "<=", max_period, "max_period"),
        ("pl_eqt", ">=", min_eq_temp, "min_eq_temp"),
        ("pl_eqt", "<=", max_eq_temp, "max_eq_temp"),
    ]
    conditions = []
    checked = {}
    for column, operator, value, label in numeric_filters:
        if value is not None:
            checked[label] = _number(value, label)
            conditions.append(f"{column} {operator} {checked[label]}")

    # Catch impossible ranges early with a clear message.
    for low, high in [("min_radius", "max_radius"), ("min_period", "max_period"), ("min_eq_temp", "max_eq_temp")]:
        if low in checked and high in checked and checked[low] > checked[high]:
            raise InvalidInputError(f"{low} ({checked[low]}) is bigger than {high} ({checked[high]})")

    if host_star:
        conditions.append(f"hostname = {_quote(host_star, 'host_star')}")

    limit = int(_number(limit, "limit"))
    if not 1 <= limit <= MAX_LIMIT:
        raise InvalidInputError(f"limit must be between 1 and {MAX_LIMIT}")

    adql = f"SELECT TOP {limit} {', '.join(COLUMNS)} FROM pscomppars"
    if conditions:
        adql += " WHERE " + " AND ".join(conditions)
    adql += " ORDER BY pl_name"

    planets, query_url = run_query(adql)
    return {"planets": planets, "count": len(planets), "units": UNITS, "source": _source(query_url)}


def get_exoplanet_details(name: str) -> dict:
    """Look up one planet by its exact archive name, e.g. 'TRAPPIST-1 e'."""
    adql = f"SELECT {', '.join(COLUMNS)} FROM pscomppars WHERE pl_name = {_quote(name, 'name')}"
    rows, query_url = run_query(adql)
    if not rows:
        return {
            "found": False,
            "message": f"No planet named '{name}' in the NASA Exoplanet Archive (pscomppars). "
                       "Names must match exactly, e.g. 'TRAPPIST-1 e'.",
            "planet": None,
            "source": _source(query_url),
        }
    return {"found": True, "planet": rows[0], "units": UNITS, "source": _source(query_url)}


def compare_exoplanets(names: list[str]) -> dict:
    """Fetch several planets (one query) and compare them with Python math.

    For each planet:
      radius_ratio_vs_smallest = radius / smallest radius in the group
      period_ratio_vs_shortest = period / shortest period in the group
      distance_from_1_earth_radius = |radius - 1.0|
    Then rank by that distance (closest to Earth's SIZE first).
    Any value that cannot be computed (missing input) stays None.
    """
    names = [str(n).strip() for n in names if str(n).strip()]
    if not 2 <= len(names) <= 10:
        raise InvalidInputError("compare needs between 2 and 10 planet names")

    name_list = ", ".join(_quote(n, "name") for n in names)
    adql = f"SELECT {', '.join(COLUMNS)} FROM pscomppars WHERE pl_name IN ({name_list})"
    rows, query_url = run_query(adql)

    found_names = {row["pl_name"] for row in rows}
    not_found = [n for n in names if n not in found_names]

    radii = [row["pl_rade"] for row in rows if row["pl_rade"] is not None]
    periods = [row["pl_orbper"] for row in rows if row["pl_orbper"] is not None]
    smallest_radius = min(radii) if radii else None
    shortest_period = min(periods) if periods else None

    planets = []
    for row in rows:
        radius, period = row["pl_rade"], row["pl_orbper"]
        row["comparison"] = {
            "radius_ratio_vs_smallest": round(radius / smallest_radius, 3) if radius is not None and smallest_radius else None,
            "period_ratio_vs_shortest": round(period / shortest_period, 3) if period is not None and shortest_period else None,
            "distance_from_1_earth_radius": round(abs(radius - 1.0), 3) if radius is not None else None,
        }
        planets.append(row)

    # Rank by closeness to 1.0 Earth radius. Planets with no radius get no rank.
    rankable = sorted(
        (p for p in planets if p["comparison"]["distance_from_1_earth_radius"] is not None),
        key=lambda p: p["comparison"]["distance_from_1_earth_radius"],
    )
    for rank, planet in enumerate(rankable, start=1):
        planet["comparison"]["rank_by_earth_radius_closeness"] = rank
    for planet in planets:
        planet["comparison"].setdefault("rank_by_earth_radius_closeness", None)

    return {
        "planets": planets,
        "ranking_by_earth_radius_closeness": [p["pl_name"] for p in rankable],
        "smallest_radius": smallest_radius,
        "shortest_period": shortest_period,
        "not_found": not_found,
        "note": "Ranking compares planet radius only (closest to 1.0 Earth radius first).",
        "units": UNITS,
        "source": _source(query_url),
    }
