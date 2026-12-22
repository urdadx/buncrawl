"""Transport-free pieces shared by the sync and async clients: request bodies, response
parsing, result pagination, retry policy and server-sent event parsing."""

from __future__ import annotations

import json
import os
from collections.abc import Iterable, Iterator, Mapping
from typing import Any
from urllib.parse import parse_qs, urlsplit

import httpx
from pydantic import BaseModel

from ._version import __version__
from .errors import BuncrawlError, error_for_status
from .types import (
    Document,
    JobEvent,
    JobType,
    JsonFormat,
    ScrapeOptions,
    ScreenshotFormat,
    WebhookConfig,
)

DEFAULT_API_URL = "http://localhost:3000"
DEFAULT_TIMEOUT = 150.0  # seconds; above the server's 120s per-scrape maximum
RETRY_STATUSES = frozenset({429, 503})
PAGE_LIMIT = 100

JOB_PATHS: dict[str, str] = {
    "crawl": "/v1/crawl",
    "map": "/v1/map",
    "batch_scrape": "/v1/batch/scrape",
}


def resolve_config(api_key: str | None, api_url: str | None) -> tuple[str | None, str]:
    key = api_key if api_key is not None else os.environ.get("BUNCRAWL_API_KEY")
    url = api_url or os.environ.get("BUNCRAWL_API_URL") or DEFAULT_API_URL
    return (key or None), url.rstrip("/")


def default_headers(api_key: str | None) -> dict[str, str]:
    headers = {"user-agent": f"buncrawl-python/{__version__}", "accept": "application/json"}
    if api_key:
        headers["authorization"] = f"Bearer {api_key}"
    return headers


# --- Request bodies ------------------------------------------------------------------------


