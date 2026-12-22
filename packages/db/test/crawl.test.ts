import { expect, test } from "bun:test";
import {
  claimCrawlUrl,
  crawlLimitReached,
  createDb,
  discardDuplicateCrawlUrl,
  enqueueCrawlUrl,
  enqueueJob,
  finishCrawlUrl,
  getCrawlFrontier,
  getCrawlHost,
  getJobEvents,
  migrateDb,
  recoverCrawlLeases,
  samePageUrls,
  scheduleCrawlHost,
} from "../src";

const limits = { maxDepth: 2, maxPages: 3, maxBytes: 100, maxElapsedMs: 60_000 };

async function setup() {
  const db = createDb({ DATABASE_URL: ":memory:" });
  await migrateDb(db);
  const { job } = await enqueueJob(db, {
    submission: { type: "map", url: "https://site.example" },
    limits: { maxItems: 3, timeoutMs: 60_000 },
  });
  return { db, id: job.id };
}

test("atomically deduplicates URLs, obeys page/byte/time budgets and host delay", async () => {
  const { db, id } = await setup();
  const first = { url: "https://site.example/a", origin: "https://site.example", depth: 0 };
  await scheduleCrawlHost(db, id, first.origin, { minDelayMs: 100, maxConcurrency: 1 });
  expect(await enqueueCrawlUrl(db, id, first, limits)).toBe(true);
  expect(
    await enqueueCrawlUrl(db, id, { ...first, url: "https://site.example/deep", depth: 3 }, limits),
  ).toBe(false);
  expect(await enqueueCrawlUrl(db, id, first, limits)).toBe(false);
  expect((await getCrawlHost(db, id, first.origin))?.minDelayMs).toBe(100);
  for (const [name, depth] of [
    ["b", 1],
    ["c", 2],
  ] as const)
    expect(
      await enqueueCrawlUrl(
        db,
        id,
        { ...first, url: `https://site.example/${name}`, depth },
        limits,
      ),
    ).toBe(true);
  expect(await enqueueCrawlUrl(db, id, { ...first, url: "https://site.example/d" }, limits)).toBe(
    false,
  );
  const now = new Date();
  const [a, other] = await Promise.all([
    claimCrawlUrl(db, id, "worker-a", 1000, limits, now),
    claimCrawlUrl(db, id, "worker-b", 1000, limits, now),
  ]);
  expect([a, other].filter(Boolean)).toHaveLength(1);
  const lease = a ?? other!;
  expect((await getCrawlHost(db, id, first.origin))?.active).toBe(1);
  expect(
    await claimCrawlUrl(db, id, "worker-c", 1000, limits, new Date(now.getTime() + 200)),
  ).toBeUndefined();
  expect(
    await finishCrawlUrl(
      db,
      lease,
      { state: "completed", byteSize: 100 },
      new Date(now.getTime() + 200),
    ),
  ).toBe(true);
  expect((await getCrawlHost(db, id, first.origin))?.active).toBe(0);
  expect(
    await enqueueCrawlUrl(
      db,
      id,
      { ...first, url: "https://site.example/e" },
      { ...limits, maxPages: 5 },
      new Date(now.getTime() + 201),
    ),
  ).toBe(false);
  expect(
    await enqueueCrawlUrl(
      db,
      id,
      { ...first, url: "https://site.example/e" },
      { ...limits, maxPages: 5, maxBytes: 200 },
      new Date(now.getTime() + 60_001),
    ),
  ).toBe(false);
});

