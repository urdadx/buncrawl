from __future__ import annotations

import httpx
import pytest

import buncrawl
from buncrawl import (
    BadRequestError,
    JobTimeoutError,
    JsonFormat,
    NotFoundError,
    RateLimitError,
    ScrapeError,
    ScrapeOptions,
    ScreenshotFormat,
    UnauthorizedError,
)

from .conftest import ITEM_ID, JOB_ID, NOW, document, job_status

STARTED = {"jobId": JOB_ID, "type": "crawl", "state": "queued", "createdAt": NOW}


# --- Configuration -------------------------------------------------------------------------


def test_reads_key_and_url_from_the_environment(monkeypatch):
    monkeypatch.setenv("BUNCRAWL_API_KEY", "env-key-0123456789")
    monkeypatch.setenv("BUNCRAWL_API_URL", "https://crawl.example/")
    app = buncrawl.Buncrawl()
    assert app.api_key == "env-key-0123456789"
    assert app.api_url == "https://crawl.example"


def test_defaults_to_localhost_without_a_key():
    app = buncrawl.Buncrawl()
    assert app.api_url == "http://localhost:3000"
    assert "authorization" not in app._headers


# --- Scrape --------------------------------------------------------------------------------


def test_scrape_sends_camel_case_options_and_parses_the_document(app, server):
    data = document("https://example.com")
    data["json"] = {"title": "Hello", "missing": None}
    data["metadata"]["cacheState"] = "hit"
    data["metadata"]["cachedAt"] = NOW
    server.on("POST", "/v1/scrape", (200, {"success": True, "data": data, "warning": "slow"}))

    doc = app.scrape(
        "https://example.com",
        formats=[
            "markdown",
            ScreenshotFormat(full_page=True),
            JsonFormat(selectors={"title": "h1"}),
        ],
        only_main_content=True,
        render_js="auto",
        wait_for=250,
        max_age=1000,
    )

    assert server.body() == {
        "url": "https://example.com",
        "formats": [
            "markdown",
            {"type": "screenshot", "fullPage": True},
            {"type": "json", "selectors": {"title": "h1"}},
        ],
        "onlyMainContent": True,
        "renderJs": "auto",
        "waitForMs": 250,
        "maxAge": 1000,
    }
    request = server.requests[-1]
    assert request.headers["authorization"] == "Bearer test-key-0123456789"
    assert request.headers["user-agent"].startswith("buncrawl-python/")
    assert doc.markdown == "# Hello"
    assert doc.metadata.source_url == "https://example.com"
    assert doc.metadata.status_code == 200
    assert doc.metadata.cache_state == "hit"
    assert doc.metadata.cached_at.year == 2026
    assert doc.json_data == {"title": "Hello", "missing": None}
    assert doc.warning == "slow"


def test_scrape_keeps_fields_the_sdk_does_not_know(app, server):
    data = document("https://example.com")
    data["newField"] = 1
    server.on("POST", "/v1/scrape", (200, {"success": True, "data": data}))
    assert app.scrape("https://example.com").model_extra == {"newField": 1}


@pytest.mark.parametrize(
    ("status", "code", "error_type"),
    [
        (400, "INVALID_REQUEST", BadRequestError),
        (401, "UNAUTHORIZED", UnauthorizedError),
        (502, "PAGE_BLOCKED", ScrapeError),
        (504, "DEADLINE_EXCEEDED", ScrapeError),
    ],
)
def test_scrape_raises_typed_errors(app, server, status, code, error_type):
    body = {"success": False, "code": code, "error": "nope", "details": ["URL must be valid"]}
    server.on("POST", "/v1/scrape", (status, body))
    with pytest.raises(error_type) as caught:
        app.scrape("https://example.com")
    assert caught.value.status_code == status
    assert caught.value.code == code
    assert "URL must be valid" in str(caught.value)


def test_retries_a_full_queue_then_succeeds(app, server):
    server.on(
        "POST",
        "/v1/crawl",
        (429, {"code": "QUEUE_FULL", "error": "Job queue is full"}),
        (202, STARTED),
    )
    assert app.start_crawl("https://example.com").id == JOB_ID
    assert len(server.requests) == 2


def test_gives_up_after_max_retries(app, server):
    server.on("POST", "/v1/crawl", (429, {"code": "QUEUE_FULL", "error": "Job queue is full"}))
    with pytest.raises(RateLimitError):
        app.start_crawl("https://example.com")
    assert len(server.requests) == app.max_retries + 1


def test_retries_a_post_only_when_it_never_connected(app, server):
    server.on("POST", "/v1/scrape", httpx.ReadTimeout("slow"))
    with pytest.raises(buncrawl.BuncrawlError):
        app.scrape("https://example.com")
    assert len(server.requests) == 1

    server.on(
        "POST",
        "/v1/scrape",
        httpx.ConnectError("refused"),
        (200, {"success": True, "data": document("https://example.com")}),
    )
    assert app.scrape("https://example.com").markdown == "# Hello"


