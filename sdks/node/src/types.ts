/**
 * Request and response types of buncrawl's `/v1` API. They mirror `@buncrawl/contracts`, so the
 * SDK has no runtime dependencies; `test/contracts.test.ts` fails if the two drift apart.
 */

// ---------------------------------------------------------------------------------------------
// Scrape
// ---------------------------------------------------------------------------------------------

export interface ScreenshotFormat {
  type: "screenshot";
  fullPage?: boolean;
  viewport?: { width: number; height: number };
}

/**
 * Selector-based structured extraction. A field is a CSS selector string (the first match's text)
 * or an object that reads an attribute, collects every match, or builds a nested record per match.
 */
export type JsonSelector =
  | string
  | { selector: string; attribute?: string; all?: boolean; fields?: JsonSelectors };
export type JsonSelectors = { [field: string]: JsonSelector };

export interface JsonFormat {
  type: "json";
  selectors: JsonSelectors;
}

export type ScrapeFormat =
  | "markdown"
  | "html"
  | "rawHtml"
  | "links"
  | "screenshots"
  | "branding"
  | ScreenshotFormat
  | JsonFormat;

/** Options for scraping one page; everything in a scrape request except the URL. */
export interface ScrapeOptions {
  /** What to return; defaults to `["markdown"]` on the server. */
  formats?: ScrapeFormat[];
  /** Render with a browser: always, never, or `"auto"` when the fetched HTML needs it. */
  renderJs?: boolean | "auto";
  onlyMainContent?: boolean;
  /** Extra time to wait after the page loads, up to 30000 ms. */
  waitForMs?: number;
  /** Server-side deadline for this page, up to 120000 ms (default 30000). */
  timeout?: number;
  /** Accept a cached result at most this many ms old; 0 (default) always scrapes fresh. */
  maxAge?: number;
  /** Store a successful result for later `maxAge` requests; defaults to true. */
  storeInCache?: boolean;
}

export interface ScrapeRequest extends ScrapeOptions {
  url: string;
}

export interface BrandingComponent {
  background?: string;
  textColor?: string;
  borderColor?: string;
  borderRadius?: string;
  shadow?: string;
}

/** A page's visual identity, measured from computed styles. Colors are hex strings. */
export interface BrandingProfile {
  colorScheme?: "light" | "dark";
  brandName?: string;
  logo?: string | null;
  colors?: {
    primary?: string;
    secondary?: string;
    accent?: string;
    background?: string;
    textPrimary?: string;
    textSecondary?: string;
    link?: string;
  };
  fonts?: { family: string }[];
  typography?: {
    fontFamilies?: { primary?: string; heading?: string; code?: string };
    fontStacks?: { primary?: string[]; heading?: string[]; code?: string[] };
    fontSizes?: { h1?: string; h2?: string; h3?: string; body?: string };
    lineHeights?: { heading?: number; body?: number };
    fontWeights?: { regular?: number; bold?: number };
  };
  spacing?: { baseUnit?: number; borderRadius?: string };
  components?: {
    buttonPrimary?: BrandingComponent;
    buttonSecondary?: BrandingComponent;
    input?: BrandingComponent;
  };
  images?: {
    logo?: string | null;
    logoHref?: string | null;
    logoAlt?: string | null;
    favicon?: string | null;
    ogImage?: string | null;
  };
}

export interface DocumentMetadata {
  sourceURL: string;
  finalURL: string;
  title?: string;
  statusCode: number;
  contentType?: string;
  renderer: string;
  /** Present when the request set `maxAge`: whether the result came from the cache. */
  cacheState?: "hit" | "miss";
  /** When a cached result was originally scraped (ISO 8601); only on cache hits. */
  cachedAt?: string;
}

/** A scraped page. Only the formats that were requested are present. */
export interface Document {
  markdown?: string;
  html?: string;
  rawHtml?: string;
  links?: string[];
  /** A PNG data URL, or an `artifact://<key>` reference in job results (see `getArtifact`). */
  screenshot?: string;
  branding?: BrandingProfile;
  /** Values extracted by the `json` format's selectors; missing matches are null. */
  json?: Record<string, unknown>;
  metadata: DocumentMetadata;
  /** Set when the page was scraped but something was off, such as a fallback renderer. */
  warning?: string;
}

// ---------------------------------------------------------------------------------------------
// Jobs: map, crawl and batch scrape
// ---------------------------------------------------------------------------------------------

export type JobType = "batch_scrape" | "map" | "crawl";
export type JobState = "queued" | "running" | "completed" | "failed" | "cancelling" | "cancelled";
export type TerminalJobState = "completed" | "failed" | "cancelled";

export type WebhookEvent = "state_changed" | "progress" | "item_completed" | "page_completed" | "error";

export interface Webhook {
  /** HTTPS endpoint that receives signed event deliveries. */
  url: string;
  /** 16–256 characters, used to sign each delivery. */
  secret: string;
  /** Which events to deliver; all of them when omitted. */
  events?: WebhookEvent[];
}

export interface JobError {
  code: string;
  message: string;
  retryable: boolean;
  details?: Record<string, unknown>;
}

export interface JobProgress {
  total: number;
  queued: number;
  running: number;
  succeeded: number;
  failed: number;
  cancelled: number;
}

