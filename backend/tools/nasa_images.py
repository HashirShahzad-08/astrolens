"""
NASA image tool: search the NASA Image and Video Library (no key needed).

NASA's search sometimes returns pictures that are only loosely related, so we
filter in Python: a picture is kept only if EVERY key word of the search
appears in its title, keywords or description. Pictures with the key words in
their TITLE are listed first. If nothing matches, we return an empty list with
a message, never unrelated pictures.
"""

from datetime import datetime, timezone

import httpx

SEARCH_URL = "https://images-api.nasa.gov/search"
DETAILS_PAGE = "https://images.nasa.gov/details/{nasa_id}"
TIMEOUT_SECONDS = 30
MAX_LIMIT = 20

# Words that say nothing about the target, so they are not used for filtering.
STOP_WORDS = {
    "nasa", "image", "images", "picture", "pictures", "photo", "photos",
    "of", "the", "a", "an", "show", "me",
}


class NasaImagesError(Exception):
    """The NASA Image Library did not answer, or answered with an error."""


class InvalidImageQueryError(ValueError):
    """The search text or limit cannot be used."""


def _key_terms(query: str) -> list[str]:
    return [word for word in query.lower().split() if word not in STOP_WORDS]


def _searchable_text(data: dict) -> str:
    """Title + keywords + description, lowercase, for the relevance check."""
    keywords = " ".join(data.get("keywords") or [])
    return " ".join([data.get("title") or "", keywords, data.get("description") or ""]).lower()


def _image_url(item: dict) -> str | None:
    """The preview image link NASA provides (None if there is none)."""
    links = item.get("links") or []
    for link in links:
        if link.get("rel") == "preview":
            return link.get("href")
    return links[0].get("href") if links else None


def search_nasa_images(query: str, limit: int = 6) -> dict:
    """Search the NASA Image and Video Library for pictures of an astronomical
    target. Returns only relevant images, each with title, nasa_id, a short
    description, date, image link and NASA page link.

    Args:
        query: What to search for, e.g. "Orion Nebula".
        limit: Maximum number of images to return (1-20).
    """
    query = " ".join(str(query).split())
    if not query or len(query) > 100:
        raise InvalidImageQueryError("Search text must be 1-100 characters.")
    terms = _key_terms(query)
    if not terms:
        raise InvalidImageQueryError(f"'{query}' has no words to search for (e.g. try 'Orion Nebula').")
    limit = int(limit)
    if not 1 <= limit <= MAX_LIMIT:
        raise InvalidImageQueryError(f"limit must be between 1 and {MAX_LIMIT}.")

    try:
        response = httpx.get(
            SEARCH_URL, params={"q": query, "media_type": "image"}, timeout=TIMEOUT_SECONDS
        )
    except httpx.TimeoutException:
        raise NasaImagesError(f"NASA Image Library did not answer within {TIMEOUT_SECONDS} seconds.")
    except httpx.HTTPError as error:
        raise NasaImagesError(f"Could not connect to the NASA Image Library ({type(error).__name__}).")
    if response.status_code != 200:
        raise NasaImagesError(f"NASA Image Library returned HTTP {response.status_code}.")

    items = response.json()["collection"]["items"]

    # Relevance filter: every key word must appear somewhere in the item's text.
    relevant = [item for item in items if all(t in _searchable_text(item["data"][0]) for t in terms)]
    # Title matches first (sort is stable, so NASA's own order is kept within each group).
    relevant.sort(key=lambda item: not all(t in (item["data"][0].get("title") or "").lower() for t in terms))

    images = []
    for item in relevant[:limit]:
        data = item["data"][0]
        images.append({
            "nasa_id": data.get("nasa_id"),
            "title": data.get("title"),
            "description": (data.get("description") or "")[:300] or None,
            "date_created": data.get("date_created"),
            "image_url": _image_url(item),
            "nasa_page_url": DETAILS_PAGE.format(nasa_id=data.get("nasa_id")),
        })

    result = {
        "query": query,
        "key_terms": terms,
        "images": images,
        "count": len(images),
        "items_checked": len(items),
        "items_relevant": len(relevant),
        "source": {
            "name": "NASA Image and Video Library",
            "url": str(response.url),
            "retrieved_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        },
    }
    if not images:
        result["message"] = (
            f"No NASA images matched all key words ({', '.join(terms)}). "
            "Unrelated pictures are not shown."
        )
    return result
