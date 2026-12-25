import type { PlaygroundKind, PlaygroundOptions } from "@buncrawl/ui/lib/playground";

import { ENV } from "@/env";
import { botCheckOn, solveBotCheck } from "@/lib/bot-check";

const API = ENV.VITE_SERVER_URL.replace(/\/$/, "");

/** Crawls and maps run in the background; the rest answer right away. */
export type JobKind = "crawl" | "map";
export const isJobKind = (kind: PlaygroundKind): kind is JobKind =>
  kind === "crawl" || kind === "map";

export interface BrandingComponent {
  background?: string;
  textColor?: string;
  borderColor?: string;
  borderRadius?: string;
  shadow?: string;
}

/** The parts of the API's BrandingProfile shown here. */
export interface Branding {
  colorScheme?: "light" | "dark";
  brandName?: string;
  logo?: string | null;
  colors?: Partial<
    Record<
      "primary" | "secondary" | "accent" | "background" | "textPrimary" | "textSecondary" | "link",
      string
    >
  >;
  typography?: {
    fontFamilies?: { primary?: string; heading?: string; code?: string };
    fontSizes?: { h1?: string; h2?: string; h3?: string; body?: string };
    fontWeights?: { regular?: number; bold?: number };
  };
  spacing?: { baseUnit?: number; borderRadius?: string };
  components?: { buttonPrimary?: BrandingComponent; buttonSecondary?: BrandingComponent };
  images?: { logo?: string | null; logoAlt?: string | null; ogImage?: string | null };
}

export interface PageDocument {
  markdown?: string;
  html?: string;
  links?: string[];
  screenshot?: string;
  branding?: Branding;
  metadata: {
    sourceURL: string;
    finalURL: string;
    title?: string;
    statusCode: number;
    renderer?: string;
    cacheState?: "hit" | "miss";
  };
}

export interface ScrapeResult {
  success: true;
  data: PageDocument;
  warning?: string;
}

export interface JobItem {
  url: string;
  finalUrl: string | null;
  state: string;
  document?: PageDocument;
  error?: { code: string; message: string };
}

export interface JobResult {
  jobId: string;
  type: JobKind;
  state: "queued" | "running" | "completed" | "failed" | "cancelling" | "cancelled";
  createdAt: string;
  finishedAt?: string;
  error?: { code: string; message: string };
  progress: { total: number; succeeded: number; failed: number };
  items: JobItem[];
  urls?: string[];
  documents?: PageDocument[];
  next?: string;
}

/** A request the server refused, or one that never reached it. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    /** Seconds until it is worth trying again. */
    readonly retryAfter?: number,
  ) {
    super(message);
  }

  /** Refused by one of the playground's limits, before anything ran. */
  get overLimit(): boolean {
    return [
      "RATE_LIMITED",
      "TARGET_RATE_LIMITED",
      "CRAWL_IN_PROGRESS",
      "PLAYGROUND_BUSY",
      "PLAYGROUND_BUDGET_SPENT",
    ].includes(this.code);
  }
}

export function requestBody<K extends PlaygroundKind>(
  kind: K,
  url: string,
  options: PlaygroundOptions[K],
): Record<string, unknown> {
  if (kind === "branding") return { url, formats: ["branding"] };
  if (kind !== "scrape") return { url, ...options };
  const { renderJs, ...rest } = options as PlaygroundOptions["scrape"];
  return { url, ...rest, renderJs: renderJs === "auto" ? "auto" : renderJs === "on" };
}

/** What the server says when it turns a request down. */
interface Refusal {
  code?: string;
  error?: string;
  details?: string[];
  retryAfter?: number;
}

