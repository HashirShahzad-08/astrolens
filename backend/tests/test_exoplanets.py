"""
Check the NASA Exoplanet Archive TAP service.

Runs two ADQL queries on the "pscomppars" table (one row per planet,
with the archive's best combined values) and shows which values are missing.

Run from the project root:
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_exoplanets.py
"""

import time

import httpx

TAP_URL = "https://exoplanetarchive.ipac.caltech.edu/TAP/sync"
COLUMNS = "pl_name, pl_rade, pl_bmasse, pl_orbper, hostname, st_teff, pl_eqt, disc_year"


def run_query(adql: str) -> list[dict]:
    """Send one ADQL query and return the rows as a list of dicts."""
    start = time.perf_counter()
    response = httpx.get(TAP_URL, params={"query": adql, "format": "json"}, timeout=30)
    elapsed = time.perf_counter() - start
    print(f"  HTTP {response.status_code} in {elapsed:.2f}s")
    response.raise_for_status()
    return response.json()


def show_rows(rows: list[dict]) -> None:
    """Print each planet; None values are shown as 'unavailable'."""
    for row in rows:
        values = ", ".join(
            f"{key}={'unavailable' if value is None else value}" for key, value in row.items()
        )
        print("  -", values)
        missing = [key for key, value in row.items() if value is None]
        if missing:
            print("      missing:", ", ".join(missing))


print("Query 1: any 5 planets")
show_rows(run_query(f"SELECT TOP 5 {COLUMNS} FROM pscomppars"))

print("\nQuery 2: TRAPPIST-1 planets")
show_rows(
    run_query(
        f"SELECT {COLUMNS} FROM pscomppars WHERE hostname = 'TRAPPIST-1' ORDER BY pl_orbper"
    )
)
