"""End-to-end tests against a real server. They run only when BUNCRAWL_API_URL is set:

    BUNCRAWL_API_URL=http://localhost:3000 pytest -m integration

BUNCRAWL_TEST_URL picks the site to scrape (default https://example.com)."""

from __future__ import annotations

import os

import pytest

import buncrawl

pytestmark = pytest.mark.integration

API_URL = os.environ.get("BUNCRAWL_API_URL")
SITE = os.environ.get("BUNCRAWL_TEST_URL", "https://example.com")


@pytest.fixture
def live(monkeypatch):
    if not API_URL:
        pytest.skip("set BUNCRAWL_API_URL to run integration tests")
    # The suite's autouse fixture clears these; restore them for the real server.
    monkeypatch.setenv("BUNCRAWL_API_URL", API_URL)
    if "BUNCRAWL_TEST_API_KEY" in os.environ:
        monkeypatch.setenv("BUNCRAWL_API_KEY", os.environ["BUNCRAWL_TEST_API_KEY"])
    with buncrawl.Buncrawl() as app:
        yield app


@pytest.fixture
async def live_async(live):
    async with buncrawl.AsyncBuncrawl(api_key=live.api_key, api_url=live.api_url) as app:
        yield app


def test_scrape(live):
    doc = live.scrape(
        SITE, formats=["markdown", "links", buncrawl.JsonFormat(selectors={"h1": "h1"})]
    )
    assert doc.markdown
    assert doc.metadata.status_code == 200
    assert isinstance(doc.links, list)
    assert "h1" in (doc.json_data or {})


def test_invalid_request_is_a_bad_request(live):
    with pytest.raises(buncrawl.BadRequestError) as caught:
        live.scrape("ftp://example.com")
    assert caught.value.code == "INVALID_REQUEST"


def test_map(live):
    result = live.map(SITE, limit=5, timeout=120)
    assert result.status == "completed"
    assert result.links


def test_crawl_and_watch(live):
    started = live.start_crawl(SITE, limit=2, formats=["markdown"])
    events = [event.event for event in live.watch(started.id, "crawl")]
    assert events[0] == "snapshot"
    job = live.wait_crawl(started.id, timeout=120)
    assert job.status == "completed"
    assert job.data and job.data[0].markdown


def test_batch_scrape(live):
    job = live.batch_scrape([SITE, SITE + "/?b=1"], formats=["markdown"], wait_timeout=120)
    assert job.status == "completed"
    assert len(job.items) == 2
    assert len(job.data) + len(job.errors) == 2


def test_cancel(live):
    started = live.start_crawl(SITE, limit=50)
    assert live.cancel_crawl(started.id).state in ("cancelling", "cancelled", "completed", "failed")


def test_unknown_job(live):
    with pytest.raises(buncrawl.NotFoundError):
        live.get_crawl_status("job_" + "0" * 32)


async def test_async_scrape(live_async):
    doc = await live_async.scrape(SITE)
    assert doc.markdown