test("recovers expired host slots, fences old workers and deduplicates redirect targets", async () => {
  const { db, id } = await setup();
  const now = new Date();
  const origin = "https://site.example";
  await enqueueCrawlUrl(db, id, { url: `${origin}/old`, origin, depth: 0 }, limits, now);
  await enqueueCrawlUrl(db, id, { url: `${origin}/new`, origin, depth: 1 }, limits, now);
  const first = (await claimCrawlUrl(db, id, "old-worker", 100, limits, now))!;
  expect(await recoverCrawlLeases(db, new Date(now.getTime() + 101))).toBe(1);
  expect((await getCrawlHost(db, id, origin))?.active).toBe(0);
  const replacement = (await claimCrawlUrl(
    db,
    id,
    "new-worker",
    1000,
    limits,
    new Date(now.getTime() + 102),
  ))!;
  expect(replacement.leaseVersion).toBe(2);
  expect(
    await finishCrawlUrl(
      db,
      first,
      { state: "completed", byteSize: 1 },
      new Date(now.getTime() + 103),
    ),
  ).toBe(false);
  expect(
    await finishCrawlUrl(
      db,
      replacement,
      { state: "completed", byteSize: 12, finalUrl: `${origin}/new` },
      new Date(now.getTime() + 104),
    ),
  ).toBe(true);
  // The queued redirect target is dropped rather than kept as a document-less "completed" row.
  expect((await getCrawlFrontier(db, id)).map((row) => [row.url, row.state, row.finalUrl])).toEqual(
    [[`${origin}/old`, "completed", `${origin}/new`]],
  );
  expect(await enqueueCrawlUrl(db, id, { url: `${origin}/new`, origin, depth: 1 }, limits)).toBe(
    false,
  );
});

test("treats www and bare-domain URLs as one frontier entry", async () => {
  const { db, id } = await setup();
  const apex = "https://site.example";
  const www = "https://www.site.example";
  expect(await enqueueCrawlUrl(db, id, { url: `${apex}/a`, origin: apex, depth: 0 }, limits)).toBe(
    true,
  );
  expect(await enqueueCrawlUrl(db, id, { url: `${www}/a`, origin: www, depth: 0 }, limits)).toBe(
    false,
  );
  expect(await enqueueCrawlUrl(db, id, { url: `${www}/b`, origin: www, depth: 0 }, limits)).toBe(
    true,
  );
  expect(await enqueueCrawlUrl(db, id, { url: `${apex}/b`, origin: apex, depth: 0 }, limits)).toBe(
    false,
  );
  expect((await getCrawlFrontier(db, id)).map((row) => row.url)).toEqual([`${apex}/a`, `${www}/b`]);
});

test("treats a URL with and without its trailing slash as one frontier entry", async () => {
  const { db, id } = await setup();
  const apex = "https://site.example";
  const www = "https://www.site.example";
  const add = (url: string) =>
    enqueueCrawlUrl(db, id, { url, origin: new URL(url).origin, depth: 0 }, limits);
  expect(await add(`${apex}/about/`)).toBe(true);
  for (const url of [`${apex}/about`, `${www}/about`, `${www}/about/`])
    expect(await add(url)).toBe(false);
  expect(await add(`${apex}/contact`)).toBe(true);
  expect(await add(`${apex}/contact/`)).toBe(false);
  // The URL that is fetched keeps the spelling it was found with.
  expect((await getCrawlFrontier(db, id)).map((row) => row.url)).toEqual([
    `${apex}/about/`,
    `${apex}/contact`,
  ]);
});

test("samePageUrls toggles the slash and the www host, but not on the root path", () => {
  expect(samePageUrls("https://site.example/about?x=1")).toEqual([
    "https://site.example/about?x=1",
    "https://site.example/about/?x=1",
    "https://www.site.example/about?x=1",
    "https://www.site.example/about/?x=1",
  ]);
  expect(samePageUrls("https://site.example/")).toEqual([
    "https://site.example/",
    "https://www.site.example/",
  ]);
});

test("a redirect to a slashed URL dedupes its slashless twin", async () => {
  const { db, id } = await setup();
  const apex = "https://site.example";
  await enqueueCrawlUrl(db, id, { url: `${apex}/docs`, origin: apex, depth: 0 }, limits);
  const lease = (await claimCrawlUrl(db, id, "worker", 1000, limits))!;
  expect(
    await finishCrawlUrl(db, lease, {
      state: "completed",
      byteSize: 1,
      finalUrl: `${apex}/guide/`,
    }),
  ).toBe(true);
  expect(
    await enqueueCrawlUrl(db, id, { url: `${apex}/guide`, origin: apex, depth: 1 }, limits),
  ).toBe(false);
});

