"""
Check the SIMBAD TAP service (no key needed) with "M 31" and "M 42".

Servers are read from SIMBAD_TAP_URLS in backend/.env (comma-separated)
and tried in order; the first one that returns real JSON data is used.
  - main server:    simbad.cds.unistra.fr
  - Harvard mirror: simbad.cfa.harvard.edu (data snapshot from 14 Oct 2026)

SIMBAD tables used:
  basic       - one row per object: main name, type, RA/Dec, parallax, redshift
  ident       - every alternative name of an object (so "M 31" finds Andromeda)
  flux        - magnitudes in different filters (V, B, ...)
  mesDistance - published distance measurements

Run from the project root:
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_simbad.py
"""

import os
import time
from pathlib import Path

import httpx
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
TAP_URLS = [url.strip() for url in os.environ.get("SIMBAD_TAP_URLS", "").split(",") if url.strip()]
OBJECTS = ["M 31", "M 42"]

# The Harvard mirror is slow (often 40+ seconds per query), so wait up to 90s.
TIMEOUT_SECONDS = 90


def query_server(url: str, adql: str) -> list[dict]:
    """Send one ADQL query to one server. Raises an error if no JSON data comes back."""
    response = httpx.post(
        url,
        data={"REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "json", "QUERY": adql},
        timeout=TIMEOUT_SECONDS,
    )
    # A working server answers 200 with JSON. Anything else (e.g. an HTML
    # "Page unavailable" page) means this server is not usable right now.
    if response.status_code != 200 or "json" not in response.headers.get("content-type", ""):
        raise RuntimeError(
            f"HTTP {response.status_code}, content-type {response.headers.get('content-type')}"
        )
    result = response.json()
    names = [column["name"] for column in result["metadata"]]
    return [dict(zip(names, row)) for row in result["data"]]


def find_working_server() -> str | None:
    """Try each server with a tiny query; return the first that answers."""
    for url in TAP_URLS:
        print(f"Trying {url} ...")
        start = time.perf_counter()
        try:
            query_server(url, "SELECT TOP 1 main_id FROM basic")
            print(f"  OK in {time.perf_counter() - start:.2f}s")
            return url
        except httpx.TimeoutException:
            print(f"  FAILED: no answer within {TIMEOUT_SECONDS} seconds (timeout)")
        except Exception as error:
            print(f"  FAILED: {type(error).__name__}: {error}")
    return None


def show(label: str, rows: list[dict]) -> None:
    print(f"  {label}:")
    if not rows:
        print("    unavailable")
    for row in rows:
        print("    " + ", ".join(f"{k}={'unavailable' if v is None else v}" for k, v in row.items()))


if not TAP_URLS:
    raise SystemExit("SIMBAD_TAP_URLS is missing from backend/.env")

server = find_working_server()
if server is None:
    raise SystemExit("\nNo SIMBAD server answered. Not showing any data.")
print(f"\nUsing server: {server}")

for name in OBJECTS:
    print(f"\n=== {name} ===")
    start = time.perf_counter()
    show("basic", query_server(server, f"""
        SELECT basic.main_id, basic.otype, basic.ra, basic.dec,
               basic.plx_value, basic.rvz_redshift
        FROM basic JOIN ident ON ident.oidref = basic.oid
        WHERE ident.id = '{name}'
    """))
    show("magnitudes (flux)", query_server(server, f"""
        SELECT flux.filter, flux.flux
        FROM flux JOIN ident ON ident.oidref = flux.oidref
        WHERE ident.id = '{name}'
    """))
    show("distances (mesDistance, first 5)", query_server(server, f"""
        SELECT TOP 5 mesDistance.dist, mesDistance.unit, mesDistance.method, mesDistance.bibcode
        FROM mesDistance JOIN ident ON ident.oidref = mesDistance.oidref
        WHERE ident.id = '{name}'
    """))
    print(f"  (3 queries in {time.perf_counter() - start:.2f}s)")
    print("  source page:", server.replace("sim-tap/sync", "sim-id?Ident=") + name.replace(" ", "+"))
