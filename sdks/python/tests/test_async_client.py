from __future__ import annotations

import asyncio

import httpx
import pytest

from buncrawl import JobTimeoutError, ScrapeError

from .conftest import JOB_ID, NOW, document, job_status


async def test_scrape(async_app, server):
    server.on("POST", "/v1/scrape", (200, {"success": True, "data": document("https://a.com")}))
    doc = await async_app.scrape("https://a.com", formats=["markdown"], wait_for=10)
    assert doc.markdown == "# Hello"
    assert server.body() == {"url": "https://a.com", "formats": ["markdown"], "waitForMs": 10}


async def test_scrapes_run_concurrently(async_app, server):
    server.on(
        "POST",
        "/v1/scrape",
        lambda r: httpx.Response(200, json={"success": True, "data": document(r.read().decode())}),
    )
    docs = await asyncio.gather(*(async_app.scrape(f"https://a.com/{i}") for i in range(5)))
    assert len(docs) == 5


async def test_scrape_error(async_app, server):
    server.on(
        "POST", "/v1/scrape", (502, {"success": False, "code": "FETCH_FAILED", "error": "refused"})
    )
    with pytest.raises(ScrapeError):
        await async_app.scrape("https://a.com")


async def test_crawl_waits_for_completion(async_app, server):
    done = job_status("crawl", "completed", finishedAt=NOW, documents=[document("https://a.com")])
    server.on(
        "POST",
        "/v1/crawl",
        (202, {"jobId": JOB_ID, "type": "crawl", "state": "queued", "createdAt": NOW}),
    )
    server.on("GET", f"/v1/crawl/{JOB_ID}", (200, job_status("crawl", "running")), (200, done))
    job = await async_app.crawl("https://a.com", poll_interval=0)
    assert job.status == "completed"
    assert job.data[0].metadata.final_url == "https://a.com"


async def test_wait_timeout(async_app, server):
    server.on("GET", f"/v1/map/{JOB_ID}", (200, job_status("map", "running")))
    with pytest.raises(JobTimeoutError):
        await async_app.wait_map(JOB_ID, poll_interval=0.01, timeout=0.03)


async def test_watch(async_app, server):
    sse = (
        'id: 1\nevent: progress\ndata: {"progress":{"total":1}}\n\n'
        'id: 2\nevent: state_changed\ndata: {"state":"completed"}\n\n'
    )
    server.on("GET", f"/v1/map/{JOB_ID}/events", httpx.Response(200, text=sse))
    events = [event async for event in async_app.watch(JOB_ID, "map")]
    assert [e.event for e in events] == ["progress", "state_changed"]


async def test_get_artifact(async_app, server):
    key = "d" * 32 + ".png"
    server.on("GET", f"/v1/artifacts/{key}", httpx.Response(200, content=b"png"))
    assert await async_app.get_artifact(key) == b"png"