async function call<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API}/playground/api${path}`, init);
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new ApiError("UNREACHABLE", "Can't reach the Buncrawl server");
  }
  let refusal: Refusal | undefined;
  if (response.ok) {
    const body = (await response.json().catch(() => undefined)) as T | undefined;
    if (body) return body;
  } else {
    refusal = (await response.json().catch(() => undefined)) as Refusal | undefined;
  }
  if (init.signal?.aborted) throw new DOMException("Aborted", "AbortError");
  if (response.status === 404 && !refusal?.code)
    throw new ApiError("PLAYGROUND_OFF", "The playground is turned off on this server");
  throw new ApiError(
    refusal?.code ?? "HTTP_ERROR",
    refusal?.details?.[0] ?? refusal?.error ?? `The server answered with ${response.status}`,
    refusal?.retryAfter,
  );
}

const post = (body: unknown, signal: AbortSignal, session?: string): RequestInit => ({
  method: "POST",
  headers: {
    "content-type": "application/json",
    ...(session && { "x-playground-session": session }),
  },
  body: JSON.stringify(body),
  signal,
});

interface Session {
  value: string;
  expiresAt: number;
}

const SESSION_KEY = "buncrawl:playground-session";
let session: Session | undefined = loadSession();

function loadSession(): Session | undefined {
  try {
    return (JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "null") as Session) ?? undefined;
  } catch {
    return undefined;
  }
}

function setSession(value: Session | undefined): void {
  session = value;
  try {
    if (value) sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Storage is blocked: the check comes back after a reload.
  }
}

/** Proof of a passed bot check, kept in this tab for as long as the server accepts it. */
async function openSession(signal: AbortSignal): Promise<string> {
  if (session && Date.now() < session.expiresAt) return session.value;
  let token: string;
  try {
    token = await solveBotCheck(signal);
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ApiError(
      "BOT_CHECK_FAILED",
      "Couldn't confirm you're human. Turn off any ad blocker for this page and try again",
    );
  }
  const opened = await call<{ session: string; expiresInMs: number }>(
    "/session",
    post({ token }, signal),
  );
  // A minute early, so it never runs out on the way to the server.
  setSession({ value: opened.session, expiresAt: Date.now() + opened.expiresInMs - 60_000 });
  return opened.session;
}

/** Sends a request that does work, passing the bot check first where there is one. */
async function submit<T>(path: string, body: unknown, signal: AbortSignal): Promise<T> {
  if (!botCheckOn) return call<T>(path, post(body, signal));
  try {
    return await call<T>(path, post(body, signal, await openSession(signal)));
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "BOT_CHECK_REQUIRED") throw error;
    // The visitor's address changed, which ends the session.
    setSession(undefined);
    return call<T>(path, post(body, signal, await openSession(signal)));
  }
}

export const scrapePage = (body: unknown, signal: AbortSignal) =>
  submit<ScrapeResult>("/scrape", body, signal);

export interface Usage {
  /** Requests left today; `browser` is for screenshots and branding. */
  remaining: { scrape: number; browser: number; map: number; crawl: number };
  resetsAt: string;
}

export const getUsage = () => call<Usage>("/usage", {});

export const startJob = (kind: JobKind, body: unknown, signal: AbortSignal) =>
  submit<{ jobId: string }>(`/${kind}`, body, signal);

export const cancelJob = (kind: JobKind, jobId: string) =>
  call<unknown>(`/${kind}/${jobId}`, { method: "DELETE" });

/** A job's state and every result so far; long results come in several pages. */
async function getJob(kind: JobKind, jobId: string, signal: AbortSignal): Promise<JobResult> {
  const job = await call<JobResult>(`/${kind}/${jobId}`, { signal });
  let next = job.next;
  while (next) {
    // Only the query: behind a proxy the server's own idea of its address can be wrong.
    const page = await call<JobResult>(`/${kind}/${jobId}${new URL(next).search}`, { signal });
    job.items.push(...page.items);
    if (page.urls) job.urls = [...new Set([...(job.urls ?? []), ...page.urls])];
    if (page.documents) job.documents = [...(job.documents ?? []), ...page.documents];
    next = page.next;
  }
  delete job.next;
  return job;
}

export function isFinished(job: JobResult): boolean {
  return job.state === "completed" || job.state === "failed" || job.state === "cancelled";
}

/** Follows a job until it finishes, reporting every state on the way. */
export async function followJob(
  kind: JobKind,
  jobId: string,
  signal: AbortSignal,
  onUpdate: (job: JobResult) => void,
): Promise<JobResult> {
  while (true) {
    let wait = 1000;
    try {
      const job = await getJob(kind, jobId, signal);
      onUpdate(job);
      if (isFinished(job)) return job;
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== "RATE_LIMITED") throw error;
      wait = (error.retryAfter ?? 5) * 1000;
    }
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, wait);
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          reject(new DOMException("Aborted", "AbortError"));
        },
        { once: true },
      );
    });
  }
}
