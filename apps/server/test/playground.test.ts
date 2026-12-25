import { describe, expect, test } from "bun:test";
import type { ScrapeRequest, ScrapeResponse } from "@buncrawl/contracts";
import { createDb, createScrapeCache, enqueueJob, getJob, migrateDb } from "@buncrawl/db";
import { DiscoveryWorker } from "@buncrawl/jobs";
import { scrape as scrapePage } from "@buncrawl/scrape";

import { endpoint } from "../src/http";
import { createBotCheck } from "../src/playground/bot-check";
import {
  PLAYGROUND_LIMITS,
  playgroundConfig,
  type PlaygroundConfig,
} from "../src/playground/config";
import {
  createPlaygroundHandlers,
  trimPlaygroundDocument,
  type PlaygroundDependencies,
} from "../src/playground/handlers";
import { visitorKey } from "../src/playground/visitor";
import { createRoutes } from "../src/routes";

const page = (request: ScrapeRequest): ScrapeResponse => ({
  success: true,
  data: {
    markdown: "# Hi",
    metadata: { sourceURL: request.url, finalURL: request.url, statusCode: 200, renderer: "fetch" },
  },
});

async function setup(
  overrides: Partial<Omit<PlaygroundDependencies, "config">> & {
    config?: Partial<PlaygroundConfig>;
  } = {},
) {
  const db = createDb({ DATABASE_URL: ":memory:" });
  await migrateDb(db);
  const scraped: ScrapeRequest[] = [];
  const { config, ...rest } = overrides;
  const playground = createPlaygroundHandlers({
    db,
    cache: { get: async () => undefined, set: async () => {} },
    scrape: async (request) => {
      scraped.push(request);
      return page(request);
    },
    notify: async () => {},
    ...rest,
    config: { dailyBudget: 1000, blockedHosts: [], blockedIps: [], ...config },
  });
  const post = async (
    kind: "scrape" | "map" | "crawl",
    body: unknown,
    address = "203.0.114.1",
  ): Promise<{ status: number; body: Record<string, any>; headers: Headers }> => {
    const response = await playground.submit(
      kind,
      new Request(`http://localhost/playground/api/${kind}`, {
        method: "POST",
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
      address,
    );
    return {
      status: response.status,
      body: (await response.json()) as Record<string, any>,
      headers: response.headers,
    };
  };
  return { db, playground, post, scraped };
}

const site = (n: number | string) => `https://site-${n}.example/`;
const quickSlots = { active: 1, waiting: 1, waitMs: 150 };

describe("requests", () => {
  test("a scrape runs with the playground's timeout and cache age", async () => {
    const { post, scraped } = await setup();
    const { status, body } = await post("scrape", { url: site(1), formats: ["markdown"] });
    expect(status).toBe(200);
    expect(body.data.markdown).toBe("# Hi");
    expect(scraped).toEqual([
      { url: site(1), formats: ["markdown"], timeout: 20_000, maxAge: 3_600_000 },
    ]);
  });

  test("refuses options the playground does not offer and values over its caps", async () => {
    const { post, scraped, db } = await setup();
    const webhook = { url: "https://hook.example", secret: "x".repeat(16) };
    const refused = [
      ["scrape", { url: site(1), waitForMs: 10 }],
      ["scrape", { url: site(1), timeout: 120_000 }],
      ["scrape", { url: site(1), formats: ["rawHtml"] }],
      ["scrape", { url: site(1), formats: [{ type: "screenshot", fullPage: true }] }],
      ["map", { url: site(1), maxUrls: 101 }],
      ["map", { url: site(1), webhook }],
      ["crawl", { url: site(1), maxPages: 11 }],
      ["crawl", { url: site(1), maxDepth: 3 }],
      ["crawl", { url: site(1), scrapeOptions: { waitForMs: 1 } }],
      ["crawl", { url: site(1), webhook }],
      ["scrape", { url: "ftp://site.example" }],
    ] as const;
    for (const [kind, body] of refused)
      expect([body, (await post(kind, body)).body.code]).toEqual([body, "INVALID_REQUEST"]);
    expect((await post("scrape", "{")).body.code).toBe("INVALID_JSON");
    expect((await post("scrape", { url: site("x".repeat(9000)) })).status).toBe(413);
    expect((await post("scrape", { url: "http://127.0.0.1/" })).body.code).toBe(
      "BLOCKED_DESTINATION",
    );
    expect(scraped).toEqual([]);
    expect(db.$client.query("SELECT count(*) AS n FROM jobs").get()).toEqual({ n: 0 });
  });

  test("jobs get the playground's caps by default", async () => {
    const { post, db } = await setup();
    const crawl = await post("crawl", { url: site(1) });
    const map = await post("map", { url: site(2) });
    expect([crawl.status, map.status]).toEqual([202, 202]);
    const maxBytes = PLAYGROUND_LIMITS.jobBytes;
    expect((await getJob(db, crawl.body.jobId))?.request).toEqual({
      type: "crawl",
      url: site(1),
      maxPages: 10,
      maxDepth: 2,
      timeoutMs: 45_000,
      maxBytes,
    });
    expect((await getJob(db, map.body.jobId))?.request).toEqual({
      type: "map",
      url: site(2),
      maxUrls: 100,
      timeoutMs: 20_000,
      maxBytes,
    });
  });

  test("refuses the operator's own sites and addresses", async () => {
    const { post } = await setup({
      config: { blockedHosts: ["mine.example"], blockedIps: ["8.8.8.8"] },
      resolver: async (host) => [host === "alias.example" ? "8.8.8.8" : "1.1.1.1"],
    });
    for (const url of [
      "https://mine.example",
      "https://api.mine.example.",
      "https://alias.example",
    ])
      expect([url, (await post("scrape", { url })).body.code]).toEqual([
        url,
        "BLOCKED_DESTINATION",
      ]);
    expect((await post("scrape", { url: "https://notmine.example" })).status).toBe(200);
  });
});

describe("limits", () => {
  test("limits each visitor's scrapes per minute, with the wait in the response", async () => {
    const { post, scraped } = await setup();
    for (let i = 0; i < 5; i++) expect((await post("scrape", { url: site(i) })).status).toBe(200);
    const denied = await post("scrape", { url: site(9) });
    expect(denied.status).toBe(429);
    expect(denied.body.code).toBe("RATE_LIMITED");
    expect(denied.headers.get("retry-after")).toBe(String(denied.body.retryAfter));
    expect(denied.body.retryAfter).toBeGreaterThan(0);
    expect((await post("scrape", { url: site(9) }, "203.0.114.2")).status).toBe(200);
    expect(scraped).toHaveLength(6);
  });

  test("allows fewer screenshots than scrapes", async () => {
    const { post } = await setup();
    const shot = (n: number) => post("scrape", { url: site(n), formats: ["screenshots"] });
    expect([(await shot(1)).status, (await shot(2)).status, (await shot(3)).status]).toEqual([
      200, 200, 429,
    ]);
    expect((await post("scrape", { url: site(4) })).status).toBe(200);
  });

  test("counts branding with screenshots, since both need a browser", async () => {
    const { post, scraped } = await setup();
    const work = (n: number, format: string) => post("scrape", { url: site(n), formats: [format] });
    expect((await work(1, "branding")).status).toBe(200);
    expect(scraped[0]?.formats).toEqual(["branding"]);
    expect((await work(2, "screenshots")).status).toBe(200);
    expect((await work(3, "branding")).status).toBe(429);
  });

  test("tells each visitor how many requests they have left today", async () => {
    const { playground, post } = await setup({ config: { dailyBudget: 12 } });
    const left = async (address: string) => {
      const response = playground.usage(
        new Request("http://localhost/playground/api/usage"),
        address,
      );
      return ((await response.json()) as { remaining: unknown }).remaining;
    };
    // The shared budget of 12 allows fewer than the visitor's own limits.
    expect(await left("203.0.114.1")).toEqual({ scrape: 12, browser: 10, map: 2, crawl: 2 });
    await post("scrape", { url: site(1), formats: ["branding"] });
    await post("scrape", { url: site(2) });
    expect(await left("203.0.114.1")).toEqual({ scrape: 10, browser: 9, map: 2, crawl: 2 });
    expect(await left("203.0.114.1")).toEqual({ scrape: 10, browser: 9, map: 2, crawl: 2 });
    expect(await left("203.0.114.2")).toEqual({ scrape: 10, browser: 10, map: 2, crawl: 2 });
  });

  test("counts down the visitor's own daily limits", async () => {
    const { playground, post } = await setup();
    await post("map", { url: site(1) });
    const response = playground.usage(
      new Request("http://localhost/playground/api/usage"),
      "203.0.114.1",
    );
    const body = (await response.json()) as { remaining: unknown; resetsAt: string };
    expect(body.remaining).toEqual({ scrape: 30, browser: 10, map: 9, crawl: 5 });
    expect(Date.parse(body.resetsAt)).toBeGreaterThan(Date.now());
  });

  test("limits requests for one site across visitors", async () => {
    const { post } = await setup();
    for (let i = 0; i < 10; i++) {
      const url = i % 2 ? "https://target.example/a" : "https://www.target.example/b";
      expect((await post("scrape", { url }, `203.0.114.${i + 1}`)).status).toBe(200);
    }
    const denied = await post("scrape", { url: "https://target.example" }, "203.0.114.99");
    expect(denied.body.code).toBe("TARGET_RATE_LIMITED");
  });

  test("stops everyone once the daily budget is spent", async () => {
    const { post } = await setup({ config: { dailyBudget: 6 } });
    expect((await post("map", { url: site(1) })).status).toBe(202);
    expect((await post("map", { url: site(2) }, "203.0.114.2")).status).toBe(503);
    expect((await post("scrape", { url: site(3) }, "203.0.114.3")).status).toBe(200);
    const denied = await post("scrape", { url: site(4) }, "203.0.114.4");
    expect(denied.body.code).toBe("PLAYGROUND_BUDGET_SPENT");
  });

  test("a cached page uses only the visitor's own limits", async () => {
    const { post } = await setup({
      config: { dailyBudget: 1 },
      cache: {
        get: async () => ({ document: { metadata: {} } as never, cachedAt: new Date() }),
        set: async () => {},
      },
    });
    const url = "https://popular.example";
    for (let i = 0; i < 12; i++)
      expect((await post("scrape", { url }, `203.0.114.${i + 1}`)).status).toBe(200);
    for (let i = 0; i < 4; i++) await post("scrape", { url });
    expect((await post("scrape", { url })).body.code).toBe("RATE_LIMITED");
  });

  test("counts invalid submissions too", async () => {
    const { post } = await setup();
    for (let i = 0; i < 30; i++) expect((await post("map", {})).status).toBe(400);
    expect((await post("map", {})).status).toBe(429);
  });

  test("runs one crawl per visitor at a time, also when submitted together", async () => {
    const { post } = await setup();
    const together = await Promise.all([
      post("crawl", { url: site(1) }),
      post("crawl", { url: site(2) }),
    ]);
    expect(together.map((response) => response.status).sort()).toEqual([202, 429]);
    expect((await post("crawl", { url: site(3) })).body.code).toBe("CRAWL_IN_PROGRESS");
    expect((await post("crawl", { url: site(3) }, "203.0.114.2")).status).toBe(202);
  });
});

describe("queue", () => {
  test("waits for a place, and refuses without using the visitor's limits", async () => {
    let finish = () => {};
    let first = true;
    const { post } = await setup({
      slots: { scrape: quickSlots, job: quickSlots },
      scrape: async (request) => {
        if (first) {
          first = false;
          await new Promise<void>((resolve) => (finish = resolve));
        }
        return page(request);
      },
    });
    const running = post("scrape", { url: site(1) });
    await Bun.sleep(10);
    const [timedOut, lineFull] = await Promise.all([
      post("scrape", { url: site(2) }, "203.0.114.2"),
      post("scrape", { url: site(3) }, "203.0.114.3"),
    ]);
    expect([timedOut.body.code, lineFull.body.code]).toEqual([
      "PLAYGROUND_BUSY",
      "PLAYGROUND_BUSY",
    ]);

    const waiting = post("scrape", { url: site(2) }, "203.0.114.2");
    await Bun.sleep(10);
    finish();
    expect((await running).status).toBe(200);
    expect((await waiting).status).toBe(200);
    // The refused attempt was not counted: four of five remain after the one that ran.
    for (let i = 0; i < 4; i++)
      expect((await post("scrape", { url: site(10 + i) }, "203.0.114.2")).status).toBe(200);
  });

  test("never starts more jobs than there are places", async () => {
    const { post } = await setup({
      slots: { scrape: quickSlots, job: { active: 2, waiting: 10, waitMs: 120 } },
    });
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) => post("map", { url: site(i) }, `203.0.114.${i + 1}`)),
    );
    expect(results.filter((result) => result.status === 202)).toHaveLength(2);
  });
});

