import { isIP } from "node:net";

import type { CoercedEnvSchema } from "../env";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Map and crawl jobs the server runs at the same time while the playground is on. */
export const PLAYGROUND_JOB_CONCURRENCY = 4;

/** What one playground request may cost the server, and how often visitors may ask. */
export const PLAYGROUND_LIMITS = {
  bodyBytes: 8 * 1024,
  /** Every POST counts here first, valid or not. */
  submissions: { limit: 30, windowMs: MINUTE },
  /** Reads and cancellations of a visitor's jobs. */
  polls: { limit: 120, windowMs: MINUTE },
  /** Work per target site across all visitors, so nobody can use the server to flood one. */
  target: { limit: 10, windowMs: MINUTE },
  dailyBudget: 2000,
  budgetWindowMs: DAY,
  scrape: {
    cost: 1,
    timeoutMs: 20_000,
    cacheMs: 60 * MINUTE,
    perVisitor: { minute: 5, day: 30 },
    /** On top of the scrape limits, for screenshots and branding: both always need a browser. */
    browserPerVisitor: { minute: 2, day: 10 },
  },
  // A map fetches every page it lists, so it weighs as much as a crawl.
  map: { cost: 5, timeoutMs: 20_000, maxUrls: 100, perVisitor: { minute: 2, day: 10 } },
  crawl: {
    cost: 5,
    timeoutMs: 45_000,
    maxPages: 10,
    maxDepth: 2,
    perVisitor: { minute: 2, day: 5 },
  },
  jobBytes: 20 * 1024 * 1024,
  /** Characters kept of each crawled page; the rest is cut so stored results stay small. */
  pageCharacters: 256 * 1024,
  /** Requests at work at once, how many more may wait for a place, and for how long. */
  scrapeSlots: { active: 4, waiting: 8, waitMs: 10_000 },
  jobSlots: { active: PLAYGROUND_JOB_CONCURRENCY, waiting: 4, waitMs: 10_000 },
} as const;

export interface PlaygroundConfig {
  /** Trusted header holding the visitor's IP address; the connection's address when unset. */
  ipHeader?: string;
  dailyBudget: number;
  blockedHosts: readonly string[];
  blockedIps: readonly string[];
  /** The bot check visitors pass before anything runs; off when unset. */
  turnstile?: { secret: string; hostnames: readonly string[] };
}

type PlaygroundEnv = Pick<
  CoercedEnvSchema,
  | "NODE_ENV"
  | "BUNCRAWL_API_KEY"
  | "BUNCRAWL_PLAYGROUND"
  | "BUNCRAWL_PLAYGROUND_IP_HEADER"
  | "BUNCRAWL_PLAYGROUND_DAILY_BUDGET"
  | "BUNCRAWL_PLAYGROUND_BLOCKED_HOSTS"
  | "BUNCRAWL_PLAYGROUND_TURNSTILE_SECRET"
  | "BUNCRAWL_PLAYGROUND_TURNSTILE_HOSTNAMES"
>;

/** The playground's settings, or undefined when it is off. */
export function playgroundConfig(env: PlaygroundEnv): PlaygroundConfig | undefined {
  if (!env.BUNCRAWL_PLAYGROUND) return;
  // Without a key the whole API is open, so the playground's limits would protect nothing.
  if (env.NODE_ENV === "production" && !env.BUNCRAWL_API_KEY)
    throw new Error("BUNCRAWL_PLAYGROUND needs BUNCRAWL_API_KEY: without it /v1 has no limits");

  const blocked = hostList(env.BUNCRAWL_PLAYGROUND_BLOCKED_HOSTS);
  const secret = env.BUNCRAWL_PLAYGROUND_TURNSTILE_SECRET;
  const hostnames = hostList(env.BUNCRAWL_PLAYGROUND_TURNSTILE_HOSTNAMES);
  if (secret && hostnames.length === 0)
    throw new Error(
      "BUNCRAWL_PLAYGROUND_TURNSTILE_SECRET needs BUNCRAWL_PLAYGROUND_TURNSTILE_HOSTNAMES",
    );
  return {
    ipHeader: env.BUNCRAWL_PLAYGROUND_IP_HEADER,
    dailyBudget: env.BUNCRAWL_PLAYGROUND_DAILY_BUDGET ?? PLAYGROUND_LIMITS.dailyBudget,
    blockedHosts: blocked.filter((host) => isIP(host) === 0),
    blockedIps: blocked.filter((host) => isIP(host) !== 0),
    ...(secret && { turnstile: { secret, hostnames } }),
  };
}

function hostList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
}
