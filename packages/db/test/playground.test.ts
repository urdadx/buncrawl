import { describe, expect, test } from "bun:test";

import {
  countActivePlaygroundJobs,
  createDb,
  enqueueCrawlUrl,
  enqueueJob,
  getCrawlFrontier,
  getJob,
  getJobEvents,
  getJobItems,
  isPlaygroundJob,
  migrateDb,
  PLAYGROUND_JOB_RETENTION_MS,
  prunePlayground,
  recordPlaygroundJob,
  requestJobCancellation,
  scheduleCrawlHost,
  takePlaygroundUsage,
} from "../src";

async function setup() {
  const db = createDb({ DATABASE_URL: ":memory:" });
  await migrateDb(db);
  return db;
}

async function submit(db: Awaited<ReturnType<typeof setup>>, type: "map" | "crawl") {
  const { job } = await enqueueJob(db, {
    submission: { type, url: "https://site.example/" },
    limits: { maxItems: 10, timeoutMs: 1000 },
  });
  return job.id;
}

describe("playground usage", () => {
  const minute = { key: "minute", limit: 2, windowMs: 60_000 };

  test("allows up to the limit, then again in the next window", async () => {
    const db = await setup();
    const take = (now: number) => takePlaygroundUsage(db, [minute], { now });
    expect(take(60_000)).toEqual({ allowed: true });
    expect(take(70_000)).toEqual({ allowed: true });
    expect(take(80_000)).toEqual({ allowed: false, key: "minute", retryAfterMs: 40_000 });
    expect(take(120_000)).toEqual({ allowed: true });
  });

  test("counts nothing when any limit is exceeded, or on a dry run", async () => {
    const db = await setup();
    const full = { key: "full", limit: 1, windowMs: 60_000, cost: 2 };
    for (let i = 0; i < 5; i++) {
      expect(takePlaygroundUsage(db, [minute, full], { now: 0 })).toMatchObject({ key: "full" });
      expect(takePlaygroundUsage(db, [minute], { now: 0, dryRun: true }).allowed).toBe(true);
    }
    expect(takePlaygroundUsage(db, [{ ...minute, cost: 2 }], { now: 0 }).allowed).toBe(true);
    expect(takePlaygroundUsage(db, [minute], { now: 0 }).allowed).toBe(false);
  });
});

test("counts a visitor's unfinished crawls and everyone's unfinished jobs", async () => {
  const db = await setup();
  const crawl = await submit(db, "crawl");
  recordPlaygroundJob(db, crawl, "a");
  recordPlaygroundJob(db, await submit(db, "map"), "a");
  const outside = await submit(db, "crawl");

  expect(isPlaygroundJob(db, crawl)).toBe(true);
  expect(isPlaygroundJob(db, outside)).toBe(false);
  expect(countActivePlaygroundJobs(db)).toBe(2);
  expect(countActivePlaygroundJobs(db, "a")).toBe(1);
  expect(countActivePlaygroundJobs(db, "b")).toBe(0);
  await requestJobCancellation(db, crawl);
  expect(countActivePlaygroundJobs(db, "a")).toBe(0);
});

test("prunes old playground jobs with their results, and leaves other jobs alone", async () => {
  const db = await setup();
  const now = Date.now();
  const [old, recent, outside] = [
    await submit(db, "crawl"),
    await submit(db, "crawl"),
    await submit(db, "crawl"),
  ];
  recordPlaygroundJob(db, old, "a", now - PLAYGROUND_JOB_RETENTION_MS - 1);
  recordPlaygroundJob(db, recent, "a", now);
  const limits = { maxDepth: 1, maxPages: 5, maxBytes: 1000, maxElapsedMs: 60_000 };
  const page = { url: "https://site.example/", origin: "https://site.example", depth: 0 };
  for (const id of [old, recent, outside]) {
    await scheduleCrawlHost(db, id, page.origin);
    await enqueueCrawlUrl(db, id, page, limits);
  }

  prunePlayground(db, now);
  expect(await getJob(db, old)).toBeUndefined();
  expect(await getJobItems(db, old)).toEqual([]);
  expect(await getJobEvents(db, old)).toEqual([]);
  expect(await getCrawlFrontier(db, old)).toEqual([]);
  expect(isPlaygroundJob(db, old)).toBe(false);
  for (const id of [recent, outside]) {
    expect(await getJob(db, id)).toBeDefined();
    expect(await getCrawlFrontier(db, id)).toHaveLength(1);
  }
});
