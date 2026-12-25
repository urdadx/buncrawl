import type { ScrapeDocument, ScrapeRequest, ScrapeResponse } from "@buncrawl/contracts";
import {
  countActivePlaygroundJobs,
  isPlaygroundJob,
  recordPlaygroundJob,
  remainingPlaygroundUsage,
  takePlaygroundUsage,
  type Database,
  type UsageLimit,
} from "@buncrawl/db";
import { scrapeCacheKey, type ScrapeCache } from "@buncrawl/scrape";
import { resolveSafeUrl, UrlSafetyError, validateUrl, type DnsResolver } from "@buncrawl/security";

import { createDiscoveryHandler } from "../routes/v1/discovery";
import { createScrapeHandler } from "../routes/v1/scrape";
import { PLAYGROUND_LIMITS, type PlaygroundConfig } from "./config";
import {
  parsePlaygroundRequest,
  readSmallJson,
  type PlaygroundKind,
  type PlaygroundRequest,
} from "./requests";
import { createBotCheck, type VerifyToken } from "./bot-check";
import { Slots, type SlotOptions } from "./slots";
import { visitorKey } from "./visitor";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const BUDGET_KEY = "budget";

export interface PlaygroundDependencies {
  db: Database;
  config: PlaygroundConfig;
  cache: ScrapeCache;
  scrape: (request: ScrapeRequest, context: { signal: AbortSignal }) => Promise<ScrapeResponse>;
  notify?: (jobId: string) => Promise<void>;
  resolver?: DnsResolver;
  slots?: { scrape: SlotOptions; job: SlotOptions };
  verifyToken?: VerifyToken;
}

/**
 * The public playground: the v1 scrape, map and crawl handlers behind hard caps, since anyone may
 * call it without an API key. Limits run cheapest first, and a request that is turned away because
 * the server is busy does not use up the visitor's allowance.
 */
