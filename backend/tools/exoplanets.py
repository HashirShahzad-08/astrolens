"""
Exoplanet tool: real data from the NASA Exoplanet Archive.

Plain Python (no FastAPI here), so the same functions can be used by the
API routes now and by Gemini's function calling later.

Rules followed here:
  - Only validated NUMBERS go into the ADQL query; text (planet / star names)
    is quoted with single quotes escaped. Raw user text is never pasted in.
  - Missing values stay None (JSON null). Never 0, never a guess.
  - All calculations (ratios, ranking) are done in Python, not by Gemini.
  - Full precision: values are never rounded in the data (only in display text).
  - Every result carries a "source" object saying where the data came from.

IMPORTANT (checked on 10 Dec 2026): this archive applies "SELECT TOP n" BEFORE
"ORDER BY". "SELECT TOP 3 ... ORDER BY pl_name" returns 3 arbitrary planets, sorted.
So we never use TOP: we fetch every matching row (cheap: the whole table is ~3 MB),
sort in Python as well, and keep the first `limit` rows.
"""

import math
from datetime import datetime, timezone
from decimal import Decimal

import httpx

TAP_URL = "https://exoplanetarchive.ipac.caltech.edu/TAP/sync"
ARCHIVE_HOME = "https://exoplanetarchive.ipac.caltech.edu/"
TIMEOUT_SECONDS = 30
MAX_LIMIT = 100

# Column names checked against the archive's own list (TAP_SCHEMA.columns, table pscomppars).
COLUMNS = [
    "pl_name", "hostname", "pl_rade", "pl_bmasse", "pl_orbper", "pl_eqt",
    "pl_insol", "st_teff", "st_rad", "sy_dist", "disc_year", "discoverymethod",
    "ra", "dec",
    "pl_bmassprov",                     # how the mass was obtained (see MASS_BASIS)
    "pl_radeerr1", "pl_radeerr2",       # radius uncertainty: upper (+) and lower (-)
    "pl_bmasseerr1", "pl_bmasseerr2",   # mass uncertainty: upper (+) and lower (-)
    "st_spectype",                      # host star spectral type (often missing)
]

# What each column means, so the frontend and reports can show units.
UNITS = {
    "pl_rade": "Earth radii",
    "pl_radeerr1": "Earth radii (upper uncertainty)",
    "pl_radeerr2": "Earth radii (lower uncertainty, negative)",
    "pl_bmasse": "Earth masses",
    "pl_bmasseerr1": "Earth masses (upper uncertainty)",
    "pl_bmasseerr2": "Earth masses (lower uncertainty, negative)",
    "pl_orbper": "days",
    "pl_eqt": "K (equilibrium temperature)",
    "pl_insol": "Earth flux (insolation)",
    "st_teff": "K (star surface temperature)",
    "st_rad": "Solar radii",
    "sy_dist": "parsecs",
    "ra": "degrees",
    "dec": "degrees",
}


# What each mass provenance value (pl_bmassprov) means, in plain words. These are the values
# the archive uses (checked 10 Dec 2026). "measured" is only used where the method supports it.
MASS_BASIS = {
    "Mass": "measured mass",
    "Msini": "measured minimum mass (Mass*sin(i)); the true mass may be larger",
    "Msin(i)/sin(i)": "mass derived from a measured Mass*sin(i) and the orbit's inclination",
    "M-R relationship": "estimated from a mass-radius relation, not directly measured",
}
MASS_BASIS_MISSING = "mass value (method not stated in the retrieved data)"
ESTIMATED_MASS_PROVENANCE = {"M-R relationship"}

EARTH_RADIUS = 1.0  # in Earth radii: the reference for "closest to Earth's size"

