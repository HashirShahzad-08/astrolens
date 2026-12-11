"""
A simple in-memory, per-visitor rate limit for the routes that can use Gemini
(image analysis, AI Scientist run / stream / follow-ups).

Why: the site is public and the server's Gemini key has a small free quota. Without a limit one
visitor (or a script) could use it all up. This is a SPEED limit per IP address; the separate
GEMINI_DAILY_BUDGET (gemini_client.py) still limits the total per day.

How it works: for each visitor we remember the times of their recent requests (a "sliding
window"). Too many in the last minute, or in the last hour, -> HTTP 429 with a clear message.
Visitors who send their OWN Gemini key (X-Gemini-Key header) are not using the server's quota,
so they get a more generous limit. The key itself is only checked for "is there one"; it is never
read, stored, logged or compared here.

Memory only: it resets when the server restarts or sleeps. That is fine for a free demo host.

Settings (environment variables, all optional):
  RATE_LIMIT_PER_MINUTE=6           RATE_LIMIT_PER_HOUR=40           (server key)
  RATE_LIMIT_OWN_KEY_PER_MINUTE=20  RATE_LIMIT_OWN_KEY_PER_HOUR=200  (visitor's own key)
  RATE_LIMIT_PROXY_HOPS=0           how many proxies sit in front of the app and add to the
                                    X-Forwarded-For header (0 = none, e.g. local; 1 on Render)
"""

import os
import threading
import time
from collections import deque

MINUTE, HOUR = 60, 3600
MAX_TRACKED_VISITORS = 10000  # memory safety: forget the oldest visitors beyond this


class RateLimitError(Exception):
    """Too many requests. The message is shown to the visitor, so it is kind and clear."""

    def __init__(self, message: str, retry_after: int):
        super().__init__(message)
        self.message, self.retry_after = message, retry_after


def _number(name: str, default: int) -> int:
    try:
        return max(1, int(os.environ.get(name, default)))
    except ValueError:
        return default


class RateLimiter:
    def __init__(self):
        self._hits: dict[tuple[str, bool], deque] = {}
        self._lock = threading.Lock()

    @staticmethod
    def limits(own_key: bool) -> tuple[int, int]:
        """(per minute, per hour), read from the environment each time (so tests can change them)."""
        if own_key:
            return _number("RATE_LIMIT_OWN_KEY_PER_MINUTE", 20), _number("RATE_LIMIT_OWN_KEY_PER_HOUR", 200)
        return _number("RATE_LIMIT_PER_MINUTE", 6), _number("RATE_LIMIT_PER_HOUR", 40)

    def reset(self):
        with self._lock:
            self._hits.clear()

    def check(self, visitor: str, own_key: bool, now: float | None = None) -> None:
        """Count one request from this visitor, or raise RateLimitError."""
        now = time.monotonic() if now is None else now
        per_minute, per_hour = self.limits(own_key)
        slot = (visitor, own_key)
        with self._lock:
            hits = self._hits.setdefault(slot, deque())
            while hits and now - hits[0] >= HOUR:
                hits.popleft()
            recent_minute = [t for t in hits if now - t < MINUTE]
            if len(recent_minute) >= per_minute:
                wait = int(MINUTE - (now - recent_minute[0])) + 1
                raise RateLimitError(
                    f"You are sending requests very quickly ({per_minute} per minute is the limit). "
                    f"This protects the free Gemini quota. Please wait about {wait} seconds and try again.",
                    wait,
                )
            if len(hits) >= per_hour:
                wait = int(HOUR - (now - hits[0])) + 1
                raise RateLimitError(
                    f"The limit of {per_hour} requests per hour was reached. This protects the free Gemini "
                    f"quota. Please try again in about {max(1, wait // 60)} minutes.",
                    wait,
                )
            hits.append(now)
            if len(self._hits) > MAX_TRACKED_VISITORS:  # forget the least recently active visitors
                for old in sorted(self._hits, key=lambda s: self._hits[s][-1] if self._hits[s] else 0)[: len(self._hits) // 10]:
                    self._hits.pop(old, None)


limiter = RateLimiter()


def client_ip(request) -> str:
    """The visitor's IP address. Behind a proxy (Render) the real address is in X-Forwarded-For:
    the proxy ADDS it at the end of the list, so we count from the right (a visitor can put
    anything at the start of the header, but not at the end)."""
    hops = int(os.environ.get("RATE_LIMIT_PROXY_HOPS", "0") or 0)
    if hops > 0:
        parts = [p.strip() for p in request.headers.get("x-forwarded-for", "").split(",") if p.strip()]
        if len(parts) >= hops:
            return parts[-hops]
    return request.client.host if request.client else "unknown"
