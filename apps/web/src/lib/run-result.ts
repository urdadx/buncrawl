import type { JobResult, ScrapeResult } from "@/lib/api";

export type RunResult = ScrapeResult | JobResult;

export function isJob(result: RunResult): result is JobResult {
  return "jobId" in result;
}

export function resultCount(job: JobResult): number {
  return (job.type === "map" ? job.urls : job.documents)?.length ?? 0;
}

/** A job that ran out of time keeps what it found; it only failed outright if it found nothing. */
export function jobFailedEmpty(result: RunResult): boolean {
  return isJob(result) && result.state === "failed" && resultCount(result) === 0;
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** What a run brought back, in a few words. */
export function summarize(result: RunResult): string {
  if (!isJob(result)) return result.data.metadata.title || "1 page";
  if (jobFailedEmpty(result)) return result.error?.message ?? "Found nothing";
  return plural(resultCount(result), result.type === "map" ? "URL" : "page");
}
