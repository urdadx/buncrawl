import { BuncrawlError, BuncrawlTimeoutError } from "./errors.js";
import { readServerSentEvents } from "./sse.js";
import type {
  BatchScrapeJob,
  BatchScrapeOptions,
  BuncrawlOptions,
  CrawlJob,
  CrawlOptions,
  Document,
  Job,
  JobCancellation,
  JobEvent,
  JobSubmission,
  JobType,
  MapJob,
  MapOptions,
  PaginationOptions,
  RequestOptions,
  ScrapeOptions,
  ScrapeRequest,
  WaitOptions,
  WatchOptions,
} from "./types.js";

const DEFAULT_API_URL = "http://localhost:3000";
const DEFAULT_TIMEOUT_MS = 130_000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_POLL_INTERVAL_MS = 2_000;
const MAX_WATCH_RECONNECTS = 5;
const TERMINAL_STATES: readonly string[] = ["completed", "failed", "cancelled"];

const JOB_PATHS: Record<JobType, string> = {
  map: "/v1/map",
  crawl: "/v1/crawl",
  batch_scrape: "/v1/batch/scrape",
};

type JobOf<T extends JobType> = Extract<Job, { type: T }>;

interface HttpRequest extends RequestOptions {
  method: "GET" | "POST" | "DELETE";
  path: string;
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  /** Return the raw response instead of parsing JSON (for streams and artifacts). */
  raw?: boolean;
  /** Skip the per-request deadline, for event streams that stay open. */
  noTimeout?: boolean;
}

/**
 * Client for a buncrawl server.
 *
 * ```ts
 * const buncrawl = new Buncrawl({ apiUrl: "http://localhost:3000", apiKey: "..." });
 * const doc = await buncrawl.scrape("https://example.com", { formats: ["markdown"] });
 * ```
 */
export class Buncrawl {
  readonly apiUrl: string;
  private readonly apiKey?: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly headers: Record<string, string>;
  private readonly fetchImpl: typeof globalThis.fetch;