export interface JobLimits {
  maxItems: number;
  timeoutMs: number;
}

/** Shared by map and crawl. */
export interface DiscoveryOptions {
  /** Link depth to follow from the start URL (0 is the start page only). */
  maxDepth?: number;
  /** Stop after downloading this many bytes in total. */
  maxBytes?: number;
  /** Server-side deadline for the whole job, in ms. */
  timeoutMs?: number;
  includeSubdomains?: boolean;
  /** Only follow URLs under the start URL's path. */
  pathPrefix?: boolean;
  webhook?: Webhook;
}

export interface MapOptions extends DiscoveryOptions {
  /** Stop after discovering this many URLs. */
  maxUrls?: number;
}

export interface CrawlOptions extends DiscoveryOptions {
  /** Stop after scraping this many pages. */
  maxPages?: number;
  /** How each crawled page is scraped. */
  scrapeOptions?: ScrapeOptions;
}

export interface BatchScrapeOptions {
  /** Applied to every URL given as a string; a request object keeps its own options. */
  options?: ScrapeOptions;
  webhook?: Webhook;
}

/** What starting a job returns. */
export interface JobSubmission {
  jobId: string;
  type: JobType;
  state: "queued";
  createdAt: string;
}

export interface JobCancellation {
  jobId: string;
  state: "cancelling" | "cancelled";
  requestedAt: string;
}

interface JobStatusBase {
  jobId: string;
  state: JobState;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  finishedAt?: string;
  cancellationRequestedAt?: string;
  error?: JobError;
  progress: JobProgress;
  limits: JobLimits;
  /** URL of the next page of results; absent once every result is loaded. */
  next?: string;
}

/** One URL a map or crawl visited. */
export interface DiscoveryItem {
  url: string;
  finalUrl: string | null;
  depth: number;
  state: string;
  document?: Document;
  error?: JobError;
}

export interface MapJob extends JobStatusBase {
  type: "map";
  items: DiscoveryItem[];
  /** Every URL discovered so far, deduplicated. */
  urls: string[];
}

export interface CrawlJob extends JobStatusBase {
  type: "crawl";
  items: DiscoveryItem[];
  /** The scraped pages. */
  documents: Document[];
}

export type BatchScrapeItem =
  | { itemId: string; index: number; url: string; state: "queued" | "running" }
  | { itemId: string; index: number; url: string; state: "completed"; document: Document }
  | { itemId: string; index: number; url: string; state: "failed"; error: JobError }
  | { itemId: string; index: number; url: string; state: "cancelled" };

export interface BatchScrapeJob extends JobStatusBase {
  type: "batch_scrape";
  /** One entry per requested URL, in request order. */
  items: BatchScrapeItem[];
}

export type Job = MapJob | CrawlJob | BatchScrapeJob;

// ---------------------------------------------------------------------------------------------
// Job events (server-sent events)
// ---------------------------------------------------------------------------------------------

interface JobEventBase {
  jobId: string;
  sequence: number;
  timestamp: string;
}

export type JobEvent =
  | {
      /** The job's state when the stream opened; sent first unless resuming. */
      event: "snapshot";
      jobId: string;
      type: JobType;
      state: JobState;
      progress: JobProgress;
      error?: JobError;
    }
  | (JobEventBase & { event: "state_changed"; state: JobState })
  | (JobEventBase & { event: "progress"; progress: JobProgress })
  | (JobEventBase & { event: "item_completed"; itemId: string; index: number })
  | (JobEventBase & {
      event: "page_completed";
      url: string;
      depth: number;
      state: "completed" | "failed";
      finalUrl?: string;
      error?: JobError;
    })
  | (JobEventBase & { event: "error"; error: JobError });

// ---------------------------------------------------------------------------------------------
// Client options
// ---------------------------------------------------------------------------------------------

export interface BuncrawlOptions {
  /** Base URL of your buncrawl server; defaults to `BUNCRAWL_API_URL` or http://localhost:3000. */
  apiUrl?: string;
  /** Sent as a Bearer token; defaults to `BUNCRAWL_API_KEY`. Omit if the server needs no key. */
  apiKey?: string;
  /** Client-side deadline per HTTP request in ms; defaults to 130000 (above the server's max). */
  timeoutMs?: number;
  /** Retries for rate limits, unavailable servers and network errors; defaults to 2. */
  maxRetries?: number;
  /** Extra headers sent with every request. */
  headers?: Record<string, string>;
  /** A custom fetch, for proxies or tests. */
  fetch?: typeof globalThis.fetch;
}

export interface RequestOptions {
  signal?: AbortSignal;
}

export interface PaginationOptions extends RequestOptions {
  /** Follow `next` links and return every result; defaults to true. */
  autoPaginate?: boolean;
  /** Stop after this many pages of results when auto-paginating. */
  maxPages?: number;
  /** Results per page, 1–100 (server default 100). */
  limit?: number;
  /** Start at this result index. */
  cursor?: number;
}

export interface WaitOptions extends RequestOptions {
  /** How often to check the job, in ms; defaults to 2000. */
  pollInterval?: number;
  /** Give up waiting after this many ms (the job keeps running); waits indefinitely by default. */
  timeout?: number;
}

export interface WatchOptions extends RequestOptions {
  /** Resume after this event sequence number instead of starting with a snapshot. */
  after?: number;
}
