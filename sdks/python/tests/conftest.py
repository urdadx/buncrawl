from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any

import httpx
import pytest

import buncrawl
import buncrawl._core

JOB_ID = "job_" + "a" * 32
ITEM_ID = "item_" + "b" * 32
NOW = "2026-12-22T10:00:00.000Z"


def document(url: str, markdown: str = "# Hello") -> dict[str, Any]:
    return {
        "markdown": markdown,
        "metadata": {
            "sourceURL": url,
            "finalURL": url,
            "statusCode": 200,
            "renderer": "fetch",
            "title": "Hello",
        },
    }


def job_status(kind: str, state: str, **extra: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "jobId": JOB_ID,
        "type": kind,
        "state": state,
        "createdAt": NOW,
        "updatedAt": NOW,
        "progress": {
            "total": 2,
            "queued": 0,
            "running": 0,
            "succeeded": 2 if state == "completed" else 0,
            "failed": 0,
            "cancelled": 0,
        },
        "limits": {"maxItems": 10, "timeoutMs": 120000},
        "items": [],
    }
    if state != "queued":
        body["startedAt"] = NOW
    body.update(extra)
    return body


class FakeServer:
    """Routes requests to handlers by (method, path) and records every request it saw."""

    def __init__(self) -> None:
        self.routes: dict[tuple, Callable[[httpx.Request], httpx.Response]] = {}
        self.requests: list[httpx.Request] = []

    def on(self, method: str, path: str, *responses: Any) -> None:
        """Each call returns the next response; the last one repeats. A response is a
        (status, body) tuple, an httpx.Response, a callable, or an exception to raise."""
        queue = list(responses)

        def handler(request: httpx.Request) -> httpx.Response:
            response = queue.pop(0) if len(queue) > 1 else queue[0]
            if isinstance(response, Exception):
                raise response
            if callable(response):
                return response(request)
            if isinstance(response, httpx.Response):
                return response
            status, body = response
            return httpx.Response(status, json=body)

        self.routes[(method, path)] = handler

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        handler = self.routes.get((request.method, request.url.path))
        if handler is None:
            return httpx.Response(404, json={"code": "NOT_ROUTED", "error": request.url.path})
        return handler(request)

    def body(self, index: int = -1) -> Any:
        return json.loads(self.requests[index].content)

    def last(self, method: str, path: str) -> httpx.Request | None:
        matches = [r for r in self.requests if r.method == method and r.url.path == path]
        return matches[-1] if matches else None


@pytest.fixture(autouse=True)
def no_backoff(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(buncrawl._core, "retry_delay", lambda *_args, **_kwargs: 0)
    monkeypatch.delenv("BUNCRAWL_API_KEY", raising=False)
    monkeypatch.delenv("BUNCRAWL_API_URL", raising=False)


@pytest.fixture
def server() -> FakeServer:
    return FakeServer()


@pytest.fixture
def app(server: FakeServer):
    client = buncrawl.Buncrawl(
        api_key="test-key-0123456789",
        api_url="http://bc.test/",
        http_client=httpx.Client(transport=httpx.MockTransport(server)),
    )
    yield client
    client.close()


@pytest.fixture
async def async_app(server: FakeServer):
    client = buncrawl.AsyncBuncrawl(
        api_key="test-key-0123456789",
        api_url="http://bc.test",
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(server)),
    )
    yield client
    await client.close()