test("a bare-domain redirect to www consumes one page and dedupes both forms", async () => {
  const { db, id } = await setup();
  const apex = "https://site.example";
  const www = "https://www.site.example";
  await enqueueCrawlUrl(db, id, { url: `${apex}/`, origin: apex, depth: 0 }, limits);
  await enqueueCrawlUrl(db, id, { url: `${apex}/about`, origin: apex, depth: 0 }, limits);
  const lease = (await claimCrawlUrl(db, id, "worker", 1000, limits))!;
  expect(lease.url).toBe(`${apex}/`);
  expect(
    await finishCrawlUrl(db, lease, { state: "completed", byteSize: 1, finalUrl: `${www}/` }),
  ).toBe(true);
  // Neither form of the redirect target can be queued again.
  for (const url of [`${www}/`, `${apex}/`])
    expect(
      await enqueueCrawlUrl(db, id, { url, origin: new URL(url).origin, depth: 1 }, limits),
    ).toBe(false);
  // Only real pages count toward maxPages (3): one slot is still free.
  expect(await enqueueCrawlUrl(db, id, { url: `${www}/c`, origin: www, depth: 1 }, limits)).toBe(
    true,
  );
  expect(await enqueueCrawlUrl(db, id, { url: `${www}/d`, origin: www, depth: 1 }, limits)).toBe(
    false,
  );
  expect(await getCrawlFrontier(db, id)).toHaveLength(limits.maxPages);
});

test("reserves the global byte budget across hosts and enforces the robots delay", async () => {
  const { db, id } = await setup();
  const now = new Date();
  const budget = { ...limits, maxBytes: 100 };
  const urls = ["https://a.example/a", "https://b.example/b"];
  for (const url of urls)
    await enqueueCrawlUrl(db, id, { url, origin: new URL(url).origin, depth: 0 }, budget, now);
  await scheduleCrawlHost(db, id, "https://a.example", { minDelayMs: 200 });
  const first = (await claimCrawlUrl(db, id, "a", 1000, budget, now))!;
  expect(first.byteBudget).toBe(100);
  expect(await claimCrawlUrl(db, id, "b", 1000, budget, now)).toBeUndefined();
  expect(
    await finishCrawlUrl(
      db,
      first,
      { state: "completed", byteSize: 20 },
      new Date(now.getTime() + 1),
    ),
  ).toBe(true);
  expect(await claimCrawlUrl(db, id, "b", 1000, budget, new Date(now.getTime() + 2))).toMatchObject(
    { url: urls[1], byteBudget: 80 },
  );
});

test("does not claim another page on a host before its delay expires", async () => {
  const { db, id } = await setup();
  const now = new Date();
  const origin = "https://site.example";
  const hostLimits = { ...limits, maxBytes: 30_000_000 };
  await scheduleCrawlHost(db, id, origin, { minDelayMs: 500, maxConcurrency: 2 });
  for (const path of ["/a", "/b"])
    await enqueueCrawlUrl(db, id, { url: `${origin}${path}`, origin, depth: 0 }, hostLimits, now);
  const first = (await claimCrawlUrl(db, id, "worker-a", 1000, hostLimits, now))!;
  expect(
    await claimCrawlUrl(db, id, "worker-b", 1000, hostLimits, new Date(now.getTime() + 499)),
  ).toBeUndefined();
  expect(
    await claimCrawlUrl(db, id, "worker-b", 1000, hostLimits, new Date(now.getTime() + 500)),
  ).toMatchObject({ url: `${origin}/b` });
  expect((await getCrawlHost(db, id, origin))?.active).toBe(2);
  expect(first.url).toBe(`${origin}/a`);
});

test("discards a page whose redirect lands on an already-crawled page and frees its slot", async () => {
  const { db, id } = await setup();
  const origin = "https://site.example";
  await enqueueCrawlUrl(db, id, { url: `${origin}/`, origin, depth: 0 }, limits);
  await enqueueCrawlUrl(db, id, { url: `${origin}/menu-item`, origin, depth: 0 }, limits);
  const home = (await claimCrawlUrl(db, id, "worker", 1000, limits))!;
  await finishCrawlUrl(db, home, { state: "completed", byteSize: 1, finalUrl: `${origin}/` });
  const alias = (await claimCrawlUrl(db, id, "worker", 1000, limits))!;
  expect(alias.url).toBe(`${origin}/menu-item`);
  // Not a duplicate when the redirect lands somewhere new.
  expect(await discardDuplicateCrawlUrl(db, alias, `${origin}/fresh`)).toBe(false);
  expect(await discardDuplicateCrawlUrl(db, alias, `https://www.site.example/`)).toBe(true);
  expect((await getCrawlFrontier(db, id)).map((row) => row.url)).toEqual([`${origin}/`]);
  expect((await getCrawlHost(db, id, origin))?.active).toBe(0);
  // A discarded lease cannot be finished afterwards.
  expect(await finishCrawlUrl(db, alias, { state: "completed", byteSize: 1 })).toBe(false);
  expect(await enqueueCrawlUrl(db, id, { url: `${origin}/b`, origin, depth: 0 }, limits)).toBe(
    true,
  );
  expect(await enqueueCrawlUrl(db, id, { url: `${origin}/c`, origin, depth: 0 }, limits)).toBe(
    true,
  );
});

