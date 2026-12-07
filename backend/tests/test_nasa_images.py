"""
Check the NASA Image and Video Library search API (no key needed).

Run from the project root:
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_nasa_images.py
"""

import time

import httpx

SEARCH_URL = "https://images-api.nasa.gov/search"

start = time.perf_counter()
response = httpx.get(
    SEARCH_URL, params={"q": "andromeda galaxy", "media_type": "image"}, timeout=30
)
elapsed = time.perf_counter() - start
print(f"HTTP {response.status_code} in {elapsed:.2f}s")
response.raise_for_status()

collection = response.json()["collection"]
print("Total hits:", collection.get("metadata", {}).get("total_hits"))

# Each item has "data" (title, id, date...) and "links" (preview image URLs).
for item in collection["items"][:3]:
    data = item["data"][0]
    links = item.get("links", [])
    image_link = links[0]["href"] if links else "unavailable"
    print()
    print("  title:       ", data.get("title"))
    print("  nasa_id:     ", data.get("nasa_id"))
    print("  date_created:", data.get("date_created"))
    print("  image link:  ", image_link)
