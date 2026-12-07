"""
Check NASA's new APOD feed on science.nasa.gov (WordPress REST API, no key).

The old api.nasa.gov/planetary/apod endpoint was timing out, so we test this one.
  1. Default request: prints how many items came back + the 3 newest.
  2. Same request with ?per_page=1 to see if we can ask for just one item.

Run from the project root:
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_apod_new.py
"""

import html
import re
import time

import httpx

APOD_URL = "https://science.nasa.gov/wp-json/wp/v2/apod-basic"


def strip_html(text: str | None) -> str:
    """'credit' comes as HTML (e.g. <a href=...>Name</a>); keep only the readable text."""
    if not text:
        return "unavailable"
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", text)).split())


def fetch(params: dict | None = None) -> list[dict] | None:
    """Call the feed; print timing and errors in plain words. Returns the items or None."""
    start = time.perf_counter()
    try:
        response = httpx.get(APOD_URL, params=params, timeout=30, follow_redirects=True)
    except httpx.TimeoutException:
        print("  FAILED: the server did not answer within 30 seconds.")
        return None
    except httpx.HTTPError as error:
        print(f"  FAILED: could not connect ({type(error).__name__}: {error}).")
        return None

    print(f"  HTTP {response.status_code} in {time.perf_counter() - start:.2f}s")
    if response.status_code != 200:
        print("  FAILED: server returned an error page:", response.text[:300])
        return None
    # WordPress reports the total number of posts in these headers.
    print(f"  Total APOD posts in archive: {response.headers.get('X-WP-Total', 'not reported')}")
    return response.json()


print("Request 1: default")
items = fetch()
if items is not None:
    print(f"  Items returned: {len(items)}")
    # Sort by date ourselves instead of assuming the order.
    newest = sorted(items, key=lambda item: item.get("date", ""), reverse=True)[:3]
    for item in newest:
        print()
        print("    title:     ", item.get("title", "unavailable"))
        print("    date:      ", item.get("date", "unavailable"))
        print("    media_type:", item.get("media_type", "unavailable"))
        print("    url:       ", item.get("url", "unavailable"))
        print("    hdurl:     ", item.get("hdurl") or "unavailable")
        print("    credit:    ", strip_html(item.get("credit")))

print("\nRequest 2: ?per_page=1")
items = fetch({"per_page": 1})
if items is not None:
    print(f"  Items returned: {len(items)}")
    if items:
        print(f"  -> {items[0].get('date')}: {items[0].get('title')}")
