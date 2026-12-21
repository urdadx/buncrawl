import { scrapeRequestSchema, type ScrapeRequest, type ScrapeResponse } from "@buncrawl/contracts";
import { scrape, type ScrapeTimings } from "@buncrawl/scrape";
import * as v from "valibot";

type Scrape = (
  request: ScrapeRequest,
  context: { signal: AbortSignal; onTimings?: (timings: ScrapeTimings) => void },
) => Promise<ScrapeResponse>;
type PersistScreenshot = (dataUrl: string, signal?: AbortSignal) => Promise<string>;

export function createScrapeHandler(
  scrapePage: Scrape = scrape,
  persist: PersistScreenshot = persistScreenshotDefault,
) {
  return async function handleScrape(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return json(
        { success: false, code: "METHOD_NOT_ALLOWED", error: "Method not allowed" },
        405,
        { Allow: "POST, OPTIONS" },
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json(
        { success: false, code: "INVALID_JSON", error: "Request body must be JSON" },
        400,
      );
    }

    const parsed = v.safeParse(scrapeRequestSchema, body);
    if (!parsed.success) {
      return json(
        {
          success: false,
          code: "INVALID_REQUEST",
          error: "Invalid scrape request",
          details: parsed.issues.map((issue) => issue.message),
        },
        400,
      );
    }

    const scrapeStartedAt = performance.now();
    let timings: ScrapeTimings | undefined;
    const response = await scrapePage(parsed.output, {
      signal: request.signal,
      onTimings: (value) => (timings = value),
    });
    const scrapeMs = performance.now() - scrapeStartedAt;
    let artifactMs = 0;
    if (response.success && response.data.screenshot) {
      try {
        const artifactStartedAt = performance.now();
        await persist(response.data.screenshot, request.signal);
        artifactMs = performance.now() - artifactStartedAt;
      } catch (error) {
        return json(
          {
            success: false,
            code: "ARTIFACT_STORE_FAILED",
            error: error instanceof Error ? error.message : "Failed to store screenshot",
          },
          500,
        );
      }
    }
    console.info(
      JSON.stringify({
        event: "scrape_request",
        scrapeMs,
        artifactMs,
        ...(timings && { phases: timings }),
        screenshot: Boolean(response.success && response.data.screenshot),
      }),
    );
    return json(response, response.success ? 200 : statusForError(response.code));
  };
}

export const handleScrape = createScrapeHandler();

async function persistScreenshotDefault(dataUrl: string, signal?: AbortSignal): Promise<string> {
  const { persistScreenshot } = await import("../../services");
  return persistScreenshot(dataUrl, signal);
}

function statusForError(code: string): number {
  switch (code) {
    case "INVALID_REQUEST":
    case "INVALID_URL":
    case "BLOCKED_DESTINATION":
      return 400;
    case "REQUEST_CANCELLED":
      return 499;
    case "DEADLINE_EXCEEDED":
      return 504;
    case "RENDERER_UNAVAILABLE":
      return 503;
    case "DNS_RESOLUTION_FAILED":
    case "FETCH_FAILED":
    case "INVALID_REDIRECT":
    case "TOO_MANY_REDIRECTS":
    case "RESPONSE_TOO_LARGE":
    case "PAGE_BLOCKED":
      return 502;
    default:
      return 500;
  }
}

function json(body: unknown, status: number, headers?: Record<string, string>): Response {
  return Response.json(body, { status, headers });
}
