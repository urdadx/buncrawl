import { afterEach, describe, expect, test } from "bun:test";

import { Buncrawl, BuncrawlError, BuncrawlTimeoutError } from "../src/index";

const jobId = "job_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const timestamp = "2026-12-22T12:00:00.000Z";
const progress = { total: 2, queued: 0, running: 0, succeeded: 2, failed: 0, cancelled: 0 };
const limits = { maxItems: 10, timeoutMs: 60_000 };
const metadata = {
  sourceURL: "https://example.com",
  finalURL: "https://example.com/",
  statusCode: 200,
  renderer: "native",
};

type Handler = (request: Request, url: URL) => Response | Promise<Response>;
let server: ReturnType<typeof Bun.serve> | undefined;
const requests: { method: string; path: string; headers: Headers; body?: unknown }[] = [];

function serve(handler: Handler) {
  server = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      const text = await request.clone().text();
      requests.push({
        method: request.method,
        path: url.pathname + url.search,
        headers: request.headers,
        body: text ? JSON.parse(text) : undefined,
      });
      return handler(request, url);
    },
  });
  return new Buncrawl({ apiUrl: `http://localhost:${server.port}/`, apiKey: "test-key-0123456789" });
}

afterEach(() => {
  server?.stop(true);
  server = undefined;
  requests.length = 0;
});

function status(state: string, extra: Record<string, unknown> = {}) {
  return {
    jobId,
    type: "crawl",
    state,
    createdAt: timestamp,
    updatedAt: timestamp,
    progress,
    limits,
    items: [],
    documents: [],
    ...extra,
  };
}

describe("scrape", () => {
  test("posts the URL and options with the API key, and returns the document", async () => {
    const client = serve(() =>
      Response.json({ success: true, data: { markdown: "# Hi", metadata } }),
    );

    const doc = await client.scrape("https://example.com", {
      formats: ["markdown", { type: "screenshot", fullPage: true }],
      onlyMainContent: true,
    });

    expect(doc).toEqual({ markdown: "# Hi", metadata });
    expect(requests[0]!.method).toBe("POST");
    expect(requests[0]!.path).toBe("/v1/scrape");
    expect(requests[0]!.headers.get("authorization")).toBe("Bearer test-key-0123456789");
    expect(requests[0]!.body).toEqual({
      url: "https://example.com",
      formats: ["markdown", { type: "screenshot", fullPage: true }],
      onlyMainContent: true,
    });
  });

  test("keeps the server's warning on the document", async () => {
    const client = serve(() =>
      Response.json({ success: true, data: { metadata }, warning: "Rendered without JS" }),
    );
    expect((await client.scrape("https://example.com")).warning).toBe("Rendered without JS");
  });

  test("throws BuncrawlError with the server's code, status and details", async () => {
    const client = serve(() =>
      Response.json(
        {
          success: false,
          code: "INVALID_REQUEST",
          error: "Invalid scrape request",
          details: ["URL must be valid"],
        },
        { status: 400 },
      ),
    );

    const error = await client.scrape("nope").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BuncrawlError);
    expect(error).toMatchObject({
      status: 400,
      code: "INVALID_REQUEST",
      message: "Invalid scrape request",
      details: ["URL must be valid"],
    });
  });

  test("retries a rate-limited request, honouring Retry-After", async () => {
    let calls = 0;
    const client = serve(() =>
      ++calls === 1
        ? Response.json({ code: "QUEUE_FULL", error: "full" }, {
            status: 429,
            headers: { "retry-after": "0" },
          })
        : Response.json({ success: true, data: { metadata } }),
    );
    await client.scrape("https://example.com");
    expect(calls).toBe(2);
  });

  test("does not retry a failed page fetch", async () => {
    let calls = 0;
    const client = serve(() => {
      calls++;
      return Response.json({ success: false, code: "FETCH_FAILED", error: "boom" }, { status: 502 });
    });
    await expect(client.scrape("https://example.com")).rejects.toMatchObject({ code: "FETCH_FAILED" });
    expect(calls).toBe(1);
  });
});