  constructor(options: BuncrawlOptions = {}) {
    const env = readEnv();
    this.apiUrl = (options.apiUrl ?? env.BUNCRAWL_API_URL ?? DEFAULT_API_URL).replace(/\/+$/, "");
    this.apiKey = options.apiKey ?? env.BUNCRAWL_API_KEY ?? undefined;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.headers = options.headers ?? {};
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  // -------------------------------------------------------------------------------------------
  // Scrape
  // -------------------------------------------------------------------------------------------

  /** Scrapes one page and returns it in the requested formats. */
  async scrape(url: string, options: ScrapeOptions & RequestOptions = {}): Promise<Document> {
    const { signal, ...scrapeOptions } = options;
    const response = await this.request<{ data: Document; warning?: string }>({
      method: "POST",
      path: "/v1/scrape",
      body: { url, ...scrapeOptions },
      signal,
    });
    return response.warning ? { ...response.data, warning: response.warning } : response.data;
  }

  // -------------------------------------------------------------------------------------------
  // Map
  // -------------------------------------------------------------------------------------------

  /** Discovers a site's URLs and waits for the result. */
  async map(url: string, options: MapOptions & WaitOptions = {}): Promise<MapJob> {
    const { signal, pollInterval, timeout, ...mapOptions } = options;
    const { jobId } = await this.startMap(url, { ...mapOptions, signal });
    return this.waitForJob("map", jobId, { signal, pollInterval, timeout });
  }

  /** Starts discovering a site's URLs; check on it with `getMapStatus` or `watch`. */
  startMap(url: string, options: MapOptions & RequestOptions = {}): Promise<JobSubmission> {
    const { signal, ...body } = options;
    return this.submit("map", { url, ...body }, signal);
  }

  getMapStatus(jobId: string, options?: PaginationOptions): Promise<MapJob> {
    return this.getJobStatus("map", jobId, options);
  }

  cancelMap(jobId: string, options?: RequestOptions): Promise<JobCancellation> {
    return this.cancelJob("map", jobId, options);
  }

  // -------------------------------------------------------------------------------------------
  // Crawl
  // -------------------------------------------------------------------------------------------

  /** Crawls a site, scraping each page, and waits for every result. */
  async crawl(url: string, options: CrawlOptions & WaitOptions = {}): Promise<CrawlJob> {
    const { signal, pollInterval, timeout, ...crawlOptions } = options;
    const { jobId } = await this.startCrawl(url, { ...crawlOptions, signal });
    return this.waitForJob("crawl", jobId, { signal, pollInterval, timeout });
  }

  /** Starts a crawl; check on it with `getCrawlStatus` or `watch`. */
  startCrawl(url: string, options: CrawlOptions & RequestOptions = {}): Promise<JobSubmission> {
    const { signal, ...body } = options;
    return this.submit("crawl", { url, ...body }, signal);
  }

  getCrawlStatus(jobId: string, options?: PaginationOptions): Promise<CrawlJob> {
    return this.getJobStatus("crawl", jobId, options);
  }

  cancelCrawl(jobId: string, options?: RequestOptions): Promise<JobCancellation> {
    return this.cancelJob("crawl", jobId, options);
  }

  // -------------------------------------------------------------------------------------------
  // Batch scrape
  // -------------------------------------------------------------------------------------------

  /** Scrapes many URLs (up to 1000) as one job and waits for every result. */
  async batchScrape(
    urls: (string | ScrapeRequest)[],
    options: BatchScrapeOptions & WaitOptions = {},
  ): Promise<BatchScrapeJob> {
    const { signal, pollInterval, timeout, ...batchOptions } = options;
    const { jobId } = await this.startBatchScrape(urls, { ...batchOptions, signal });
    return this.waitForJob("batch_scrape", jobId, { signal, pollInterval, timeout });
  }

  /** Starts a batch scrape; check on it with `getBatchScrapeStatus` or `watch`. */
  startBatchScrape(
    urls: (string | ScrapeRequest)[],
    options: BatchScrapeOptions & RequestOptions = {},
  ): Promise<JobSubmission> {
    const { signal, options: shared, webhook } = options;
    const requests = urls.map((entry) =>
      typeof entry === "string" ? { ...shared, url: entry } : entry,
    );
    return this.submit("batch_scrape", { requests, ...(webhook ? { webhook } : {}) }, signal);
  }

  getBatchScrapeStatus(jobId: string, options?: PaginationOptions): Promise<BatchScrapeJob> {
    return this.getJobStatus("batch_scrape", jobId, options);
  }

  cancelBatchScrape(jobId: string, options?: RequestOptions): Promise<JobCancellation> {
    return this.cancelJob("batch_scrape", jobId, options);
  }

  // -------------------------------------------------------------------------------------------
  // Events and artifacts
  // -------------------------------------------------------------------------------------------

  /**
   * Streams a job's events as they happen, ending once the job finishes. Reconnects from the
   * last event if the connection drops.
   *
   * ```ts
   * const { jobId } = await buncrawl.startCrawl("https://example.com");
   * for await (const event of buncrawl.watch(jobId, { kind: "crawl" })) {
   *   if (event.event === "page_completed") console.log(event.url);
   * }
   * ```
   */
  async *watch(
    jobId: string,
    options: WatchOptions & { kind: JobType },
  ): AsyncGenerator<JobEvent, void, undefined> {
    let after = options.after;
    let reconnects = 0;

    while (true) {
      const response = await this.request<Response>({
        method: "GET",
        path: `${JOB_PATHS[options.kind]}/${encodeURIComponent(jobId)}/events`,
        query: { after },
        signal: options.signal,
        raw: true,
        noTimeout: true,
      });
      if (!response.body) return;

      let finished = false;
      for await (const message of readServerSentEvents(response.body)) {
        const event = { event: message.event, ...JSON.parse(message.data) } as JobEvent;
        if (message.id !== undefined && /^\d+$/.test(message.id)) after = Number(message.id);
        reconnects = 0;
        if ((event.event === "snapshot" || event.event === "state_changed") && isTerminal(event.state)) {
          finished = true;
        }
        yield event;
      }

      if (finished || options.signal?.aborted) return;
      // The stream ended without a terminal state: check whether the job finished meanwhile.
      const status = await this.getJobStatus(options.kind, jobId, {
        autoPaginate: false,
        limit: 1,
        signal: options.signal,
      });
      if (isTerminal(status.state)) return;
      if (++reconnects > MAX_WATCH_RECONNECTS) {
        throw new BuncrawlError(`Lost the event stream for job ${jobId}`, {
          status: 0,
          code: "STREAM_DISCONNECTED",
        });
      }
      await sleep(Math.min(500 * 2 ** reconnects, 5_000), options.signal);
    }
  }

  /** The HTTP URL for an `artifact://<key>` reference (such as a crawled page's screenshot). */
  artifactUrl(reference: string): string {
    if (!reference.startsWith("artifact://")) {
      throw new TypeError("Artifact references start with artifact://");
    }
    return `${this.apiUrl}/v1/artifacts/${reference.slice("artifact://".length)}`;
  }

  /** Downloads an `artifact://<key>` reference. */
  async getArtifact(
    reference: string,
    options: RequestOptions = {},
  ): Promise<{ data: Uint8Array; contentType: string }> {
    const response = await this.request<Response>({
      method: "GET",
      path: new URL(this.artifactUrl(reference)).pathname,
      signal: options.signal,
      raw: true,
    });
    return {
      data: new Uint8Array(await response.arrayBuffer()),
      contentType: response.headers.get("content-type") ?? "application/octet-stream",
    };
  }

  /** What the server's renderers support, from its startup check. */
  async getCapabilities(options: RequestOptions = {}): Promise<Record<string, unknown>> {
    const response = await this.request<{ data: Record<string, unknown> }>({
      method: "GET",
      path: "/v1/capabilities",
      signal: options.signal,
    });
    return response.data;
  }

  // -------------------------------------------------------------------------------------------
  // Jobs
  // -------------------------------------------------------------------------------------------

  /** Polls a job until it completes, fails or is cancelled, then returns all of its results. */
  async waitForJob<T extends JobType>(
    kind: T,
    jobId: string,
    options: WaitOptions = {},
  ): Promise<JobOf<T>> {
    const interval = options.pollInterval ?? DEFAULT_POLL_INTERVAL_MS;
    const deadline = options.timeout === undefined ? undefined : Date.now() + options.timeout;

    while (true) {
      const status = await this.getJobStatus(kind, jobId, {
        autoPaginate: false,
        limit: 1,
        signal: options.signal,
      });
      if (isTerminal(status.state)) {
        return this.getJobStatus(kind, jobId, { signal: options.signal });
      }
      if (deadline !== undefined && Date.now() + interval > deadline) {
        throw new BuncrawlTimeoutError(jobId, options.timeout!);
      }
      await sleep(interval, options.signal);
    }
  }

  private submit(type: JobType, body: object, signal?: AbortSignal): Promise<JobSubmission> {
    return this.request<JobSubmission>({ method: "POST", path: JOB_PATHS[type], body, signal });
  }

  private async getJobStatus<T extends JobType>(
    kind: T,
    jobId: string,
    options: PaginationOptions = {},
  ): Promise<JobOf<T>> {
    const path = `${JOB_PATHS[kind]}/${encodeURIComponent(jobId)}`;
    const autoPaginate = options.autoPaginate ?? true;
    let page: Job = await this.request<Job>({
      method: "GET",
      path,
      query: { cursor: options.cursor, limit: options.limit },
      signal: options.signal,
    });
    if (!autoPaginate) return page as JobOf<T>;

    const job = { ...page } as Job;
    const seenUrls = new Set(job.type === "map" ? job.urls : []);
    let pages = 1;
    while (page.next && (options.maxPages === undefined || pages < options.maxPages)) {
      // Rebuild the link on our base URL: behind a proxy the server may not know its public host.
      const next = new URL(page.next);
      page = await this.request<Job>({
        method: "GET",
        path,
        query: {
          cursor: next.searchParams.get("cursor") ?? undefined,
          limit: next.searchParams.get("limit") ?? undefined,
        },
        signal: options.signal,
      });
      pages++;
      // Keep the newest status fields, with results accumulated across pages.
      const items = [...job.items, ...page.items];
      if (job.type === "map" && page.type === "map") {
        const urls = page.urls.filter((url) => !seenUrls.has(url));
        for (const url of urls) seenUrls.add(url);
        Object.assign(job, page, { items, urls: [...job.urls, ...urls] });
      } else if (job.type === "crawl" && page.type === "crawl") {
        Object.assign(job, page, { items, documents: [...job.documents, ...page.documents] });
      } else {
        Object.assign(job, page, { items });
      }
    }
    if (!page.next) delete job.next;
    return job as JobOf<T>;
  }

  private cancelJob(kind: JobType, jobId: string, options: RequestOptions = {}) {
    return this.request<JobCancellation>({
      method: "DELETE",
      path: `${JOB_PATHS[kind]}/${encodeURIComponent(jobId)}`,
      signal: options.signal,
    });
  }

  // -------------------------------------------------------------------------------------------
  // HTTP
  // -------------------------------------------------------------------------------------------

  private async request<T>(request: HttpRequest): Promise<T> {
    const url = new URL(this.apiUrl + request.path);
    for (const [name, value] of Object.entries(request.query ?? {})) {
      if (value !== undefined) url.searchParams.set(name, String(value));
    }
    const headers: Record<string, string> = {
      accept: request.raw ? "*/*" : "application/json",
      ...this.headers,
    };
    if (this.apiKey) headers.authorization = `Bearer ${this.apiKey}`;
    if (request.body !== undefined) headers["content-type"] = "application/json";

    for (let attempt = 0; ; attempt++) {
      const signals = [request.signal, request.noTimeout ? undefined : AbortSignal.timeout(this.timeoutMs)];
      const signal = AbortSignal.any(signals.filter((s): s is AbortSignal => s !== undefined));

      let response: Response;
      try {
        response = await this.fetchImpl(url, {
          method: request.method,
          headers,
          body: request.body === undefined ? undefined : JSON.stringify(request.body),
          signal,
        });
      } catch (error) {
        if (request.signal?.aborted) throw request.signal.reason ?? error;
        const timedOut = signal.aborted;
        // Only GET and DELETE are safe to repeat when we do not know whether the server got them.
        if (!timedOut && request.method !== "POST" && attempt < this.maxRetries) {
          await sleep(backoff(attempt), request.signal);
          continue;
        }
        throw new BuncrawlError(
          timedOut
            ? `Request to ${url.pathname} timed out after ${this.timeoutMs}ms`
            : `Request to ${url.pathname} failed: ${error instanceof Error ? error.message : error}`,
          { status: 0, code: timedOut ? "CLIENT_TIMEOUT" : "NETWORK_ERROR", cause: error },
        );
      }

      if ((response.status === 429 || response.status === 503) && attempt < this.maxRetries) {
        await response.body?.cancel().catch(() => undefined);
        await sleep(retryAfter(response) ?? backoff(attempt), request.signal);
        continue;
      }

      if (!response.ok) throw await errorFromResponse(response);
      if (request.raw) return response as T;
      return (await response.json()) as T;
    }
  }
}

async function errorFromResponse(response: Response): Promise<BuncrawlError> {
  let body: { code?: unknown; error?: unknown; details?: unknown } = {};
  try {
    body = (await response.json()) as typeof body;
  } catch {
    // Not JSON, e.g. a proxy's error page.
  }
  return new BuncrawlError(
    typeof body.error === "string" ? body.error : `Request failed with status ${response.status}`,
    {
      status: response.status,
      code: typeof body.code === "string" ? body.code : `HTTP_${response.status}`,
      details: Array.isArray(body.details) ? body.details.map(String) : undefined,
    },
  );
}

function isTerminal(state: string): boolean {
  return TERMINAL_STATES.includes(state);
}

function backoff(attempt: number): number {
  return Math.min(500 * 2 ** attempt, 8_000) * (0.75 + Math.random() * 0.5);
}

function retryAfter(response: Response): number | undefined {
  const value = response.headers.get("retry-after");
  if (!value) return;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.min(seconds * 1000, 60_000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.min(Math.max(date - Date.now(), 0), 60_000);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal!.reason);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function readEnv(): Record<string, string | undefined> {
  const process = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return process?.env ?? {};
}
