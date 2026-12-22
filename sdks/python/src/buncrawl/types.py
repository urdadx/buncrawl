"""Request options and response models. Fields are snake_case; the wire format is camelCase."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

JobType = Literal["batch_scrape", "map", "crawl"]
JobState = Literal["queued", "running", "completed", "failed", "cancelling", "cancelled"]
TERMINAL_STATES: frozenset[str] = frozenset({"completed", "failed", "cancelled"})

FormatName = Literal["markdown", "html", "rawHtml", "links", "screenshots", "branding"]
WebhookEvent = Literal["state_changed", "progress", "item_completed", "page_completed", "error"]


class _Model(BaseModel):
    # Unknown fields are kept, so a newer server never breaks an older SDK.
    model_config = ConfigDict(
        alias_generator=to_camel, populate_by_name=True, extra="allow", protected_namespaces=()
    )


# --- Formats -------------------------------------------------------------------------------


class Viewport(_Model):
    width: int
    height: int


class ScreenshotFormat(_Model):
    """A screenshot with options; plain ``"screenshots"`` takes the defaults."""

    type: Literal["screenshot"] = "screenshot"
    full_page: bool | None = None
    viewport: Viewport | None = None


JsonSelector = str | dict[str, Any]


class JsonFormat(_Model):
    """Selector-based extraction: each field is a CSS selector, or an object such as
    ``{"selector": "a", "attribute": "href", "all": True}`` or one with nested ``fields``."""

    type: Literal["json"] = "json"
    selectors: dict[str, JsonSelector]


FormatOption = FormatName | str | ScreenshotFormat | JsonFormat | dict[str, Any]


class ScrapeOptions(_Model):
    """Per-page options, used by ``crawl(scrape_options=...)`` and ``batch_scrape``."""

    formats: list[FormatOption] | None = None
    only_main_content: bool | None = None
    render_js: bool | Literal["auto"] | None = None
    wait_for: int | None = Field(default=None, alias="waitForMs")
    timeout: int | None = None
    max_age: int | None = None
    store_in_cache: bool | None = None


class WebhookConfig(_Model):
    """Signed job notifications. ``secret`` is 16-256 characters; ``url`` must be HTTPS."""

    url: str
    secret: str
    events: list[WebhookEvent] | None = None


# --- Documents -----------------------------------------------------------------------------


class DocumentMetadata(_Model):
    source_url: str = Field(alias="sourceURL")
    final_url: str = Field(alias="finalURL")
    status_code: int
    renderer: str
    title: str | None = None
    content_type: str | None = None
    cache_state: Literal["hit", "miss"] | None = None
    cached_at: datetime | None = None


class Document(_Model):
    metadata: DocumentMetadata
    markdown: str | None = None
    html: str | None = None
    raw_html: str | None = None
    links: list[str] | None = None
    screenshot: str | None = None
    """A data URL from ``scrape``; an ``artifact://`` reference in job results
    (read it with ``get_artifact``)."""
    branding: dict[str, Any] | None = None
    json_: dict[str, Any] | None = Field(default=None, alias="json")
    warning: str | None = None
    """Set by ``scrape`` when the server returned a warning with the result."""

    @property
    def json_data(self) -> dict[str, Any] | None:
        """Values extracted by the ``json`` format; missing matches are ``None``."""
        return self.json_


# --- Jobs ----------------------------------------------------------------------------------


class JobError(_Model):
    code: str
    message: str
    retryable: bool = False
    details: dict[str, Any] | None = None


class JobProgress(_Model):
    total: int = 0
    queued: int = 0
    running: int = 0
    succeeded: int = 0
    failed: int = 0
    cancelled: int = 0


class JobLimits(_Model):
    max_items: int
    timeout_ms: int


class JobStarted(_Model):
    """Returned by the ``start_*`` methods; pass ``id`` to ``get_*_status``, ``wait_*`` or
    ``watch``."""

    id: str = Field(alias="jobId")
    type: JobType
    state: JobState
    created_at: datetime


class CancelResponse(_Model):
    id: str = Field(alias="jobId")
    state: Literal["cancelling", "cancelled", "completed", "failed"] | None = None
    requested_at: datetime


class _JobStatus(_Model):
    id: str = Field(alias="jobId")
    type: JobType
    status: JobState = Field(alias="state")
    created_at: datetime
    updated_at: datetime
    started_at: datetime | None = None
    finished_at: datetime | None = None
    cancellation_requested_at: datetime | None = None
    error: JobError | None = None
    progress: JobProgress = Field(default_factory=JobProgress)
    limits: JobLimits | None = None
    next: str | None = None
    """Set when this is one page of a longer result; the SDK follows it unless
    ``paginate=False``."""

    @property
    def done(self) -> bool:
        return self.status in TERMINAL_STATES

    @property
    def total(self) -> int:
        return self.progress.total

    @property
    def completed(self) -> int:
        return self.progress.succeeded

    @property
    def failed(self) -> int:
        return self.progress.failed


class PageResult(_Model):
    """One URL a map or crawl visited."""

    url: str
    final_url: str | None = None
    depth: int
    state: str
    document: Document | None = None
    error: JobError | None = None


class CrawlJob(_JobStatus):
    items: list[PageResult] = Field(default_factory=list)
    data: list[Document] = Field(default_factory=list, alias="documents")
    """The scraped pages, in crawl order."""


class MapJob(_JobStatus):
    items: list[PageResult] = Field(default_factory=list)
    links: list[str] = Field(default_factory=list, alias="urls")
    """Every URL found, after redirects, without duplicates."""


class BatchItem(_Model):
    item_id: str
    index: int
    url: str
    state: str
    document: Document | None = None
    error: JobError | None = None


class BatchScrapeJob(_JobStatus):
    items: list[BatchItem] = Field(default_factory=list)

    @property
    def data(self) -> list[Document]:
        """The documents of the items that succeeded, in request order."""
        return [item.document for item in self.items if item.document is not None]

    @property
    def errors(self) -> list[BatchItem]:
        return [item for item in self.items if item.state == "failed"]


class JobEvent(_Model):
    """One server-sent event from ``watch``: ``snapshot`` first, then ``state_changed``,
    ``progress``, ``item_completed``, ``page_completed`` or ``error``."""

    event: str
    id: int | None = None
    data: dict[str, Any] = Field(default_factory=dict)

    @property
    def state(self) -> str | None:
        return self.data.get("state")