describe("jobs", () => {
  test("crawl starts a job, polls until it finishes, then loads every page of results", async () => {
    let polls = 0;
    const doc = (n: number) => ({ markdown: `page ${n}`, metadata });
    const client = serve((request, url) => {
      if (request.method === "POST") {
        return Response.json(
          { jobId, type: "crawl", state: "queued", createdAt: timestamp },
          { status: 202 },
        );
      }
      if (url.searchParams.get("limit") === "1") {
        return Response.json(status(++polls < 2 ? "running" : "completed", { startedAt: timestamp }));
      }
      const cursor = url.searchParams.get("cursor");
      return Response.json(
        status("completed", {
          documents: [doc(cursor ? 2 : 1)],
          items: [{ url: `https://example.com/${cursor ?? 0}`, finalUrl: null, depth: 0, state: "completed" }],
          // The server builds `next` from the host it saw, which may not be reachable from here.
          ...(cursor ? {} : { next: `http://internal:3000/v1/crawl/${jobId}?cursor=1&limit=100` }),
        }),
      );
    });

    const job = await client.crawl("https://example.com", {
      maxPages: 2,
      scrapeOptions: { formats: ["markdown"] },
      pollInterval: 1,
    });

    expect(requests[0]!.body).toEqual({
      url: "https://example.com",
      maxPages: 2,
      scrapeOptions: { formats: ["markdown"] },
    });
    expect(polls).toBe(2);
    expect(job.state).toBe("completed");
    expect(job.documents.map((d) => d.markdown)).toEqual(["page 1", "page 2"]);
    expect(job.items).toHaveLength(2);
    expect(job.next).toBeUndefined();
    expect(requests.at(-1)!.path).toBe(`/v1/crawl/${jobId}?cursor=1&limit=100`);
  });

  test("map deduplicates URLs across result pages", async () => {
    const client = serve((request, url) => {
      if (request.method === "POST") {
        return Response.json({ jobId, type: "map", state: "queued", createdAt: timestamp }, { status: 202 });
      }
      const second = url.searchParams.get("cursor") === "2";
      return Response.json({
        ...status("completed"),
        type: "map",
        documents: undefined,
        urls: second ? ["https://example.com/b", "https://example.com/c"] : ["https://example.com/a", "https://example.com/b"],
        ...(second || url.searchParams.get("limit") === "1"
          ? {}
          : { next: `http://localhost/v1/map/${jobId}?cursor=2&limit=2` }),
      });
    });

    const job = await client.map("https://example.com", { maxUrls: 10 });
    expect(job.urls).toEqual(["https://example.com/a", "https://example.com/b", "https://example.com/c"]);
  });

  test("batchScrape applies shared options to plain URLs and keeps request objects as given", async () => {
    const client = serve(() =>
      Response.json({ jobId, type: "batch_scrape", state: "queued", createdAt: timestamp }, { status: 202 }),
    );

    await client.startBatchScrape(
      ["https://a.example", { url: "https://b.example", formats: ["html"] }],
      {
        options: { formats: ["markdown"] },
        webhook: { url: "https://hooks.example/x", secret: "0123456789abcdef" },
      },
    );

    expect(requests[0]!.path).toBe("/v1/batch/scrape");
    expect(requests[0]!.body).toEqual({
      requests: [
        { url: "https://a.example", formats: ["markdown"] },
        { url: "https://b.example", formats: ["html"] },
      ],
      webhook: { url: "https://hooks.example/x", secret: "0123456789abcdef" },
    });
  });

  test("getCrawlStatus without autoPaginate returns a single page with its next link", async () => {
    const client = serve(() =>
      Response.json(status("running", { next: `http://localhost/v1/crawl/${jobId}?cursor=5&limit=5` })),
    );
    const job = await client.getCrawlStatus(jobId, { autoPaginate: false, limit: 5 });
    expect(job.next).toContain("cursor=5");
    expect(requests[0]!.path).toBe(`/v1/crawl/${jobId}?limit=5`);
  });

  test("cancel sends DELETE to the job's endpoint", async () => {
    const client = serve(() => Response.json({ jobId, state: "cancelling", requestedAt: timestamp }));
    expect(await client.cancelBatchScrape(jobId)).toEqual({
      jobId,
      state: "cancelling",
      requestedAt: timestamp,
    });
    expect(requests[0]).toMatchObject({ method: "DELETE", path: `/v1/batch/scrape/${jobId}` });
  });

  test("waiting gives up after timeout with the job ID", async () => {
    const client = serve(() => Response.json(status("running")));
    const error = await client
      .waitForJob("crawl", jobId, { pollInterval: 5, timeout: 20 })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BuncrawlTimeoutError);
    expect((error as BuncrawlTimeoutError).jobId).toBe(jobId);
  });

  test("waiting stops when the signal aborts", async () => {
    const client = serve(() => Response.json(status("running")));
    const controller = new AbortController();
    setTimeout(() => controller.abort(new Error("stop")), 20);
    await expect(
      client.waitForJob("crawl", jobId, { pollInterval: 5, signal: controller.signal }),
    ).rejects.toThrow("stop");
  });
});