def _drop_none(values: Mapping[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in values.items() if value is not None}


def scrape_options_body(
    scrape_options: ScrapeOptions | Mapping[str, Any] | None = None, **overrides: Any
) -> dict[str, Any]:
    """Merges a ScrapeOptions (or dict, snake_case or camelCase) with keyword overrides into
    the wire format."""
    body: dict[str, Any] = {}
    for options in (scrape_options, _drop_none(overrides)):
        if options is None:
            continue
        model = (
            options
            if isinstance(options, ScrapeOptions)
            else ScrapeOptions.model_validate(dict(options))
        )
        body.update(model.model_dump(by_alias=True, exclude_none=True))
    if "formats" in body:
        body["formats"] = [_format(entry) for entry in body["formats"]]
    return body


_FORMAT_MODELS: dict[str, type[BaseModel]] = {"screenshot": ScreenshotFormat, "json": JsonFormat}


def _format(entry: Any) -> Any:
    """Dict formats go through their model too, so ``full_page`` is sent as ``fullPage``."""
    if isinstance(entry, dict) and entry.get("type") in _FORMAT_MODELS:
        model = _FORMAT_MODELS[entry["type"]].model_validate(entry)
        return model.model_dump(by_alias=True, exclude_none=True)
    return entry


def scrape_body(url: str, **options: Any) -> dict[str, Any]:
    return {"url": url, **scrape_options_body(**options)}


def webhook_body(webhook: WebhookConfig | Mapping[str, Any] | None) -> dict[str, Any] | None:
    if webhook is None:
        return None
    model = webhook if isinstance(webhook, WebhookConfig) else WebhookConfig.model_validate(webhook)
    return model.model_dump(by_alias=True, exclude_none=True)


def discovery_body(
    url: str,
    *,
    limit: int | None,
    limit_field: str,
    max_depth: int | None,
    max_bytes: int | None,
    job_timeout_ms: int | None,
    include_subdomains: bool | None,
    path_prefix: bool | None,
    webhook: Any,
    scrape_options: dict[str, Any] | None = None,
) -> dict[str, Any]:
    return _drop_none(
        {
            "url": url,
            limit_field: limit,
            "maxDepth": max_depth,
            "maxBytes": max_bytes,
            "timeoutMs": job_timeout_ms,
            "includeSubdomains": include_subdomains,
            "pathPrefix": path_prefix,
            "scrapeOptions": scrape_options or None,
            "webhook": webhook_body(webhook),
        }
    )


def batch_body(
    urls: Iterable[str | Mapping[str, Any]],
    options: dict[str, Any],
    webhook: Any,
) -> dict[str, Any]:
    """Each entry is a URL, or a dict with ``url`` and its own options to override the shared
    ones."""
    shared = scrape_options_body(**options)
    requests: list[dict[str, Any]] = []
    for entry in urls:
        if isinstance(entry, str):
            requests.append({"url": entry, **shared})
        else:
            entry = dict(entry)
            url = entry.pop("url")
            requests.append({"url": url, **shared, **scrape_options_body(entry)})
    if not requests:
        raise ValueError("batch_scrape needs at least one URL")
    return _drop_none({"requests": requests, "webhook": webhook_body(webhook)})


# --- Responses -----------------------------------------------------------------------------


def raise_for_response(response: httpx.Response) -> None:
    if response.status_code < 400:
        return
    body: Any = None
    try:
        body = response.json()
    except ValueError:
        pass
    if isinstance(body, dict):
        message = str(body.get("error") or response.reason_phrase or "Request failed")
        code = body.get("code")
        details = body.get("details")
    else:
        message = response.text[:500] or response.reason_phrase or "Request failed"
        code, details = None, None
    raise error_for_status(
        response.status_code, message, code, details if isinstance(details, list) else None
    )


def parse_json(response: httpx.Response) -> Any:
    try:
        return response.json()
    except ValueError as error:
        raise BuncrawlError(
            f"Expected JSON from {response.request.url}, got {response.text[:200]!r}",
            status_code=response.status_code,
        ) from error


def parse_scrape(body: Any) -> Document:
    if not isinstance(body, dict) or not body.get("success"):
        message = body.get("error", "Scrape failed") if isinstance(body, dict) else "Scrape failed"
        code = body.get("code") if isinstance(body, dict) else None
        raise BuncrawlError(str(message), code=code)
    document = Document.model_validate(body["data"])
    if body.get("warning"):
        document.warning = body["warning"]
    return document


def job_path(kind: JobType, job_id: str) -> str:
    if "/" in job_id or not job_id:
        raise ValueError(f"Invalid job ID: {job_id!r}")
    return f"{JOB_PATHS[kind]}/{job_id}"


def next_page_params(next_url: str) -> dict[str, str]:
    """The cursor and limit of a ``next`` link. Only these are reused, never its host, so
    pagination works behind proxies that rewrite the server's own address."""
    query = parse_qs(urlsplit(next_url).query)
    return {key: query[key][0] for key in ("cursor", "limit") if key in query}


def merge_pages(kind: JobType, pages: list[dict[str, Any]]) -> dict[str, Any]:
    """Combines result pages into one status: the latest page's fields, every page's items."""
    merged = dict(pages[-1])
    merged["items"] = [item for page in pages for item in page.get("items", [])]
    if kind == "crawl":
        merged["documents"] = [doc for page in pages for doc in page.get("documents", [])]
    elif kind == "map":
        merged["urls"] = list(dict.fromkeys(url for page in pages for url in page.get("urls", [])))
    merged.pop("next", None)
    return merged


def retry_delay(attempt: int, response: httpx.Response | None = None) -> float:
    if response is not None:
        retry_after = response.headers.get("retry-after")
        if retry_after and retry_after.isdigit():
            return min(float(retry_after), 30.0)
    return min(0.5 * 2**attempt, 8.0)


def is_safe_to_retry(method: str, error: httpx.TransportError) -> bool:
    # A connect failure means the request never reached the server, so even a POST is safe.
    return method in ("GET", "HEAD", "DELETE") or isinstance(
        error, (httpx.ConnectError, httpx.ConnectTimeout)
    )


# --- Server-sent events --------------------------------------------------------------------


class SSEParser:
    """Turns ``text/event-stream`` lines into JobEvents; heartbeats are comments and skipped."""

    def __init__(self) -> None:
        self._event = "message"
        self._id: str | None = None
        self._data: list[str] = []
        self.last_id: str | None = None

    def feed(self, line: str) -> Iterator[JobEvent]:
        line = line.rstrip("\r")
        if line == "":
            if self._data:
                yield self._dispatch()
            self._event, self._id, self._data = "message", None, []
            return
        if line.startswith(":"):
            return
        field, _, value = line.partition(":")
        value = value[1:] if value.startswith(" ") else value
        if field == "event":
            self._event = value
        elif field == "data":
            self._data.append(value)
        elif field == "id":
            self._id = value

    def _dispatch(self) -> JobEvent:
        raw = "\n".join(self._data)
        try:
            data = json.loads(raw)
        except ValueError:
            data = {"raw": raw}
        if self._id is not None:
            self.last_id = self._id
        return JobEvent(
            event=self._event,
            id=int(self._id) if self._id and self._id.isdigit() else None,
            data=data if isinstance(data, dict) else {"value": data},
        )


def artifact_path(reference: str) -> str:
    """``artifact://<key>`` (or a bare key) to its ``/v1/artifacts/<key>`` path."""
    key = reference[len("artifact://") :] if reference.startswith("artifact://") else reference
    if not key or "/" in key:
        raise ValueError(f"Invalid artifact reference: {reference!r}")
    return f"/v1/artifacts/{key}"
