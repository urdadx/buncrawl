import type { JobSubmission, ScrapeRequest } from "@buncrawl/contracts";
import * as v from "valibot";

import { PLAYGROUND_LIMITS } from "./config";

const url = v.pipe(
  v.string(),
  v.nonEmpty("URL is required"),
  v.maxLength(2048, "URL cannot exceed 2048 characters"),
  v.url("URL must be valid"),
  v.regex(/^https?:\/\//i, "URL must use HTTP or HTTPS"),
);

const integer = (name: string, minimum: number, maximum: number) =>
  v.pipe(
    v.number(),
    v.integer(`${name} must be an integer`),
    v.minValue(minimum, `${name} must be at least ${minimum}`),
    v.maxValue(maximum, `${name} cannot exceed ${maximum} in the playground`),
  );

// Strict objects: an option the playground does not offer (webhook, timeout, waitForMs, maxAge...)
// is refused, not ignored.
const scrapeSchema = v.strictObject({
  url,
  formats: v.optional(
    v.pipe(
      v.array(v.picklist(["markdown", "html", "links", "screenshots", "branding"])),
      v.minLength(1, "At least one format is required"),
      v.check((formats) => new Set(formats).size === formats.length, "Formats must be unique"),
    ),
  ),
  renderJs: v.optional(v.union([v.boolean(), v.literal("auto")])),
  onlyMainContent: v.optional(v.boolean()),
});

const mapSchema = v.strictObject({
  url,
  maxUrls: v.optional(integer("maxUrls", 1, PLAYGROUND_LIMITS.map.maxUrls)),
  maxDepth: v.optional(integer("maxDepth", 0, 10)),
  includeSubdomains: v.optional(v.boolean()),
  pathPrefix: v.optional(v.boolean()),
});

const crawlSchema = v.strictObject({
  url,
  maxPages: v.optional(integer("maxPages", 1, PLAYGROUND_LIMITS.crawl.maxPages)),
  maxDepth: v.optional(integer("maxDepth", 0, PLAYGROUND_LIMITS.crawl.maxDepth)),
  includeSubdomains: v.optional(v.boolean()),
  pathPrefix: v.optional(v.boolean()),
});

export type PlaygroundKind = "scrape" | "map" | "crawl";
type Submission<Type> = Omit<Extract<JobSubmission, { type: Type }>, "type">;
export type PlaygroundRequest = ScrapeRequest | Submission<"map"> | Submission<"crawl">;

type Parsed = { success: true; request: PlaygroundRequest } | { success: false; details: string[] };

/** Validates a playground request and turns it into the v1 request it runs as, caps included. */
export function parsePlaygroundRequest(kind: PlaygroundKind, body: unknown): Parsed {
  if (kind === "scrape") {
    const result = v.safeParse(scrapeSchema, body);
    if (!result.success) return invalid(result.issues);
    const { timeoutMs, cacheMs } = PLAYGROUND_LIMITS.scrape;
    return { success: true, request: { ...result.output, timeout: timeoutMs, maxAge: cacheMs } };
  }
  const { jobBytes: maxBytes } = PLAYGROUND_LIMITS;
  if (kind === "map") {
    const result = v.safeParse(mapSchema, body);
    if (!result.success) return invalid(result.issues);
    const { maxUrls, timeoutMs } = PLAYGROUND_LIMITS.map;
    return { success: true, request: { maxUrls, ...result.output, timeoutMs, maxBytes } };
  }
  const result = v.safeParse(crawlSchema, body);
  if (!result.success) return invalid(result.issues);
  const { maxPages, maxDepth, timeoutMs } = PLAYGROUND_LIMITS.crawl;
  return { success: true, request: { maxPages, maxDepth, ...result.output, timeoutMs, maxBytes } };
}

function invalid(issues: readonly { message: string }[]): Parsed {
  return { success: false, details: issues.map((issue) => issue.message) };
}

/** Reads a JSON body, giving up as soon as it passes `maxBytes`. */
export async function readSmallJson(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; body: unknown } | { ok: false; reason: "too_large" | "invalid" }> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for await (const chunk of request.body ?? []) {
      size += chunk.byteLength;
      if (size > maxBytes) return { ok: false, reason: "too_large" };
      chunks.push(chunk);
    }
    return { ok: true, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
  } catch {
    return { ok: false, reason: "invalid" };
  }
}
