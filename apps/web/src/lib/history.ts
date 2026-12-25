import type { PlaygroundKind, PlaygroundOptions } from "@buncrawl/ui/lib/playground";
import { readPlaygroundOptions } from "@buncrawl/ui/lib/playground";

import { modes } from "@/lib/modes";

export const RUNS_KEY = "buncrawl:playground-runs";
const MAX_RUNS = 500;
/** The server deletes playground jobs after a day. */
export const JOB_LIFETIME_MS = 24 * 60 * 60 * 1000;

export interface PastRun {
  id: string;
  kind: PlaygroundKind;
  url: string;
  options: PlaygroundOptions[PlaygroundKind];
  at: number;
  ok: boolean;
  /** Ended by the visitor, not by finishing or failing. */
  stopped?: boolean;
  /** "12 URLs", "3 pages", or what went wrong. */
  summary: string;
  elapsedMs: number;
  jobId?: string;
}

export type RunStatus = "completed" | "failed" | "stopped";

export const statusOf = (run: PastRun): RunStatus =>
  run.stopped ? "stopped" : run.ok ? "completed" : "failed";

/** Runs are kept in this browser only; there are no accounts. */
export function loadRuns(): PastRun[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(RUNS_KEY) ?? "[]");
    if (!Array.isArray(stored)) return [];
    return stored
      .filter(
        (run): run is PastRun =>
          modes.some((mode) => mode.id === run?.kind) &&
          typeof run.id === "string" &&
          typeof run.url === "string" &&
          typeof run.at === "number",
      )
      .map((run) => ({ ...run, options: readPlaygroundOptions(run.kind, run.options) }));
  } catch {
    return [];
  }
}

export function saveRuns(runs: PastRun[]): PastRun[] {
  const kept = runs.slice(0, MAX_RUNS);
  try {
    localStorage.setItem(RUNS_KEY, JSON.stringify(kept));
  } catch {
    // Storage is full or blocked; the list still works until the page closes.
  }
  return kept;
}