describe("bot check", () => {
  const turnstile = { secret: "turnstile-secret-key", hostnames: ["play.example"] };
  const passed = { success: true, action: "playground", hostname: "play.example" };
  const open = async (
    playground: Awaited<ReturnType<typeof setup>>["playground"],
    token: unknown = "token",
    address = "203.0.114.1",
  ) => {
    const response = await playground.session(
      new Request("http://localhost/playground/api/session", {
        method: "POST",
        body: JSON.stringify({ token }),
      }),
      address,
    );
    return { status: response.status, body: (await response.json()) as Record<string, any> };
  };
  const scrapeWith = async (
    playground: Awaited<ReturnType<typeof setup>>["playground"],
    session?: string,
    address = "203.0.114.1",
  ) => {
    const response = await playground.submit(
      "scrape",
      new Request("http://localhost/playground/api/scrape", {
        method: "POST",
        headers: session ? { "x-playground-session": session } : {},
        body: JSON.stringify({ url: site(1) }),
      }),
      address,
    );
    return response.status;
  };

  test("work needs a session, which only its own visitor can use", async () => {
    const { playground, scraped } = await setup({
      config: { turnstile },
      verifyToken: async () => passed,
    });
    expect(await scrapeWith(playground)).toBe(403);
    const { status, body } = await open(playground);
    expect(status).toBe(200);
    expect(await scrapeWith(playground, body.session, "203.0.114.2")).toBe(403);
    const [expiry, signature] = body.session.split(".");
    expect(await scrapeWith(playground, `${Number(expiry) + 1}.${signature}`)).toBe(403);
    expect(scraped).toHaveLength(0);
    expect(await scrapeWith(playground, body.session)).toBe(200);
  });

  test("refuses failed, foreign and missing checks, and fails closed", async () => {
    const results = [
      { ...passed, success: false },
      { ...passed, action: "login" },
      { ...passed, hostname: "evil.example" },
      { success: true },
    ];
    for (const result of results) {
      const { playground } = await setup({
        config: { turnstile },
        verifyToken: async () => result,
      });
      expect((await open(playground)).status).toBe(403);
    }
    let asked = 0;
    const { playground } = await setup({
      config: { turnstile },
      verifyToken: async () => {
        asked++;
        throw new Error("Cloudflare is down");
      },
    });
    for (const token of [undefined, null, 5, "", "x".repeat(2049)])
      expect((await open(playground, token)).status).toBe(403);
    expect(asked).toBe(1);
    expect((await open(playground)).status).toBe(403);
  });

  test("sessions expire after an hour", async () => {
    const check = createBotCheck(turnstile, async () => passed);
    const opened = await check.open("token", "visitor", 0);
    const request = new Request("http://localhost", {
      headers: { "x-playground-session": opened!.session },
    });
    expect(check.isValid(request, "visitor", 3_599_999)).toBe(true);
    expect(check.isValid(request, "visitor", 3_600_000)).toBe(false);
  });

  test("the secret needs hostnames", () => {
    const env = {
      NODE_ENV: "test",
      BUNCRAWL_PLAYGROUND: true,
      BUNCRAWL_PLAYGROUND_TURNSTILE_SECRET: turnstile.secret,
    } as const;
    expect(() => playgroundConfig(env)).toThrow("TURNSTILE_HOSTNAMES");
    expect(
      playgroundConfig({ ...env, BUNCRAWL_PLAYGROUND_TURNSTILE_HOSTNAMES: "Play.example" })
        ?.turnstile,
    ).toEqual(turnstile);
  });
});

