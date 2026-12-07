"""
SIMBAD tool: facts about a named object (galaxy, nebula, star, cluster...).

SIMBAD is a free astronomy database run by CDS (Strasbourg). We use its
TAP service, which accepts ADQL (an SQL-like language) queries.

How a lookup works:
  1. Query 1 (basic + ident tables): find the object by ANY of its names and
     get its main name, type and sky position (RA/Dec).
     SIMBAD ignores case and spacing here: "M31", "m 31" and "M 31" all work.
  2. Query 2 (mesDistance): ALL published distances, each with its reference.
  3. Query 3 (flux): magnitudes (brightness) in different filters.

Servers come from SIMBAD_TAP_URLS in backend/.env and are tried in order
(main server first, Harvard mirror second). Results are cached in memory and
clearly marked "cached": true when served from the cache. Nothing is invented:
if SIMBAD has no value, the value is None (JSON null).
"""

import copy
import os
from datetime import datetime, timezone
from urllib.parse import quote_plus

import httpx

DEFAULT_TAP_URLS = (
    "https://simbad.cds.unistra.fr/simbad/sim-tap/sync,"
    "https://simbad.cfa.harvard.edu/simbad/sim-tap/sync"
)
DEFAULT_TIMEOUT_SECONDS = 90
MIRROR_HOST = "simbad.cfa.harvard.edu"

DATA_NOTE_MAIN = "Live data from the main SIMBAD server (CDS, Strasbourg)."
DATA_NOTE_MIRROR = (
    "Data from the SIMBAD Harvard mirror. The mirror's data is from 14 Oct 2026, "
    "so SIMBAD updates made after that date are not included."
)

# Plain-English labels for common SIMBAD object type codes.
# Codes not listed here are shown as the raw code.
OBJECT_TYPE_LABELS = {
    "G": "Galaxy",
    "AGN": "Active galactic nucleus (galaxy with a bright, active core)",
    "Sy1": "Seyfert 1 galaxy (a type of active galaxy)",
    "Sy2": "Seyfert 2 galaxy (a type of active galaxy)",
    "SyG": "Seyfert galaxy (a type of active galaxy)",
    "QSO": "Quasar",
    "SBG": "Starburst galaxy",
    "HII": "HII region (cloud of glowing ionized hydrogen gas)",
    "PN": "Planetary nebula",
    "SNR": "Supernova remnant",
    "RNe": "Reflection nebula",
    "MoC": "Molecular cloud",
    "OpC": "Open star cluster",
    "GlC": "Globular star cluster",
    "Cl*": "Star cluster",
    "*": "Star",
    "**": "Double or multiple star",
    "Pl": "Planet",
    "BH": "Black hole",
}

# In-memory cache: { lowercase query name: result dict }. Cleared when the server restarts.
_cache: dict[str, dict] = {}


class _ServerProblem(Exception):
    """One SIMBAD server did not give us usable data (used inside this file only)."""


# ---------- small helpers ----------

def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _settings() -> tuple[list[str], float]:
    """Read server list + timeout from the environment (backend/.env) each time."""
    urls = os.environ.get("SIMBAD_TAP_URLS") or DEFAULT_TAP_URLS
    timeout = float(os.environ.get("SIMBAD_TIMEOUT_SECONDS") or DEFAULT_TIMEOUT_SECONDS)
    return [url.strip() for url in urls.split(",") if url.strip()], timeout


def _clean(value):
    """SIMBAD pads text with spaces ("M  31", "Mpc "). Collapse them; keep numbers as they are."""
    if isinstance(value, str):
        return " ".join(value.split()) or None
    return value


def _quote(text: str) -> str:
    """Put text inside ADQL single quotes, escaping any quote in it: O'Brien -> 'O''Brien'."""
    return "'" + text.replace("'", "''") + "'"


