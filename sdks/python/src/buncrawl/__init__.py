"""buncrawl: scrape, map, crawl and batch-scrape the web into Markdown, HTML and JSON.

>>> from buncrawl import Buncrawl
>>> app = Buncrawl(api_url="http://localhost:3000")
>>> app.scrape("https://example.com").markdown
"""

from ._version import __version__
from .async_client import AsyncBuncrawl
from .client import Buncrawl
from .errors import (
    BadRequestError,
    BuncrawlError,
    JobTimeoutError,
    NotFoundError,
    RateLimitError,
    ScrapeError,
    ServerError,
    UnauthorizedError,
)
from .types import (
    BatchItem,
    BatchScrapeJob,
    CancelResponse,
    CrawlJob,
    Document,
    DocumentMetadata,
    JobError,
    JobEvent,
    JobProgress,
    JobStarted,
    JsonFormat,
    MapJob,
    PageResult,
    ScrapeOptions,
    ScreenshotFormat,
    Viewport,
    WebhookConfig,
)

__all__ = [
    "__version__",
    "AsyncBuncrawl",
    "BadRequestError",
    "BatchItem",
    "BatchScrapeJob",
    "Buncrawl",
    "BuncrawlError",
    "CancelResponse",
    "CrawlJob",
    "Document",
    "DocumentMetadata",
    "JobError",
    "JobEvent",
    "JobProgress",
    "JobStarted",
    "JobTimeoutError",
    "JsonFormat",
    "MapJob",
    "NotFoundError",
    "PageResult",
    "RateLimitError",
    "ScrapeError",
    "ScrapeOptions",
    "ScreenshotFormat",
    "ServerError",
    "UnauthorizedError",
    "Viewport",
    "WebhookConfig",
]