describe("jobs", () => {
  test("only playground jobs can be read or cancelled", async () => {
    const { db, playground, post } = await setup();
    const { job: outside } = await enqueueJob(db, {
      submission: { type: "crawl", url: site(1) },
      limits: { maxItems: 1, timeoutMs: 1000 },
    });
    const { body } = await post("crawl", { url: site(2) });
    const call = (id: string, method = "GET") =>
      playground.job("crawl", new Request(`http://localhost/x`, { method }), id, "203.0.114.1");
    expect((await call(outside.id)).status).toBe(404);
    expect((await call(outside.id, "DELETE")).status).toBe(404);
    expect((await getJob(db, outside.id))?.state).toBe("queued");
    expect((await call(body.jobId)).status).toBe(200);
    expect((await call(body.jobId, "DELETE")).status).toBe(200);
    expect((await getJob(db, body.jobId))?.state).toBe("cancelled");
  });

  test("a worker runs several jobs at once", async () => {
    const { db, post } = await setup();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++)
      ids.push((await post("map", { url: site(i) }, `203.0.114.${i + 1}`)).body.jobId as string);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const started = new Set<string>();
    const worker = new DiscoveryWorker({
      db,
      dispatch: { listen: async () => {}, close: () => {} },
      pollMs: 10,
      jobConcurrency: 3,
      resolver: async () => ["8.8.8.8"],
      fetchImpl: async (input) => {
        started.add(new URL(String(input)).host);
        await held;
        return new Response("ok", { headers: { "content-type": "text/html" } });
      },
    });
    const until = async (check: () => boolean | Promise<boolean>) => {
      for (let i = 0; i < 200 && !(await check()); i++) await Bun.sleep(10);
      expect(await check()).toBe(true);
    };
    await worker.start();
    try {
      await until(() => started.size === 3);
      release();
      await until(async () =>
        (await Promise.all(ids.map((id) => getJob(db, id)))).every(
          (job) => job?.state === "completed",
        ),
      );
    } finally {
      release();
      await worker.stop();
    }
  });

  test("shortens long crawled pages", () => {
    const document = { markdown: "x".repeat(300 * 1024), metadata: {} } as never;
    const trimmed = trimPlaygroundDocument(document).markdown!;
    expect(trimmed.length).toBeLessThan(257 * 1024);
    expect(trimmed).toEndWith("[Shortened in the playground]");
  });
});

