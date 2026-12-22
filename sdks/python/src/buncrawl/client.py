"""The synchronous client."""

from __future__ import annotations

import time
from collections.abc import Iterable, Iterator, Mapping
from typing import (
    Any,
    Literal,
    TypeVar,
)

import httpx

from . import _core
from .errors import BuncrawlError, JobTimeoutError
from .types import (
    BatchScrapeJob,
    CancelResponse,
    CrawlJob,
    Document,
    FormatOption,
    JobEvent,
    JobStarted,
    JobType,
    MapJob,
    ScrapeOptions,
    WebhookConfig,
)

J = TypeVar("J", CrawlJob, MapJob, BatchScrapeJob)
RenderJs = bool | Literal["auto"]
Webhook = WebhookConfig | Mapping[str, Any] | None


class Buncrawl:
    """Client for a buncrawl server.

    ``api_key`` and ``api_url`` default to the ``BUNCRAWL_API_KEY`` and ``BUNCRAWL_API_URL``
    environment variables, then to no key and ``http://localhost:3000``.

    >>> app = Buncrawl(api_url="http://localhost:3000")
    >>> doc = app.scrape("https://example.com", formats=["markdown"])
    >>> print(doc.markdown)
    """

    def __init__(
        self,
        api_key: str | None = None,
        api_url: str | None = None,
        *,
        timeout: float = _core.DEFAULT_TIMEOUT,
        max_retries: int = 3,
        http_client: httpx.Client | None = None,
    ) -> None:
        self.api_key, self.api_url = _core.resolve_config(api_key, api_url)
        self.max_retries = max_retries
        self._owns_client = http_client is None
        self._http = http_client or httpx.Client(timeout=timeout)
        self._headers = _core.default_headers(self.api_key)

    def close(self) -> None:
        if self._owns_client:
            self._http.close()

    def __enter__(self) -> Buncrawl:
        return self

    def __exit__(self, *_: Any) -> None:
        self.close()

    # --- Transport ---------------------------------------------------------------------

    def _request(
        self,
        method: str,
        path: str,
        *,
        json: Any = None,
        params: Mapping[str, Any] | None = None,
    ) -> httpx.Response:
        attempt = 0
        while True:
            try:
                response = self._http.request(
                    method,
                    self.api_url + path,
                    json=json,
                    params=params,
                    headers=self._headers,
                )
            except httpx.TransportError as error:
                if attempt >= self.max_retries or not _core.is_safe_to_retry(method, error):
                    raise BuncrawlError(f"Could not reach {self.api_url}: {error}") from error
                time.sleep(_core.retry_delay(attempt))
                attempt += 1
                continue
            if response.status_code in _core.RETRY_STATUSES and attempt < self.max_retries:
                time.sleep(_core.retry_delay(attempt, response))
                attempt += 1
                continue
            _core.raise_for_response(response)
            return response

    def _json(self, method: str, path: str, **kwargs: Any) -> Any:
        return _core.parse_json(self._request(method, path, **kwargs))

    # --- Scrape ------------------------------------------------------------------------

    def scrape(
        self,
        url: str,
        *,
        formats: list[FormatOption] | None = None,
        only_main_content: bool | None = None,
        render_js: RenderJs | None = None,
        wait_for: int | None = None,
        timeout: int | None = None,
        max_age: int | None = None,
        store_in_cache: bool | None = None,
    ) -> Document:
        """Scrapes one page. ``formats`` defaults to Markdown on the server; ``wait_for``,
        ``timeout`` and ``max_age`` are milliseconds."""
        body = _core.scrape_body(
            url,
            formats=formats,
            only_main_content=only_main_content,
            render_js=render_js,
            wait_for=wait_for,
            timeout=timeout,
            max_age=max_age,
            store_in_cache=store_in_cache,
        )
        return _core.parse_scrape(self._json("POST", "/v1/scrape", json=body))

    # --- Crawl -------------------------------------------------------------------------

    def start_crawl(
        self,
        url: str,
        *,
        limit: int | None = None,
        max_depth: int | None = None,
        max_bytes: int | None = None,
        include_subdomains: bool | None = None,
        path_prefix: bool | None = None,
        job_timeout_ms: int | None = None,
        scrape_options: ScrapeOptions | Mapping[str, Any] | None = None,
        formats: list[FormatOption] | None = None,
        only_main_content: bool | None = None,
        webhook: Webhook = None,
    ) -> JobStarted:
        """Starts a crawl and returns at once. ``limit`` caps the pages scraped; ``formats``
        and ``only_main_content`` are shortcuts for the same ``scrape_options``."""
        options = _core.scrape_options_body(
            scrape_options, formats=formats, only_main_content=only_main_content
        )
        body = _core.discovery_body(
            url,
            limit=limit,
            limit_field="maxPages",
            max_depth=max_depth,
            max_bytes=max_bytes,
            job_timeout_ms=job_timeout_ms,
            include_subdomains=include_subdomains,
            path_prefix=path_prefix,
            webhook=webhook,
            scrape_options=options,
        )
        return JobStarted.model_validate(self._json("POST", "/v1/crawl", json=body))

    def crawl(
        self,
        url: str,
        *,
        poll_interval: float = 2.0,
        timeout: float | None = None,
        **options: Any,
    ) -> CrawlJob:
        """Crawls a site and waits for it to finish. Takes the options of ``start_crawl``;
        ``timeout`` is how many seconds to wait. The pages are in ``.data``."""
        job = self.start_crawl(url, **options)
        return self.wait_crawl(job.id, poll_interval=poll_interval, timeout=timeout)

    def get_crawl_status(self, job_id: str, *, paginate: bool = True) -> CrawlJob:
        return self._get_job(CrawlJob, "crawl", job_id, paginate)

    def wait_crawl(
        self, job_id: str, *, poll_interval: float = 2.0, timeout: float | None = None
    ) -> CrawlJob:
        return self._wait(CrawlJob, "crawl", job_id, poll_interval, timeout)

    def cancel_crawl(self, job_id: str) -> CancelResponse:
        return self._cancel("crawl", job_id)

    # --- Map ---------------------------------------------------------------------------

    def start_map(
        self,
        url: str,
        *,
        limit: int | None = None,
        max_depth: int | None = None,
        max_bytes: int | None = None,
        include_subdomains: bool | None = None,
        path_prefix: bool | None = None,
        job_timeout_ms: int | None = None,
        webhook: Webhook = None,
    ) -> JobStarted:
        """Starts discovering a site's URLs and returns at once. ``limit`` caps the URLs."""
        body = _core.discovery_body(
            url,
            limit=limit,
            limit_field="maxUrls",
            max_depth=max_depth,
            max_bytes=max_bytes,
            job_timeout_ms=job_timeout_ms,
            include_subdomains=include_subdomains,
            path_prefix=path_prefix,
            webhook=webhook,
        )
        return JobStarted.model_validate(self._json("POST", "/v1/map", json=body))

    def map(
        self,
        url: str,
        *,
        poll_interval: float = 1.0,
        timeout: float | None = None,
        **options: Any,
    ) -> MapJob:
        """Finds a site's URLs and waits for the result, in ``.links``. Takes the options of
        ``start_map``."""
        job = self.start_map(url, **options)
        return self.wait_map(job.id, poll_interval=poll_interval, timeout=timeout)

    def get_map_status(self, job_id: str, *, paginate: bool = True) -> MapJob:
        return self._get_job(MapJob, "map", job_id, paginate)

    def wait_map(
        self, job_id: str, *, poll_interval: float = 1.0, timeout: float | None = None
    ) -> MapJob:
        return self._wait(MapJob, "map", job_id, poll_interval, timeout)

    def cancel_map(self, job_id: str) -> CancelResponse:
        return self._cancel("map", job_id)

    # --- Batch scrape ------------------------------------------------------------------

    def start_batch_scrape(
        self,
        urls: Iterable[str | Mapping[str, Any]],
        *,
        formats: list[FormatOption] | None = None,
        only_main_content: bool | None = None,
        render_js: RenderJs | None = None,
        wait_for: int | None = None,
        timeout: int | None = None,
        max_age: int | None = None,
        store_in_cache: bool | None = None,
        webhook: Webhook = None,
    ) -> JobStarted:
        """Queues up to 1000 scrapes and returns at once. An entry may be a dict with ``url``
        and its own options, which override the shared ones."""
        body = _core.batch_body(
            urls,
            dict(
                formats=formats,
                only_main_content=only_main_content,
                render_js=render_js,
                wait_for=wait_for,
                timeout=timeout,
                max_age=max_age,
                store_in_cache=store_in_cache,
            ),
            webhook,
        )
        return JobStarted.model_validate(self._json("POST", "/v1/batch/scrape", json=body))

    def batch_scrape(
        self,
        urls: Iterable[str | Mapping[str, Any]],
        *,
        poll_interval: float = 2.0,
        wait_timeout: float | None = None,
        **options: Any,
    ) -> BatchScrapeJob:
        """Scrapes many pages and waits for all of them. ``.data`` holds the documents in
        request order and ``.errors`` the items that failed. ``wait_timeout`` is in seconds
        (``timeout`` is the per-page scrape timeout, as in ``scrape``)."""
        job = self.start_batch_scrape(urls, **options)
        return self.wait_batch_scrape(job.id, poll_interval=poll_interval, timeout=wait_timeout)

    def get_batch_scrape_status(self, job_id: str, *, paginate: bool = True) -> BatchScrapeJob:
        return self._get_job(BatchScrapeJob, "batch_scrape", job_id, paginate)

    def wait_batch_scrape(
        self, job_id: str, *, poll_interval: float = 2.0, timeout: float | None = None
    ) -> BatchScrapeJob:
        return self._wait(BatchScrapeJob, "batch_scrape", job_id, poll_interval, timeout)

    def cancel_batch_scrape(self, job_id: str) -> CancelResponse:
        return self._cancel("batch_scrape", job_id)

    # --- Jobs --------------------------------------------------------------------------

    def watch(
        self, job_id: str, kind: JobType = "crawl", *, after: int | None = None
    ) -> Iterator[JobEvent]:
        """Streams a job's events until it finishes, reconnecting where it left off if the
        connection drops. Without ``after`` the first event is a ``snapshot`` of the job.

        >>> for event in app.watch(job.id, "crawl"):
        ...     if event.event == "page_completed":
        ...         print(event.data["url"])
        """
        path = _core.job_path(kind, job_id) + "/events"
        last_id = None if after is None else str(after)
        attempt = 0
        while True:
            parser = _core.SSEParser()
            headers = dict(self._headers, accept="text/event-stream")
            if last_id is not None:
                headers["last-event-id"] = last_id
            try:
                with self._http.stream(
                    "GET",
                    self.api_url + path,
                    headers=headers,
                    timeout=httpx.Timeout(30.0, read=None),
                ) as response:
                    if response.status_code >= 400:
                        response.read()
                        _core.raise_for_response(response)
                    for line in response.iter_lines():
                        for event in parser.feed(line):
                            attempt = 0
                            yield event
                    for event in parser.feed(""):
                        yield event
                return
            except httpx.TransportError as error:
                last_id = parser.last_id or last_id
                if attempt >= self.max_retries:
                    raise BuncrawlError(f"Event stream for {job_id} failed: {error}") from error
                time.sleep(_core.retry_delay(attempt))
                attempt += 1

    def get_artifact(self, reference: str) -> bytes:
        """Downloads an ``artifact://`` reference, such as a screenshot in a job result."""
        return self._request("GET", _core.artifact_path(reference)).content

    def _get_job(self, model: type[J], kind: JobType, job_id: str, paginate: bool) -> J:
        path = _core.job_path(kind, job_id)
        pages: list[dict[str, Any]] = [self._json("GET", path, params={"limit": _core.PAGE_LIMIT})]
        while paginate and pages[-1].get("next"):
            params = _core.next_page_params(pages[-1]["next"])
            pages.append(self._json("GET", path, params=params))
        body = _core.merge_pages(kind, pages) if paginate else pages[0]
        return model.model_validate(body)

    def _wait(
        self,
        model: type[J],
        kind: JobType,
        job_id: str,
        poll_interval: float,
        timeout: float | None,
    ) -> J:
        deadline = None if timeout is None else time.monotonic() + timeout
        path = _core.job_path(kind, job_id)
        while True:
            # Poll with a one-item page; fetch every result only once the job is done.
            status = self._json("GET", path, params={"limit": 1})
            if status.get("state") in ("completed", "failed", "cancelled"):
                return self._get_job(model, kind, job_id, paginate=True)
            if deadline is not None and time.monotonic() + poll_interval > deadline:
                raise JobTimeoutError(job_id, timeout or 0)
            time.sleep(poll_interval)

    def _cancel(self, kind: JobType, job_id: str) -> CancelResponse:
        body = self._json("DELETE", _core.job_path(kind, job_id))
        return CancelResponse.model_validate(body)