test("a second job crawling the same origin still gets its own host row", async () => {
  const { db, id: first } = await setup();
  const { job: second } = await enqueueJob(db, {
    submission: { type: "map", url: "https://site.example" },
    limits: { maxItems: 3, timeoutMs: 60_000 },
  });
  const origin = "https://site.example";
  for (const jobId of [first, second.id])
    expect(await enqueueCrawlUrl(db, jobId, { url: `${origin}/`, origin, depth: 0 }, limits)).toBe(
      true,
    );
  // Claiming requires the job's host row; the in-process host memo must not skip creating it.
  expect(await getCrawlHost(db, second.id, origin)).toBeDefined();
  expect((await claimCrawlUrl(db, second.id, "worker", 1000, limits))?.url).toBe(`${origin}/`);
});

test("emits page_completed for each finished page, but not for a fenced worker", async () => {
  const { db, id } = await setup();
  const origin = "https://site.example";
  const now = new Date();
  await enqueueCrawlUrl(db, id, { url: `${origin}/ok`, origin, depth: 0 }, limits, now);
  await enqueueCrawlUrl(db, id, { url: `${origin}/bad`, origin, depth: 1 }, limits, now);
  const ok = (await claimCrawlUrl(db, id, "worker", 1000, limits, now))!;
  await finishCrawlUrl(db, ok, { state: "completed", byteSize: 1, finalUrl: `${origin}/ok/` }, now);
  const later = new Date(now.getTime() + 10);
  const bad = (await claimCrawlUrl(db, id, "worker", 1000, limits, later))!;
  const error = { code: "HTTP_ERROR", message: "Page returned HTTP 404", retryable: false };
  await finishCrawlUrl(db, bad, { state: "failed", byteSize: 0, error }, later);
  // The lease was already finished, so a stale retry is rejected without a second event.
  expect(await finishCrawlUrl(db, bad, { state: "completed", byteSize: 0 }, later)).toBe(false);

  const pages = (await getJobEvents(db, id)).filter((event) => event.type === "page_completed");
  expect(pages.map((event) => event.payload)).toEqual([
    { url: `${origin}/ok`, depth: 0, state: "completed", finalUrl: `${origin}/ok/` },
    { url: `${origin}/bad`, depth: 1, state: "failed", error },
  ]);
});

test("reports which crawl limit was reached", async () => {
  const { db, id } = await setup();
  const origin = "https://site.example";
  const now = new Date();
  const roomy = { maxDepth: 2, maxPages: 5, maxBytes: 100, maxElapsedMs: 60_000 };
  expect(await crawlLimitReached(db, id, roomy, now)).toBeUndefined();
  await enqueueCrawlUrl(db, id, { url: `${origin}/a`, origin, depth: 1 }, roomy, now);
  const lease = (await claimCrawlUrl(db, id, "worker", 1000, roomy, now))!;
  await finishCrawlUrl(db, lease, { state: "completed", byteSize: 1 }, now);
  expect(await crawlLimitReached(db, id, { ...roomy, maxPages: 1 }, now)).toBe("pages");
  expect(await crawlLimitReached(db, id, { ...roomy, maxBytes: 1 }, now)).toBe("bytes");
  // Time wins over the other limits, so a timeout is never mistaken for a finished crawl.
  const late = new Date(now.getTime() + 60_000);
  expect(await crawlLimitReached(db, id, { ...roomy, maxPages: 1 }, late)).toBe("time");
  expect(await crawlLimitReached(db, "job_missing", roomy, now)).toBe("missing");
});