test("the second scrape of a page is served from the real cache", async () => {
  const db = createDb({ DATABASE_URL: ":memory:" });
  await migrateDb(db);
  const cache = createScrapeCache(db);
  let fetches = 0;
  const { post } = await setup({
    cache,
    scrape: (request, context) =>
      scrapePage(
        request,
        {
          ...context,
          resolver: async () => ["8.8.8.8"],
          fetchImpl: async () => {
            fetches++;
            return new Response("<h1>Hello</h1><p>Some text</p>", {
              headers: { "content-type": "text/html" },
            });
          },
        },
        { cache },
      ),
  });
  const request = { url: site(1), renderJs: false };
  expect((await post("scrape", request)).body.data.metadata.cacheState).toBe("miss");
  expect((await post("scrape", request, "203.0.114.2")).body.data.metadata.cacheState).toBe("hit");
  expect(fetches).toBe(1);
});

describe("visitorKey", () => {
  const key = (address?: string, headers?: Record<string, string>, header?: string) =>
    visitorKey(new Request("http://localhost", { headers }), address, header);

  test("groups IPv6 addresses by /64 and unwraps mapped IPv4", () => {
    expect(key("198.51.100.7")).toBe("198.51.100.7");
    expect(key("::ffff:198.51.100.7")).toBe("198.51.100.7");
    expect(key("2606:4700:1:2:aaaa::1")).toBe("2606:4700:1:2::/64");
    expect(key("2606:4700:1:2::9")).toBe("2606:4700:1:2::/64");
    expect(key("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
    expect(key(undefined)).toBe("unknown");
  });

  test("trusts only the configured header, and only the value the proxy appended", () => {
    const headers = { "x-forwarded-for": "1.1.1.1, 9.9.9.9" };
    expect(key("10.0.0.2", headers)).toBe("10.0.0.2");
    expect(key("10.0.0.2", headers, "x-forwarded-for")).toBe("9.9.9.9");
    expect(key("10.0.0.2", { "x-forwarded-for": "junk" }, "x-forwarded-for")).toBe("10.0.0.2");
  });
});

describe("configuration", () => {
  test("is off by default, and leaves the routes unregistered", async () => {
    expect(playgroundConfig({ NODE_ENV: "production" })).toBeUndefined();
    const { db } = await setup();
    const paths = (config?: PlaygroundConfig) =>
      Object.keys(createRoutes(db, Promise.resolve({} as never), config)).filter((path) =>
        path.startsWith("/playground"),
      );
    expect(paths()).toEqual([]);
    expect(paths(playgroundConfig({ NODE_ENV: "test", BUNCRAWL_PLAYGROUND: true }))).toHaveLength(
      7,
    );
  });

  test("needs an API key in production", () => {
    const env = { NODE_ENV: "production", BUNCRAWL_PLAYGROUND: true } as const;
    expect(() => playgroundConfig(env)).toThrow("BUNCRAWL_API_KEY");
    expect(
      playgroundConfig({
        ...env,
        BUNCRAWL_API_KEY: "0123456789abcdef",
        BUNCRAWL_PLAYGROUND_BLOCKED_HOSTS: "Mine.example, 8.8.8.8",
      }),
    ).toEqual({
      ipHeader: undefined,
      dailyBudget: 2000,
      blockedHosts: ["mine.example"],
      blockedIps: ["8.8.8.8"],
    });
  });

  test("handlers receive the connection's address", async () => {
    const handler = endpoint((_request, address) => new Response(address), { public: true });
    const server = {
      requestIP: () => ({ address: "198.51.100.7", port: 1, family: "IPv4" as const }),
    };
    const response = await handler(new Request("http://localhost") as never, server);
    expect(await response.text()).toBe("198.51.100.7");
  });
});
