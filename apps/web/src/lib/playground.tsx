import {
  defaultPlaygroundOptions,
  type PlaygroundKind,
  type PlaygroundOptions,
  URL_ERROR,
  websiteUrl,
} from "@buncrawl/ui/lib/playground";
import { EXAMPLE_URL } from "@buncrawl/ui/components/query-box";
import { useNavigate } from "@tanstack/react-router";
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  ApiError,
  cancelJob,
  followJob,
  getUsage,
  isJobKind,
  type JobResult,
  requestBody,
  type ScrapeResult,
  scrapePage,
  startJob,
  type Usage,
} from "@/lib/api";
import { JOB_LIFETIME_MS, loadRuns, type PastRun, RUNS_KEY, saveRuns } from "@/lib/history";
import {
  deleteAllResults,
  deleteResults,
  readResult,
  savedResults,
  saveResult,
} from "@/lib/results";

export type RunResult = ScrapeResult | JobResult;

export type Run =
  | { status: "idle" }
  | { status: "running"; url: string; startedAt: number; result?: RunResult }
  | { status: "done"; url: string; elapsedMs: number; result: RunResult }
  | { status: "failed"; url: string; elapsedMs: number; error: ApiError };

export interface RunRequest<K extends PlaygroundKind = PlaygroundKind> {
  kind: K;
  url: string;
  options: PlaygroundOptions[K];
}

interface Playground {
  url: string;
  setUrl: (url: string) => void;
  urlError: string | null;
  options: PlaygroundOptions;
  setOptions: <K extends PlaygroundKind>(kind: K, patch: Partial<PlaygroundOptions[K]>) => void;
  runs: Record<PlaygroundKind, Run>;
  start: (request: RunRequest) => void;
  stop: (kind: PlaygroundKind) => void;
  history: PastRun[];
  reopen: (run: PastRun) => void;
  /** Deletes past runs and their results: one endpoint's, or all of them. */
  clearHistory: (kind?: PlaygroundKind) => void;
  /** What the visitor has left today; null until the server has said. */
  usage: Usage | null;
  /** Whether a past run's result can still be had. */
  hasResult: (run: PastRun) => boolean;
  loadResult: (
    run: PastRun,
    signal?: AbortSignal,
    onUpdate?: (job: JobResult) => void,
  ) => Promise<RunResult>;
  /** The endpoint whose output was just asked for, until its page has brought it into view. */
  reveal: PlaygroundKind | null;
  setReveal: (kind: PlaygroundKind | null) => void;
}

const PlaygroundContext = createContext<Playground | null>(null);

export function usePlayground(): Playground {
  const playground = use(PlaygroundContext);
  if (!playground) throw new Error("usePlayground needs a PlaygroundProvider");
  return playground;
}

const idle: Run = { status: "idle" };