# sort_by option -> (ORDER BY text, column that must have a value, Python sort key).
# Only these fixed texts ever go into the query; the user's choice just picks one.
SORTS = {
    "name": ("pl_name ASC", None, lambda p: (p["pl_name"],)),
    "closest_to_earth_radius": (
        f"ABS(pl_rade - {EARTH_RADIUS}) ASC, pl_name ASC",
        "pl_rade",
        lambda p: (abs(Decimal(str(p["pl_rade"])) - Decimal(str(EARTH_RADIUS))), p["pl_name"]),
    ),
    "shortest_period": ("pl_orbper ASC, pl_name ASC", "pl_orbper", lambda p: (Decimal(str(p["pl_orbper"])), p["pl_name"])),
    "largest_radius": ("pl_rade DESC, pl_name ASC", "pl_rade", lambda p: (-Decimal(str(p["pl_rade"])), p["pl_name"])),
}
SORT_DESCRIPTIONS = {
    "name": "planet name (A to Z)",
    "closest_to_earth_radius": "closeness of the radius to 1 Earth radius",
    "shortest_period": "orbital period (shortest first)",
    "largest_radius": "radius (largest first)",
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


def mass_basis(provenance) -> str:
    """Plain words for how a planet's mass was obtained (pl_bmassprov)."""
    if not provenance:
        return MASS_BASIS_MISSING
    return MASS_BASIS.get(provenance, f"mass provenance '{provenance}' (as given by the archive)")


def _describe(row: dict) -> dict:
    """Add plain-words fields to an archive row (the archive's own values are not changed)."""
    row["mass_basis"] = mass_basis(row.get("pl_bmassprov")) if row.get("pl_bmasse") is not None else None
    return row


def _exact(value) -> Decimal:
    """The archive's number as an exact decimal, so comparisons are never affected by rounding."""
    return Decimal(str(value))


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
    sort_by="name",
) -> dict:
    """Find planets matching the filters. Any filter left as None is not used.

    Radius in Earth radii, period in days, temperatures in Kelvin.
    Planets with a missing value for a filtered column are not returned
    (the archive cannot compare an unknown value).

    sort_by: "name" (default), "closest_to_earth_radius", "shortest_period" or
    "largest_radius". ALL matching planets are sorted, then the first `limit` are
    returned, so the order is a true ranking over every match (not a sample).
    """
    if sort_by not in SORTS:
        raise InvalidInputError(f"sort_by must be one of: {', '.join(SORTS)}")
    order_by, needs_value, sort_key = SORTS[sort_by]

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
    if needs_value:  # a planet with no value cannot be ranked by it
        conditions.append(f"{needs_value} IS NOT NULL")

    limit = int(_number(limit, "limit"))
    if not 1 <= limit <= MAX_LIMIT:
        raise InvalidInputError(f"limit must be between 1 and {MAX_LIMIT}")

    # No "TOP": this archive would apply it before sorting (see the top of this file).
    adql = f"SELECT {', '.join(COLUMNS)} FROM pscomppars"
    if conditions:
        adql += " WHERE " + " AND ".join(conditions)
    adql += f" ORDER BY {order_by}"

    rows, query_url = run_query(adql)
    rows.sort(key=sort_key)  # sort again in Python: the order never depends on the server alone
    planets = [_describe(row) for row in rows[:limit]]

    sort_note = (
        f"All {len(rows)} matching planets were sorted by {SORT_DESCRIPTIONS[sort_by]}; "
        f"the first {len(planets)} are returned."
    )
    if needs_value:
        sort_note += f" Planets with no {needs_value} value cannot be ranked and are not included."
    if sort_by != "name" and len(rows) > limit and sort_key(rows[limit - 1])[0] == sort_key(rows[limit])[0]:
        sort_note += (
            " The last planet shown has exactly the same value (at full precision) as at least one "
            "planet just below the limit, so the cut-off between them is arbitrary (alphabetical)."
        )
    return {
        "planets": planets,
        "count": len(planets),
        "total_matches": len(rows),
        "sort_by": sort_by,
        "sort_note": sort_note,
        "units": UNITS,
        "source": _source(query_url),
    }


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
    return {"found": True, "planet": _describe(rows[0]), "units": UNITS, "source": _source(query_url)}


def _groups_with_equal(planets: list[dict], value_of) -> list[list[dict]]:
    """Groups of 2+ planets whose value is EXACTLY equal (exact decimals, no rounding)."""
    groups: dict[Decimal, list[dict]] = {}
    for planet in planets:
        value = value_of(planet)
        if value is not None:
            groups.setdefault(value, []).append(planet)
    return [group for group in groups.values() if len(group) > 1]