describe("watch", () => {
  const sse = (...chunks: string[]) =>
    new Response(
      new ReadableStream({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
          controller.close();
        },
      }),
      { headers: { "content-type": "text/event-stream" } },
    );

  test("yields typed events until the job finishes, skipping heartbeats", async () => {
    const client = serve(() =>
      sse(
        `event: snapshot\ndata: ${JSON.stringify({ jobId, type: "crawl", state: "running", progress })}\n\n`,
        ": heartbeat\n\n",
        `id: 3\nevent: page_completed\ndata: ${JSON.stringify({ jobId, sequence: 3, timestamp, url: "https://example.com/", depth: 0, state: "completed" })}\n\n`,
        // An event split across two chunks.
        `id: 4\nevent: state_changed\nda`,
        `ta: ${JSON.stringify({ jobId, sequence: 4, timestamp, state: "completed" })}\n\n`,
      ),
    );

    const events = [];
    for await (const event of client.watch(jobId, { kind: "crawl" })) events.push(event);

    expect(events.map((e) => e.event)).toEqual(["snapshot", "page_completed", "state_changed"]);
    expect(events[1]).toMatchObject({ url: "https://example.com/", depth: 0 });
    expect(requests[0]!.path).toBe(`/v1/crawl/${jobId}/events`);
  });

  test("reconnects after the last event when the stream drops before the job ends", async () => {
    let streams = 0;
    const client = serve((_request, url) => {
      if (!url.pathname.endsWith("/events")) return Response.json(status("running"));
      return ++streams === 1
        ? sse(`id: 7\nevent: progress\ndata: ${JSON.stringify({ jobId, sequence: 7, timestamp, progress })}\n\n`)
        : sse(`id: 8\nevent: state_changed\ndata: ${JSON.stringify({ jobId, sequence: 8, timestamp, state: "failed" })}\n\n`);
    });

    const events = [];
    for await (const event of client.watch(jobId, { kind: "map" })) events.push(event.event);

    expect(events).toEqual(["progress", "state_changed"]);
    expect(requests.at(-1)!.path).toBe(`/v1/map/${jobId}/events?after=7`);
  });
});

describe("artifacts", () => {
  test("downloads an artifact:// reference", async () => {
    const client = serve(() =>
      new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } }),
    );
    const artifact = await client.getArtifact("artifact://abc.png");
    expect(artifact.contentType).toBe("image/png");
    expect([...artifact.data]).toEqual([137, 80, 78, 71]);
    expect(requests[0]!.path).toBe("/v1/artifacts/abc.png");
  });

  test("rejects anything that is not an artifact reference", () => {
    expect(() => new Buncrawl().artifactUrl("https://example.com/x.png")).toThrow(TypeError);
  });
});

test("reads apiUrl and apiKey from the environment", () => {
  process.env.BUNCRAWL_API_URL = "https://crawl.example.com/";
  try {
    expect(new Buncrawl().apiUrl).toBe("https://crawl.example.com");
  } finally {
    delete process.env.BUNCRAWL_API_URL;
  }
});