# --- Crawl ---------------------------------------------------------------------------------


def test_start_crawl_body(app, server):
    server.on("POST", "/v1/crawl", (202, STARTED))
    job = app.start_crawl(
        "https://example.com",
        limit=50,
        max_depth=2,
        path_prefix=False,
        scrape_options=ScrapeOptions(render_js=False, formats=["html"]),
        formats=["markdown"],
        webhook={"url": "https://hooks.example/x", "secret": "s" * 16, "events": ["progress"]},
    )
    assert server.body() == {
        "url": "https://example.com",
        "maxPages": 50,
        "maxDepth": 2,
        "pathPrefix": False,
        "scrapeOptions": {"formats": ["markdown"], "renderJs": False},
        "webhook": {"url": "https://hooks.example/x", "secret": "s" * 16, "events": ["progress"]},
    }
    assert job.state == "queued"


def test_crawl_waits_and_collects_every_page(app, server):
    pages = [
        {
            "url": f"https://example.com/{i}",
            "depth": 1,
            "state": "completed",
            "document": document(f"https://example.com/{i}"),
        }
        for i in range(3)
    ]
    first = job_status(
        "crawl",
        "completed",
        finishedAt=NOW,
        items=pages[:2],
        documents=[p["document"] for p in pages[:2]],
        next="http://internal:3000/v1/crawl/x?cursor=2&limit=100",
    )
    second = job_status(
        "crawl",
        "completed",
        finishedAt=NOW,
        items=pages[2:],
        documents=[pages[2]["document"]],
    )
    polls = iter(
        [job_status("crawl", "queued"), job_status("crawl", "running"), first, first, second]
    )
    server.on("POST", "/v1/crawl", (202, STARTED))
    server.on("GET", f"/v1/crawl/{JOB_ID}", lambda _: httpx.Response(200, json=next(polls)))

    job = app.crawl("https://example.com", limit=3, poll_interval=0)

    assert job.status == "completed" and job.done
    assert [d.metadata.source_url for d in job.data] == [p["url"] for p in pages]
    assert len(job.items) == 3
    assert job.next is None
    gets = [r for r in server.requests if r.method == "GET"]
    assert gets[0].url.params["limit"] == "1"  # polls stay cheap
    # The next page is requested from the configured host, not the one in the link.
    assert gets[-1].url.host == "bc.test"
    assert gets[-1].url.params["cursor"] == "2"


def test_get_status_without_pagination_returns_one_page(app, server):
    server.on(
        "GET", f"/v1/crawl/{JOB_ID}", (200, job_status("crawl", "running", next="/x?cursor=1"))
    )
    job = app.get_crawl_status(JOB_ID, paginate=False)
    assert job.status == "running" and not job.done
    assert job.next == "/x?cursor=1"
    assert len(server.requests) == 1


def test_wait_raises_when_the_job_runs_too_long(app, server):
    server.on("GET", f"/v1/crawl/{JOB_ID}", (200, job_status("crawl", "running")))
    with pytest.raises(JobTimeoutError) as caught:
        app.wait_crawl(JOB_ID, poll_interval=0.01, timeout=0.05)
    assert caught.value.job_id == JOB_ID


def test_failed_job_is_returned_with_its_error(app, server):
    error = {"code": "DEADLINE_EXCEEDED", "message": "Crawl timed out", "retryable": True}
    server.on(
        "GET",
        f"/v1/crawl/{JOB_ID}",
        (200, job_status("crawl", "failed", finishedAt=NOW, error=error)),
    )
    job = app.wait_crawl(JOB_ID, poll_interval=0)
    assert job.status == "failed"
    assert job.error.code == "DEADLINE_EXCEEDED"


def test_cancel_crawl(app, server):
    server.on(
        "DELETE",
        f"/v1/crawl/{JOB_ID}",
        (200, {"jobId": JOB_ID, "state": "cancelling", "requestedAt": NOW}),
    )
    assert app.cancel_crawl(JOB_ID).state == "cancelling"


def test_unknown_job_raises_not_found(app, server):
    server.on(
        "GET", f"/v1/crawl/{JOB_ID}", (404, {"code": "JOB_NOT_FOUND", "error": "Job not found"})
    )
    with pytest.raises(NotFoundError):
        app.get_crawl_status(JOB_ID)


def test_rejects_job_ids_that_would_change_the_path(app):
    with pytest.raises(ValueError):
        app.get_crawl_status("../scrape")


# --- Map -----------------------------------------------------------------------------------