/** Lives above the routes, so a run carries on while the visitor looks at another endpoint. */
export function PlaygroundProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [url, setUrlValue] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);
  const [options, setAllOptions] = useState(defaultPlaygroundOptions);
  const [runs, setRuns] = useState<Record<PlaygroundKind, Run>>({
    scrape: idle,
    crawl: idle,
    map: idle,
    branding: idle,
  });
  const [history, setHistory] = useState(loadRuns);
  const [reveal, setReveal] = useState<PlaygroundKind | null>(null);
  /** Results of this visit by run ID, for when the browser's storage is full or blocked. */
  const results = useRef(new Map<string, RunResult>());
  const active = useRef<
    Partial<Record<PlaygroundKind, { abort: AbortController; jobId?: string }>>
  >({});

  const [usage, setUsage] = useState<Usage | null>(null);

  const refreshUsage = useCallback(() => {
    getUsage().then(setUsage, () => {
      // The number is a courtesy; the server still enforces the limits.
    });
  }, []);

  // Coming back to the tab may be on a new day, or after runs in another tab.
  useEffect(() => {
    refreshUsage();
    window.addEventListener("focus", refreshUsage);
    return () => window.removeEventListener("focus", refreshUsage);
  }, [refreshUsage]);

  /** Runs whose results are in the browser's storage. */
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());
  const refreshSaved = useCallback(() => void savedResults().then(setSaved), []);

  // Other tabs share the storage: follow what they add and clear, or this one would write it back.
  useEffect(() => {
    refreshSaved();
    const changed = (event: StorageEvent) => {
      if (event.key !== RUNS_KEY && event.key !== null) return;
      setHistory(loadRuns());
      refreshSaved();
    };
    window.addEventListener("storage", changed);
    window.addEventListener("focus", refreshSaved);
    return () => {
      window.removeEventListener("storage", changed);
      window.removeEventListener("focus", refreshSaved);
    };
  }, [refreshSaved]);

  const setRun = useCallback(
    (kind: PlaygroundKind, run: Run) => setRuns((all) => ({ ...all, [kind]: run })),
    [],
  );

  const setUrl = useCallback((value: string) => {
    setUrlValue(value);
    setUrlError(null);
  }, []);

  const setOptions = useCallback<Playground["setOptions"]>(
    (kind, patch) => setAllOptions((all) => ({ ...all, [kind]: { ...all[kind], ...patch } })),
    [],
  );

  /** Runs `work` as the endpoint's current run, replacing and aborting an earlier one. */
  const track = useCallback(
    async (
      kind: PlaygroundKind,
      target: string,
      work: (signal: AbortSignal, onUpdate: (job: JobResult) => void) => Promise<RunResult>,
    ) => {
      active.current[kind]?.abort.abort();
      const abort = new AbortController();
      active.current[kind] = { abort };
      const startedAt = performance.now();
      const mine = () => active.current[kind]?.abort === abort;
      setRun(kind, { status: "running", url: target, startedAt });
      let outcome: Exclude<Run, { status: "idle" | "running" }> | undefined;
      try {
        const result = await work(abort.signal, (job) => {
          if (mine()) setRun(kind, { status: "running", url: target, startedAt, result: job });
        });
        outcome = { status: "done", url: target, elapsedMs: performance.now() - startedAt, result };
      } catch (caught) {
        if (abort.signal.aborted) return;
        const error =
          caught instanceof ApiError ? caught : new ApiError("UNKNOWN", "Something went wrong");
        outcome = {
          status: "failed",
          url: target,
          elapsedMs: performance.now() - startedAt,
          error,
        };
      }
      if (!mine()) return;
      delete active.current[kind];
      setRun(kind, outcome);
      return outcome;
    },
    [setRun],
  );

  const start = useCallback(
    ({ kind, url: typed, options: chosen }: RunRequest) => {
      const target = websiteUrl(typed || EXAMPLE_URL);
      if (!target) return setUrlError(URL_ERROR);
      setUrlError(null);
      setUrlValue(typed || EXAMPLE_URL);
      setReveal(kind);
      let jobId: string | undefined;
      const startedAt = performance.now();
      void track(kind, target, async (signal, onUpdate) => {
        const body = requestBody(kind, target, chosen);
        if (!isJobKind(kind)) return scrapePage(body, signal);
        ({ jobId } = await startJob(kind, body, signal));
        refreshUsage();
        const current = active.current[kind];
        if (current?.abort.signal === signal) current.jobId = jobId;
        return followJob(kind, jobId, signal, onUpdate);
      }).then((outcome) => {
        refreshUsage();
        if (outcome?.status === "failed" && outcome.error.overLimit) return;
        const id = crypto.randomUUID();
        const at = Date.now();
        if (outcome?.status === "done") {
          results.current.set(id, outcome.result);
          void saveResult(id, at, outcome.result).then(refreshSaved);
        }
        const entry: PastRun = {
          id,
          kind,
          url: target,
          options: chosen,
          at,
          ok: outcome?.status === "done" && !jobFailedEmpty(outcome.result),
          // Without an outcome, the run was stopped or replaced by another one.
          stopped:
            !outcome ||
            (outcome.status === "done" &&
              isJob(outcome.result) &&
              outcome.result.state === "cancelled"),
          summary: !outcome
            ? "Stopped before it finished"
            : outcome.status === "done"
              ? summarize(outcome.result)
              : outcome.error.message,
          elapsedMs: outcome?.elapsedMs ?? performance.now() - startedAt,
          jobId,
        };
        setHistory((all) => saveRuns([entry, ...all]));
      });
    },
    [track, refreshUsage, refreshSaved],
  );

  const stop = useCallback(
    (kind: PlaygroundKind) => {
      const current = active.current[kind];
      if (!current) return;
      if (!isJobKind(kind) || !current.jobId) {
        current.abort.abort();
        delete active.current[kind];
        return setRun(kind, idle);
      }
      // The job ends as cancelled, and following it brings in the pages it finished.
      void cancelJob(kind, current.jobId).catch(() => {
        current.abort.abort();
        delete active.current[kind];
        setRun(kind, idle);
      });
    },
    [setRun],
  );

  const hasResult = useCallback(
    (run: PastRun) =>
      results.current.has(run.id) ||
      saved.has(run.id) ||
      (run.jobId !== undefined && Date.now() - run.at < JOB_LIFETIME_MS),
    [saved],
  );

  /** From this visit, else from the browser's storage, else from the server. */
  const loadResult = useCallback<Playground["loadResult"]>(
    async (run, signal = new AbortController().signal, onUpdate = () => {}) => {
      const kept = results.current.get(run.id) ?? (await readResult(run.id));
      if (kept) return kept;
      if (!isJobKind(run.kind) || !run.jobId)
        throw new ApiError("RESULT_GONE", "This result is no longer saved");
      return followJob(run.kind, run.jobId, signal, onUpdate);
    },
    [],
  );

  const reopen = useCallback(
    (run: PastRun) => {
      const { kind } = run;
      setUrl(run.url);
      setOptions(kind, run.options);
      setReveal(kind);
      void navigate({ to: `/${kind}`, resetScroll: false });
      active.current[kind]?.abort.abort();
      delete active.current[kind];
      if (!hasResult(run)) return setRun(kind, idle);
      void track(kind, run.url, (signal, onUpdate) => loadResult(run, signal, onUpdate)).then(
        (outcome) => {
          if (outcome?.status !== "done") return;
          results.current.set(run.id, outcome.result);
          setRun(kind, { ...outcome, elapsedMs: run.elapsedMs });
        },
      );
    },
    [hasResult, loadResult, navigate, setOptions, setRun, setUrl, track],
  );

  const clearHistory = useCallback(
    (kind?: PlaygroundKind) => {
      const cleared = history.filter((run) => !kind || run.kind === kind).map((run) => run.id);
      for (const id of cleared) results.current.delete(id);
      setHistory((all) => saveRuns(kind ? all.filter((run) => run.kind !== kind) : []));
      void (kind ? deleteResults(cleared) : deleteAllResults()).then(refreshSaved);
    },
    [history, refreshSaved],
  );

  const value = useMemo<Playground>(
    () => ({
      url,
      setUrl,
      urlError,
      options,
      setOptions,
      runs,
      start,
      stop,
      history,
      reopen,
      clearHistory,
      usage,
      hasResult,
      loadResult,
      reveal,
      setReveal,
    }),
    [
      url,
      setUrl,
      urlError,
      options,
      setOptions,
      runs,
      start,
      stop,
      history,
      reopen,
      clearHistory,
      usage,
      hasResult,
      loadResult,
      reveal,
    ],
  );
  return <PlaygroundContext value={value}>{children}</PlaygroundContext>;
}

export function isJob(result: RunResult): result is JobResult {
  return "jobId" in result;
}

/** A job that ran out of time keeps what it found; it only failed outright if it found nothing. */
export function jobFailedEmpty(result: RunResult): boolean {
  return isJob(result) && result.state === "failed" && resultCount(result) === 0;
}

export function resultCount(job: JobResult): number {
  return (job.type === "map" ? job.urls : job.documents)?.length ?? 0;
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

function summarize(result: RunResult): string {
  if (!isJob(result)) return result.data.metadata.title || "1 page";
  if (jobFailedEmpty(result)) return result.error?.message ?? "Found nothing";
  return plural(resultCount(result), result.type === "map" ? "URL" : "page");
}