def _query(url: str, adql: str, timeout: float) -> list[dict]:
    """Run one ADQL query on one server. Returns cleaned rows, or raises _ServerProblem."""
    try:
        response = httpx.post(
            url,
            data={"REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "json", "QUERY": adql},
            timeout=timeout,
        )
    except httpx.TimeoutException:
        raise _ServerProblem(f"no answer within {timeout:.0f} seconds")
    except httpx.HTTPError as error:
        raise _ServerProblem(f"could not connect ({type(error).__name__})")

    content_type = response.headers.get("content-type", "")
    if response.status_code != 200 or "json" not in content_type:
        # e.g. the main server currently returns an HTML "Page unavailable" page (HTTP 404)
        raise _ServerProblem(f"HTTP {response.status_code}, {content_type or 'no content type'}")

    result = response.json()
    columns = [column["name"] for column in result["metadata"]]
    return [{col: _clean(val) for col, val in zip(columns, row)} for row in result["data"]]


def _query_with_retry(url: str, adql: str, timeout: float) -> list[dict]:
    """Same as _query, but tries once more if the first attempt fails (the mirror can be flaky)."""
    try:
        return _query(url, adql, timeout)
    except _ServerProblem:
        return _query(url, adql, timeout)


def _error(kind: str, message: str, name: str, servers_failed: list | None = None) -> dict:
    """A clear error result. kind is one of: invalid_input, not_found, simbad_unavailable."""
    return {
        "found": False,
        "error": kind,
        "message": message,
        "query_name": name,
        "servers_failed": servers_failed or [],
    }


# ---------- the tool ----------

def get_object_info(name: str) -> dict:
    """Look up an astronomical object in SIMBAD by name, e.g. "M 31", "M 42",
    "NGC 1300" or "Orion Nebula". Returns its type, sky position (RA/Dec in
    degrees), magnitudes and all published distances, with sources.

    Args:
        name: The object's name or catalog ID.
    """
    name = " ".join(str(name).split())
    if not name or len(name) > 100:
        return _error("invalid_input", "Object name must be 1-100 characters.", name)

    # 1) Cache: return a copy, clearly marked as cached (never shown as live data).
    cache_key = name.lower()
    if cache_key in _cache:
        result = copy.deepcopy(_cache[cache_key])
        result["cached"] = True
        return result

    # 2) Find the object on the first server that answers.
    urls, timeout = _settings()
    servers_failed = []
    server, rows = None, None
    basic_adql = (
        "SELECT basic.oid, basic.main_id, basic.otype, basic.ra, basic.dec "
        "FROM basic JOIN ident ON ident.oidref = basic.oid "
        f"WHERE ident.id = {_quote(name)}"
    )
    for url in urls:
        try:
            rows = _query(url, basic_adql, timeout)
            server = url
            break
        except _ServerProblem as problem:
            servers_failed.append({"server": url, "problem": str(problem)})

    if server is None:
        return _error(
            "simbad_unavailable",
            "No SIMBAD server answered, so no data is shown. Please try again later.",
            name,
            servers_failed,
        )
    if not rows:
        return _error("not_found", f"SIMBAD has no object named '{name}'.", name, servers_failed)

    obj = rows[0]
    oid = int(obj["oid"])  # SIMBAD's internal number for this object (a number, safe in the query)
    warnings = []

    # 3) All published distances (same server, so all data comes from one place).
    try:
        distance_rows = _query_with_retry(
            server,
            "SELECT dist, plus_err, minus_err, unit, method, bibcode FROM mesDistance "
            f"WHERE oidref = {oid} ORDER BY bibcode DESC",
            timeout,
        )
        distances = [
            {
                "value": row["dist"],
                "unit": row["unit"],
                "plus_error": row["plus_err"],
                "minus_error": row["minus_err"],
                "method": row["method"],
                "reference": row["bibcode"],
            }
            for row in distance_rows
        ]
    except _ServerProblem as problem:
        distances = None  # None = could not fetch; [] = SIMBAD has none
        warnings.append(f"Distances could not be fetched: {problem}")

    # 4) Magnitudes.
    try:
        flux_rows = _query_with_retry(
            server,
            f"SELECT filter, flux, flux_err, bibcode FROM flux WHERE oidref = {oid} ORDER BY filter",
            timeout,
        )
        magnitudes = [
            {
                "band": row["filter"],
                "magnitude": row["flux"],
                "error": row["flux_err"],
                "reference": row["bibcode"],
            }
            for row in flux_rows
        ]
    except _ServerProblem as problem:
        magnitudes = None
        warnings.append(f"Magnitudes could not be fetched: {problem}")

    fetched_at = _now()
    is_mirror = MIRROR_HOST in server
    site = server.split("/sim-tap")[0]  # e.g. https://simbad.cfa.harvard.edu/simbad

    result = {
        "found": True,
        "name": obj["main_id"],
        "query_name": name,
        "object_type": {
            "code": obj["otype"],
            "label": OBJECT_TYPE_LABELS.get(obj["otype"], obj["otype"]),
        },
        "ra_deg": obj["ra"],
        "dec_deg": obj["dec"],
        "magnitudes": magnitudes,
        "distances": distances,
        "distance_count": len(distances) if distances is not None else None,
        "warnings": warnings,
        "cached": False,
        "first_fetched_at": fetched_at,
        "source": {
            "name": "SIMBAD (CDS)",
            "server": server,
            "is_mirror": is_mirror,
            "url": f"{site}/sim-id?Ident={quote_plus(obj['main_id'])}",
            "retrieved_at": fetched_at,
            "data_note": DATA_NOTE_MIRROR if is_mirror else DATA_NOTE_MAIN,
            "servers_failed": servers_failed,
        },
    }

    # Only cache complete results (no warnings), so a partial answer is retried next time.
    if not warnings:
        _cache[cache_key] = copy.deepcopy(result)
    return result
