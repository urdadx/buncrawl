import type { Database } from "./index";

/** Playground jobs and their results are deleted this long after they were submitted. */
export const PLAYGROUND_JOB_RETENTION_MS = 24 * 60 * 60 * 1000;

export interface UsageLimit {
  key: string;
  /** Most that may be used in one window. */
  limit: number;
  windowMs: number;
  /** What this request uses; defaults to 1. */
  cost?: number;
}

export type UsageResult = { allowed: true } | { allowed: false; key: string; retryAfterMs: number };

/**
 * Checks every limit and, only when all of them have room, counts the request against each. The
 * check and the write are one synchronous transaction, so parallel requests cannot overshoot.
 * With `dryRun` nothing is counted.
 */
export function takePlaygroundUsage(
  db: Database,
  limits: readonly UsageLimit[],
  options: { dryRun?: boolean; now?: number } = {},
): UsageResult {
  const now = options.now ?? Date.now();
  const client = db.$client;
  const read = client.query<{ used: number }, [string, number]>(
    "SELECT used FROM playground_usage WHERE key = ? AND window_start = ?",
  );
  const write = client.query<unknown, [string, number, number, number]>(
    `INSERT INTO playground_usage (key, window_start, used, expires_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (key, window_start) DO UPDATE SET used = used + excluded.used`,
  );
  const take = client.transaction((): UsageResult => {
    let denied: { key: string; retryAfterMs: number } | undefined;
    for (const { key, limit, windowMs, cost = 1 } of limits) {
      const start = now - (now % windowMs);
      if ((read.get(key, start)?.used ?? 0) + cost <= limit) continue;
      const retryAfterMs = start + windowMs - now;
      // Report the limit that takes longest to clear; retrying before then would fail again.
      if (!denied || retryAfterMs > denied.retryAfterMs) denied = { key, retryAfterMs };
    }
    if (denied) return { allowed: false, ...denied };
    if (!options.dryRun)
      for (const { key, windowMs, cost = 1 } of limits) {
        const start = now - (now % windowMs);
        write.run(key, start, cost, start + windowMs);
      }
    return { allowed: true };
  });
  return take.immediate();
}

/** How much of a limit is left in its current window. Counts nothing. */
export function remainingPlaygroundUsage(
  db: Database,
  { key, limit, windowMs }: Omit<UsageLimit, "cost">,
  now = Date.now(),
): number {
  const row = db.$client
    .query<{ used: number }, [string, number]>(
      "SELECT used FROM playground_usage WHERE key = ? AND window_start = ?",
    )
    .get(key, now - (now % windowMs));
  return Math.max(0, limit - (row?.used ?? 0));
}

export function recordPlaygroundJob(
  db: Database,
  jobId: string,
  visitor: string,
  now = Date.now(),
): void {
  db.$client
    .query("INSERT INTO playground_jobs (job_id, visitor, created_at) VALUES (?, ?, ?)")
    .run(jobId, visitor, now);
}

export function isPlaygroundJob(db: Database, jobId: string): boolean {
  return db.$client.query("SELECT 1 FROM playground_jobs WHERE job_id = ?").get(jobId) !== null;
}

/** Unfinished playground jobs, optionally only one visitor's crawls. */
export function countActivePlaygroundJobs(db: Database, crawlsBy?: string): number {
  const row = db.$client
    .query<{ active: number }, [string | null, string | null]>(
      `SELECT count(*) AS active FROM playground_jobs AS playground
       INNER JOIN jobs ON jobs.id = playground.job_id
       WHERE jobs.state IN ('queued', 'running', 'cancelling')
         AND (? IS NULL OR (playground.visitor = ? AND jobs.type = 'crawl'))`,
    )
    .get(crawlsBy ?? null, crawlsBy ?? null);
  return row?.active ?? 0;
}

/** Deletes expired limit windows, and playground jobs past their retention with their results. */
export function prunePlayground(db: Database, now = Date.now()): void {
  const client = db.$client;
  const before = now - PLAYGROUND_JOB_RETENTION_MS;
  client.transaction(() => {
    client.query("DELETE FROM playground_usage WHERE expires_at <= ?").run(now);
    // SQLite only cascades with foreign_keys on, which this database does not set.
    for (const table of [
      "crawl_frontier",
      "crawl_hosts",
      "webhook_deliveries",
      "job_events",
      "job_items",
    ])
      client
        .query(
          `DELETE FROM ${table} WHERE job_id IN (SELECT job_id FROM playground_jobs WHERE created_at < ?)`,
        )
        .run(before);
    client
      .query(
        "DELETE FROM jobs WHERE id IN (SELECT job_id FROM playground_jobs WHERE created_at < ?)",
      )
      .run(before);
    client.query("DELETE FROM playground_jobs WHERE created_at < ?").run(before);
  })();
}