export function createPlaygroundHandlers(dependencies: PlaygroundDependencies) {
  const { db, config, cache } = dependencies;
  const scrape = createScrapeHandler(
    dependencies.scrape,
    // The response carries the screenshot itself; storing it would only fill the disk.
    async () => "",
  );
  const discovery = {
    map: createDiscoveryHandler(db, "map", dependencies.notify),
    crawl: createDiscoveryHandler(db, "crawl", dependencies.notify),
  };
  const budget: UsageLimit = {
    key: BUDGET_KEY,
    limit: config.dailyBudget,
    windowMs: PLAYGROUND_LIMITS.budgetWindowMs,
  };
  const botCheck = config.turnstile && createBotCheck(config.turnstile, dependencies.verifyToken);
  const scrapeSlots = new Slots(dependencies.slots?.scrape ?? PLAYGROUND_LIMITS.scrapeSlots);
  const jobSlots = new Slots(dependencies.slots?.job ?? PLAYGROUND_LIMITS.jobSlots, () =>
    countActivePlaygroundJobs(db),
  );
  /** Visitors whose crawl is being submitted and is not in the database yet. */
  const submittingCrawl = new Set<string>();

  async function submit(kind: PlaygroundKind, request: Request, visitor: string) {
    if (request.method !== "POST")
      return failure(405, "METHOD_NOT_ALLOWED", "Method not allowed", { Allow: "POST, OPTIONS" });
    const flood = takePlaygroundUsage(db, [
      { key: `submit:${visitor}`, ...PLAYGROUND_LIMITS.submissions },
    ]);
    if (!flood.allowed) return limited(flood.key, flood.retryAfterMs);
    if (botCheck && !botCheck.isValid(request, visitor))
      return failure(403, "BOT_CHECK_REQUIRED", "Confirm you're human first");

    const json = await readSmallJson(request, PLAYGROUND_LIMITS.bodyBytes);
    if (!json.ok)
      return json.reason === "too_large"
        ? failure(413, "REQUEST_TOO_LARGE", "Request body is too large")
        : failure(400, "INVALID_JSON", "Request body must be JSON");
    const parsed = parsePlaygroundRequest(kind, json.body);
    if (!parsed.success)
      return failure(400, "INVALID_REQUEST", `Invalid ${kind} request`, undefined, {
        details: parsed.details,
      });

    const work = parsed.request;
    const blocked = await refuseTarget(work.url, request.signal);
    if (blocked) return blocked;

    const visitorLimits = limitsFor(kind, work, visitor);
    if (kind === "scrape" && (await isCached(work as ScrapeRequest))) {
      // No work for the server or the target site, so only the visitor's own limits apply.
      const usage = takePlaygroundUsage(db, visitorLimits);
      return usage.allowed ? run(kind, request, work) : limited(usage.key, usage.retryAfterMs);
    }

    const { cost } = PLAYGROUND_LIMITS[kind];
    const limits: UsageLimit[] = [
      ...visitorLimits,
      { key: `target:${targetHost(work.url)}`, ...PLAYGROUND_LIMITS.target, cost },
      { ...budget, cost },
    ];
    // Look before waiting for a place, so visitors over their limit never hold up the line.
    const outlook = takePlaygroundUsage(db, limits, { dryRun: true });
    if (!outlook.allowed) return limited(outlook.key, outlook.retryAfterMs);

    if (kind === "crawl") {
      if (submittingCrawl.has(visitor) || countActivePlaygroundJobs(db, visitor) > 0)
        return failure(429, "CRAWL_IN_PROGRESS", "Wait for your current crawl to finish", {
          "Retry-After": "5",
        });
      submittingCrawl.add(visitor);
    }
    let release: (() => void) | undefined;
    try {
      release = await (kind === "scrape" ? scrapeSlots : jobSlots).acquire(request.signal);
      if (!release)
        return failure(503, "PLAYGROUND_BUSY", "The playground is busy; try again shortly", {
          "Retry-After": "10",
        });
      const usage = takePlaygroundUsage(db, limits);
      if (!usage.allowed) return limited(usage.key, usage.retryAfterMs);

      const response = await run(kind, request, work);
      if (kind !== "scrape" && response.status === 202) {
        const { jobId } = (await response.clone().json()) as { jobId: string };
        recordPlaygroundJob(db, jobId, visitor);
      }
      return response;
    } finally {
      release?.();
      if (kind === "crawl") submittingCrawl.delete(visitor);
    }
  }

  function run(kind: PlaygroundKind, request: Request, work: PlaygroundRequest) {
    const forwarded = new Request(request.url, {
      method: "POST",
      body: JSON.stringify(work),
      signal: request.signal,
    });
    return kind === "scrape" ? scrape(forwarded) : discovery[kind](forwarded);
  }

  async function isCached(work: ScrapeRequest): Promise<boolean> {
    const key = scrapeCacheKey(work);
    if (!key) return false;
    const hit = await cache.get(key, work.maxAge ?? 0).catch(() => undefined);
    return hit !== undefined;
  }

  /** Refuses private addresses, and the operator's own sites and servers. */
  async function refuseTarget(url: string, signal: AbortSignal): Promise<Response | undefined> {
    try {
      const host = normalizeHost(validateUrl(url).hostname);
      const own = config.blockedHosts.some((name) => host === name || host.endsWith(`.${name}`));
      if (own)
        return failure(
          400,
          "BLOCKED_DESTINATION",
          "The playground can't open its own sites; try another one",
        );
      if (config.blockedIps.length === 0) return;
      const { addresses } = await resolveSafeUrl(url, {
        resolver: dependencies.resolver,
        signal,
      });
      if (addresses.some((address) => config.blockedIps.includes(address)))
        return failure(
          400,
          "BLOCKED_DESTINATION",
          "The playground can't open its own sites; try another one",
        );
    } catch (error) {
      if (error instanceof UrlSafetyError)
        return error.code === "DNS_RESOLUTION_FAILED"
          ? failure(502, error.code, "This site's address could not be found")
          : failure(400, error.code, "URL is not allowed");
      throw error;
    }
  }

  async function job(kind: "map" | "crawl", request: Request, id: string, visitor: string) {
    const usage = takePlaygroundUsage(db, [{ key: `poll:${visitor}`, ...PLAYGROUND_LIMITS.polls }]);
    if (!usage.allowed) return limited(usage.key, usage.retryAfterMs);
    // Job IDs are random and unguessable, so knowing one is enough; but jobs of the private API
    // stay private.
    if (!isPlaygroundJob(db, id)) return failure(404, "JOB_NOT_FOUND", "Job not found");
    return discovery[kind](request, id);
  }

  /** Trades a solved Turnstile check for a session, which `submit` then asks for. */
  async function session(request: Request, visitor: string): Promise<Response> {
    if (request.method !== "POST")
      return failure(405, "METHOD_NOT_ALLOWED", "Method not allowed", { Allow: "POST, OPTIONS" });
    if (!botCheck) return failure(404, "BOT_CHECK_OFF", "This playground has no bot check");
    const flood = takePlaygroundUsage(db, [
      { key: `submit:${visitor}`, ...PLAYGROUND_LIMITS.submissions },
    ]);
    if (!flood.allowed) return limited(flood.key, flood.retryAfterMs);
    const json = await readSmallJson(request, PLAYGROUND_LIMITS.bodyBytes);
    const token = json.ok ? (json.body as { token?: unknown } | null)?.token : undefined;
    const opened = await botCheck.open(token, visitor);
    return opened
      ? Response.json(opened, { headers: { "Cache-Control": "no-store" } })
      : failure(403, "BOT_CHECK_FAILED", "The bot check failed; try again");
  }

  /** How many more requests the visitor can make today, by endpoint. */
  function usage(request: Request, visitor: string): Response {
    if (request.method !== "GET")
      return failure(405, "METHOD_NOT_ALLOWED", "Method not allowed", { Allow: "GET, OPTIONS" });
    const poll = takePlaygroundUsage(db, [{ key: `poll:${visitor}`, ...PLAYGROUND_LIMITS.polls }]);
    if (!poll.allowed) return limited(poll.key, poll.retryAfterMs);

    const now = Date.now();
    const budgetLeft = remainingPlaygroundUsage(db, budget, now);
    const left = (kind: PlaygroundKind) =>
      Math.min(
        remainingPlaygroundUsage(
          db,
          perVisitor(kind, PLAYGROUND_LIMITS[kind].perVisitor, visitor).day,
          now,
        ),
        Math.floor(budgetLeft / PLAYGROUND_LIMITS[kind].cost),
      );
    const scrapes = left("scrape");
    const browser = perVisitor("browser", PLAYGROUND_LIMITS.scrape.browserPerVisitor, visitor).day;
    return Response.json(
      {
        remaining: {
          scrape: scrapes,
          /** Scrapes that need a browser: screenshots and branding. They are scrapes too. */
          browser: Math.min(scrapes, remainingPlaygroundUsage(db, browser, now)),
          map: left("map"),
          crawl: left("crawl"),
        },
        resetsAt: new Date(now - (now % DAY) + DAY).toISOString(),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const visitorOf = (request: Request, address?: string) =>
    visitorKey(request, address, config.ipHeader);

  return {
    submit: (kind: PlaygroundKind, request: Request, address?: string) =>
      submit(kind, request, visitorOf(request, address)),
    session: (request: Request, address?: string) => session(request, visitorOf(request, address)),
    usage: (request: Request, address?: string) => usage(request, visitorOf(request, address)),
    job: (kind: "map" | "crawl", request: Request, id: string, address?: string) =>
      job(kind, request, id, visitorOf(request, address)),
  };
}

/** Keeps a crawled page in the job itself, shortened; playground results never become artifacts. */
export function trimPlaygroundDocument(document: ScrapeDocument): ScrapeDocument {
  const { markdown } = document;
  const limit = PLAYGROUND_LIMITS.pageCharacters;
  if (!markdown || markdown.length <= limit) return document;
  return { ...document, markdown: `${markdown.slice(0, limit)}\n\n[Shortened in the playground]` };
}

function perVisitor(name: string, limits: { minute: number; day: number }, visitor: string) {
  return {
    minute: { key: `visitor:${name}:minute:${visitor}`, limit: limits.minute, windowMs: MINUTE },
    day: { key: `visitor:${name}:day:${visitor}`, limit: limits.day, windowMs: DAY },
  };
}

function limitsFor(kind: PlaygroundKind, work: PlaygroundRequest, visitor: string): UsageLimit[] {
  const limits = Object.values(perVisitor(kind, PLAYGROUND_LIMITS[kind].perVisitor, visitor));
  const formats = kind === "scrape" ? (work as ScrapeRequest).formats : undefined;
  if (formats?.includes("screenshots") || formats?.includes("branding"))
    limits.push(
      ...Object.values(perVisitor("browser", PLAYGROUND_LIMITS.scrape.browserPerVisitor, visitor)),
    );
  return limits;
}

function normalizeHost(host: string): string {
  return host.toLowerCase().replace(/\.$/, "");
}

function targetHost(url: string): string {
  return normalizeHost(new URL(url).hostname).replace(/^www\./, "");
}

function limited(key: string, retryAfterMs: number): Response {
  const headers = { "Retry-After": String(Math.max(1, Math.ceil(retryAfterMs / 1000))) };
  if (key === BUDGET_KEY)
    return failure(
      503,
      "PLAYGROUND_BUDGET_SPENT",
      "The playground has reached its limit for today; run Buncrawl locally instead",
      headers,
    );
  if (key.startsWith("target:"))
    return failure(429, "TARGET_RATE_LIMITED", "This site was requested too often", headers);
  return failure(429, "RATE_LIMITED", "You have reached the playground limit", headers);
}

/** `retryAfter` repeats the header in seconds: browsers hide the header from other origins. */
function failure(
  status: number,
  code: string,
  error: string,
  headers?: Record<string, string>,
  extra?: Record<string, unknown>,
): Response {
  const retryAfter = headers?.["Retry-After"];
  return Response.json(
    {
      success: false,
      code,
      error,
      ...extra,
      ...(retryAfter && { retryAfter: Number(retryAfter) }),
    },
    { status, headers },
  );
}