def test_map_merges_links_across_pages(app, server):
    page_one = job_status(
        "map",
        "completed",
        finishedAt=NOW,
        urls=["https://a.com/", "https://a.com/x"],
        next="/v1/map/j?cursor=2&limit=100",
    )
    page_two = job_status(
        "map", "completed", finishedAt=NOW, urls=["https://a.com/x", "https://a.com/y"]
    )
    server.on("POST", "/v1/map", (202, dict(STARTED, type="map")))
    server.on("GET", f"/v1/map/{JOB_ID}", (200, page_one), (200, page_one), (200, page_two))

    result = app.map("https://a.com", limit=10, include_subdomains=True, poll_interval=0)

    assert server.body(0) == {"url": "https://a.com", "maxUrls": 10, "includeSubdomains": True}
    assert result.links == ["https://a.com/", "https://a.com/x", "https://a.com/y"]


# --- Batch scrape --------------------------------------------------------------------------


def test_batch_scrape_body_with_per_url_overrides(app, server):
    server.on("POST", "/v1/batch/scrape", (202, dict(STARTED, type="batch_scrape")))
    app.start_batch_scrape(
        ["https://a.com", {"url": "https://b.com", "render_js": True, "formats": ["html"]}],
        formats=["markdown"],
        only_main_content=True,
    )
    assert server.body() == {
        "requests": [
            {"url": "https://a.com", "formats": ["markdown"], "onlyMainContent": True},
            {
                "url": "https://b.com",
                "formats": ["html"],
                "onlyMainContent": True,
                "renderJs": True,
            },
        ]
    }


def test_batch_scrape_needs_a_url(app):
    with pytest.raises(ValueError):
        app.start_batch_scrape([])


def test_batch_scrape_splits_documents_and_errors(app, server):
    items = [
        {
            "itemId": ITEM_ID,
            "index": 0,
            "url": "https://a.com",
            "state": "completed",
            "document": document("https://a.com"),
        },
        {
            "itemId": ITEM_ID,
            "index": 1,
            "url": "https://b.com",
            "state": "failed",
            "error": {"code": "FETCH_FAILED", "message": "refused", "retryable": True},
        },
    ]
    server.on("POST", "/v1/batch/scrape", (202, dict(STARTED, type="batch_scrape")))
    server.on(
        "GET",
        f"/v1/batch/scrape/{JOB_ID}",
        (200, job_status("batch_scrape", "completed", finishedAt=NOW, items=items)),
    )

    job = app.batch_scrape(["https://a.com", "https://b.com"], poll_interval=0)

    assert [d.metadata.source_url for d in job.data] == ["https://a.com"]
    assert [(e.url, e.error.code) for e in job.errors] == [("https://b.com", "FETCH_FAILED")]


# --- Watch and artifacts -------------------------------------------------------------------

SSE = (
    f'event: snapshot\ndata: {{"jobId":"{JOB_ID}","type":"crawl","state":"running"}}\n\n'
    ": heartbeat\n\n"
    f'id: 4\nevent: page_completed\ndata: {{"url":"https://a.com/","state":"completed","depth":0}}\n\n'
    f'id: 5\nevent: state_changed\ndata: {{"state":"completed"}}\n\n'
)


def test_watch_streams_events_and_skips_heartbeats(app, server):
    server.on(
        "GET",
        f"/v1/crawl/{JOB_ID}/events",
        httpx.Response(200, text=SSE, headers={"content-type": "text/event-stream"}),
    )
    events = list(app.watch(JOB_ID, "crawl"))
    assert [e.event for e in events] == ["snapshot", "page_completed", "state_changed"]
    assert events[1].id == 4 and events[1].data["url"] == "https://a.com/"
    assert events[2].state == "completed"
    assert server.requests[-1].headers["accept"] == "text/event-stream"


def test_watch_resumes_after_a_dropped_connection(app, server):
    class Drops(httpx.SyncByteStream):
        def __iter__(self):
            yield b'id: 4\nevent: progress\ndata: {"progress":{}}\n\n'
            raise httpx.ReadError("connection reset")

    server.on(
        "GET",
        f"/v1/batch/scrape/{JOB_ID}/events",
        httpx.Response(200, stream=Drops()),
        httpx.Response(200, text='id: 5\nevent: state_changed\ndata: {"state":"completed"}\n\n'),
    )
    events = list(app.watch(JOB_ID, "batch_scrape", after=3))
    assert [e.id for e in events] == [4, 5]
    assert server.requests[0].headers["last-event-id"] == "3"
    assert server.requests[1].headers["last-event-id"] == "4"


def test_get_artifact(app, server):
    key = "c" * 32 + ".png"
    server.on("GET", f"/v1/artifacts/{key}", httpx.Response(200, content=b"\x89PNG"))
    assert app.get_artifact(f"artifact://{key}") == b"\x89PNG"
    with pytest.raises(ValueError):
        app.get_artifact("artifact://../secrets")
