# buncrawl for Python

The Python SDK for [buncrawl](https://github.com/urdadx/buncrawl): scrape, map, crawl and batch-scrape the web into Markdown, HTML and JSON. Sync and async clients, typed results, and method names you already know if you have used Firecrawl's SDK.

```bash
pip install buncrawl
```

Python 3.10 or later. You need a running buncrawl server:

```bash
docker run -p 3000:3000 ghcr.io/urdadx/buncrawl:latest
```

## Quickstart

```python
from buncrawl import Buncrawl

app = Buncrawl(api_url="http://localhost:3000")  # api_key="..." if the server has BUNCRAWL_API_KEY

doc = app.scrape("https://example.com", formats=["markdown", "links"])
print(doc.metadata.title)
print(doc.markdown)
```

`api_key` and `api_url` fall back to the `BUNCRAWL_API_KEY` and `BUNCRAWL_API_URL` environment variables, then to no key and `http://localhost:3000`.

## Scrape

```python
from buncrawl import JsonFormat, ScreenshotFormat

doc = app.scrape(
    "https://news.ycombinator.com",
    formats=[
        "markdown",
        ScreenshotFormat(full_page=True),
        JsonFormat(selectors={
            "titles": {"selector": ".titleline > a", "all": True},
            "links": {"selector": ".titleline > a", "attribute": "href", "all": True},
        }),
    ],
    only_main_content=True,
    render_js="auto",   # True, False or "auto"
    wait_for=500,       # ms to wait after load
    timeout=30_000,     # ms
    max_age=3_600_000,  # accept a cached result up to an hour old
)
doc.json_data["titles"]
doc.screenshot          # a data URL
```

The formats are `markdown`, `html`, `rawHtml`, `links`, `screenshots`, `branding`, and a `json` format that extracts fields with CSS selectors. Pass a format as a string, a model (`ScreenshotFormat`, `JsonFormat`) or a dict in the API's own shape.

## Crawl

```python
job = app.crawl("https://docs.example.com", limit=50, max_depth=3, formats=["markdown"])
for page in job.data:
    print(page.metadata.final_url, len(page.markdown or ""))
```

`crawl` waits for the job and returns every page. To run it in the background:

```python
started = app.start_crawl("https://docs.example.com", limit=500)
status = app.get_crawl_status(started.id)   # status.status, status.completed, status.total
job = app.wait_crawl(started.id, timeout=600)
app.cancel_crawl(started.id)
```

Use `scrape_options=ScrapeOptions(...)` for page options other than `formats` and `only_main_content`. `include_subdomains`, `path_prefix`, `max_bytes` and `job_timeout_ms` limit what the crawl follows.

## Map

```python
result = app.map("https://example.com", limit=1000)
print(result.links)
```

`start_map`, `get_map_status`, `wait_map` and `cancel_map` work as they do for crawls.

## Batch scrape

```python
job = app.batch_scrape(
    ["https://example.com", "https://example.org", {"url": "https://spa.example", "render_js": True}],
    formats=["markdown"],
)
job.data     # the documents, in request order
job.errors   # the items that failed, each with .url and .error
```

A dict entry can override the shared options for that URL. `start_batch_scrape`, `get_batch_scrape_status`, `wait_batch_scrape` and `cancel_batch_scrape` are there too. Here `wait_timeout` is how long to wait in seconds, and `timeout` is the per-page scrape timeout in ms.

## Watch a job

`watch` streams a job's events as they happen. It reconnects where it left off if the connection drops, and stops when the job finishes.

```python
started = app.start_crawl("https://example.com", limit=100)
for event in app.watch(started.id, "crawl"):
    if event.event == "page_completed":
        print(event.data["url"], event.data["state"])
    elif event.event == "progress":
        print(event.data["progress"])
```

Webhooks are an option on every job: `webhook={"url": "https://you.example/hook", "secret": "at-least-16-chars"}`.

## Screenshots in job results

A crawl or batch stores screenshots as artifacts, so `document.screenshot` is an `artifact://` reference there. Download it with:

```python
png = app.get_artifact(page.screenshot)
```

## Async

```python
import asyncio
from buncrawl import AsyncBuncrawl

async def main():
    async with AsyncBuncrawl() as app:
        docs = await asyncio.gather(*(app.scrape(url) for url in ["https://a.example", "https://b.example"]))
        async for event in app.watch((await app.start_map("https://example.com")).id, "map"):
            print(event.event)

asyncio.run(main())
```

## Errors

Every error is a `BuncrawlError` with `.status_code`, `.code` (such as `FETCH_FAILED` or `PAGE_BLOCKED`) and `.details`. The subclasses are `BadRequestError` (400), `UnauthorizedError` (401), `NotFoundError` (404), `RateLimitError` (429), `ScrapeError` (502, 504) and `ServerError`. A `wait_*` call that runs out of time raises `JobTimeoutError`, and the job keeps running.

Requests are retried up to `max_retries` times (default 3) when the queue is full (429), the renderer is unavailable (503) or the server cannot be reached.

## Coming from Firecrawl

The method names and most options match Firecrawl's v2 SDK. The differences:

- `map` runs as a job and returns `.links` as plain URLs.
- There is no `search`, `extract` or `actions`. Structured data comes from the `json` format's CSS selectors instead of an LLM prompt.
- `render_js`, `max_depth`, `max_bytes`, `path_prefix` and `include_subdomains` are buncrawl's own crawl controls.

If you would rather keep the Firecrawl SDK, point it at `/v2` on your server; see the [migration guide](https://buncrawl.urdadx.com/sdks/migrate-from-firecrawl).

## Development

```bash
cd sdks/python
uv venv && uv pip install -e '.[test]'
.venv/bin/pytest                                              # unit tests, no server needed
BUNCRAWL_API_URL=http://localhost:3000 .venv/bin/pytest -m integration
```
