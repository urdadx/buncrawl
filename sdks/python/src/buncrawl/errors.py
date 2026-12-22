"""Exceptions raised by the buncrawl clients."""

from __future__ import annotations

from typing import Any


class BuncrawlError(Exception):
    """Base class. ``code`` is the server's error code, such as ``FETCH_FAILED``."""

    def __init__(
        self,
        message: str,
        *,
        status_code: int | None = None,
        code: str | None = None,
        details: list[Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code
        self.details = details

    def __str__(self) -> str:
        parts = [self.message]
        if self.code:
            parts.insert(0, f"[{self.code}]")
        if self.details:
            parts.append("(" + "; ".join(str(detail) for detail in self.details) + ")")
        return " ".join(parts)


class BadRequestError(BuncrawlError):
    """400: the request was invalid, or the URL is not allowed."""


class UnauthorizedError(BuncrawlError):
    """401: the API key is missing or wrong."""


class NotFoundError(BuncrawlError):
    """404: no job or artifact has that ID."""


class RateLimitError(BuncrawlError):
    """429: the job queue is full; retried automatically before this is raised."""


class ScrapeError(BuncrawlError):
    """502/504: the page could not be fetched, was blocked, or timed out."""


class ServerError(BuncrawlError):
    """500/503 and other server failures."""


class JobTimeoutError(BuncrawlError):
    """A ``wait_*`` call gave up before the job finished. The job keeps running;
    ``job_id`` identifies it."""

    def __init__(self, job_id: str, timeout: float) -> None:
        super().__init__(f"Job {job_id} did not finish within {timeout}s")
        self.job_id = job_id
        self.timeout = timeout


def error_for_status(
    status_code: int, message: str, code: str | None, details: list[Any] | None
) -> BuncrawlError:
    if status_code == 400:
        cls: type[BuncrawlError] = BadRequestError
    elif status_code == 401:
        cls = UnauthorizedError
    elif status_code == 404:
        cls = NotFoundError
    elif status_code == 429:
        cls = RateLimitError
    elif status_code in (502, 504):
        cls = ScrapeError
    else:
        cls = ServerError
    return cls(message, status_code=status_code, code=code, details=details)