def compare_exoplanets(names: list[str]) -> dict:
    """Fetch several planets (one query) and compare them with Python math.

    For each planet (full precision, never rounded):
      radius_ratio_vs_smallest = radius / smallest radius in the group
      period_ratio_vs_shortest = period / shortest period in the group
      distance_from_1_earth_radius = |radius - 1.0| (exact decimal arithmetic)
      mass_basis = how the mass was obtained, in plain words
    Then rank by that distance (closest to Earth's SIZE first). Planets that are
    EXACTLY as close (equal at full precision) share a rank and are listed in "ties".
    Equal masses are flagged when they come from an estimate (mass-radius relation).
    Any value that cannot be computed (missing input) stays None.
    """
    names = [str(n).strip() for n in names if str(n).strip()]
    if not 2 <= len(names) <= 10:
        raise InvalidInputError("compare needs between 2 and 10 planet names")

    name_list = ", ".join(_quote(n, "name") for n in names)
    adql = f"SELECT {', '.join(COLUMNS)} FROM pscomppars WHERE pl_name IN ({name_list})"
    rows, query_url = run_query(adql)
    rows.sort(key=lambda row: names.index(row["pl_name"]) if row["pl_name"] in names else len(names))

    found_names = {row["pl_name"] for row in rows}
    not_found = [n for n in names if n not in found_names]

    radii = [row["pl_rade"] for row in rows if row["pl_rade"] is not None]
    periods = [row["pl_orbper"] for row in rows if row["pl_orbper"] is not None]
    smallest_radius = min(radii) if radii else None
    shortest_period = min(periods) if periods else None

    planets = []
    for row in rows:
        radius, period = row["pl_rade"], row["pl_orbper"]
        distance = abs(_exact(radius) - _exact(EARTH_RADIUS)) if radius is not None else None
        row["comparison"] = {
            "radius_ratio_vs_smallest": radius / smallest_radius if radius is not None and smallest_radius else None,
            "period_ratio_vs_shortest": period / shortest_period if period is not None and shortest_period else None,
            "distance_from_1_earth_radius": float(distance) if distance is not None else None,
        }
        row["_distance"] = distance  # exact value, used for ranking and ties only
        planets.append(_describe(row))

    # Rank by closeness to 1.0 Earth radius. Exactly equal distances share a rank (1, 1, 3...).
    rankable = sorted((p for p in planets if p["_distance"] is not None), key=lambda p: (p["_distance"], p["pl_name"]))
    for position, planet in enumerate(rankable):
        same_as_previous = position > 0 and planet["_distance"] == rankable[position - 1]["_distance"]
        planet["comparison"]["rank_by_earth_radius_closeness"] = (
            rankable[position - 1]["comparison"]["rank_by_earth_radius_closeness"] if same_as_previous else position + 1
        )
    for planet in planets:
        planet["comparison"].setdefault("rank_by_earth_radius_closeness", None)

    ties = [
        {
            "planets": [p["pl_name"] for p in group],
            "radii": [p["pl_rade"] for p in group],
            "distance_from_1_earth_radius": float(group[0]["_distance"]),
            "note": "Exactly equally close to 1 Earth radius at the archive's full precision "
                    "(not because of rounding), so they share a rank.",
        }
        for group in _groups_with_equal(rankable, lambda p: p["_distance"])
    ]

    mass_notes = []
    for group in _groups_with_equal(planets, lambda p: _exact(p["pl_bmasse"]) if p["pl_bmasse"] is not None else None):
        estimated = [p["pl_name"] for p in group if p.get("pl_bmassprov") in ESTIMATED_MASS_PROVENANCE]
        group_names = ", ".join(p["pl_name"] for p in group)
        if estimated:
            mass_notes.append(
                f"{group_names} have exactly the same mass value ({group[0]['pl_bmasse']} Earth masses). "
                f"For {', '.join(estimated)} the mass is estimated from a mass-radius relation, not directly "
                "measured, so equal masses mostly reflect similar radii, not independent measurements."
            )
        else:
            mass_notes.append(f"{group_names} have exactly the same mass value ({group[0]['pl_bmasse']} Earth masses).")

    for planet in planets:
        del planet["_distance"]

    return {
        "planets": planets,
        "ranking_by_earth_radius_closeness": [p["pl_name"] for p in rankable],
        "ties": ties,
        "mass_notes": mass_notes,
        "smallest_radius": smallest_radius,
        "shortest_period": shortest_period,
        "not_found": not_found,
        "note": "Ranking compares planet radius only (closest to 1.0 Earth radius first). "
                "Ratios and distances are computed in Python at full precision.",
        "units": UNITS,
        "source": _source(query_url),
    }
