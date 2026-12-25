import { GlobeSpinner } from "@buncrawl/ui/components/globe-spinner";
import { Button } from "@buncrawl/ui/components/button";
import { Dialog, DialogContent, DialogTitle } from "@buncrawl/ui/components/dialog";
import {
  BoxMinimalistic,
  Code,
  DangerTriangle,
  Maximize,
  Structure,
} from "@buncrawl/ui/components/icons";
import { EXAMPLE_URL } from "@buncrawl/ui/components/query-box";
import { Tabs, TabsList, TabsTrigger } from "@buncrawl/ui/components/tabs";
import { type PlaygroundKind, websiteUrl } from "@buncrawl/ui/lib/playground";
import { cn } from "@buncrawl/ui/lib/utils";
import { type ReactNode, useEffect, useMemo, useState } from "react";

import { CopyButton, iconButton } from "@/components/copy-button";
import { CodeBlock, ResultView } from "@/components/result-view";
import type { ApiError } from "@/lib/api";
import { type Run, usePlayground } from "@/lib/playground";
import { isJob, resultCount, type RunResult } from "@/lib/run-result";
import { card, tab, tabList } from "@/lib/site";
import { snippet, type SnippetLanguage, snippetLanguages } from "@/lib/snippets";

type Pane = "output" | "code";
type Shape = "visual" | "json";

export function OutputPanel({ kind }: { kind: PlaygroundKind }) {
  const { runs, url, options } = usePlayground();
  const run = runs[kind];
  const [pane, setPane] = useState<Pane>("output");
  const [shape, setShape] = useState<Shape>("visual");
  const [language, setLanguage] = useState<SnippetLanguage>("node");
  const [expanded, setExpanded] = useState(false);

  // A new run is what the visitor wants to see, whatever was open before.
  const running = run.status === "running";
  const [wasRunning, setWasRunning] = useState(running);
  if (running !== wasRunning) {
    setWasRunning(running);
    if (running) setPane("output");
  }

  const result = "result" in run ? run.result : undefined;
  // A job answers before it has found anything; until then there is nothing to show or copy.
  const waiting = running && (!result || (isJob(result) && resultCount(result) === 0));
  const shown = waiting ? undefined : result;

  const code = snippet(language, kind, websiteUrl(url) ?? EXAMPLE_URL, options[kind]);
  const json = useMemo(
    () => (result && shape === "json" ? JSON.stringify(result, shortenImages, 2) : ""),
    [result, shape],
  );

  const toolbar = (
    <Toolbar
      run={run}
      pane={pane}
      onPane={setPane}
      shape={shape}
      onShape={setShape}
      language={language}
      onLanguage={setLanguage}
    />
  );

  const copy =
    pane === "code"
      ? { label: "Copy code", text: () => code }
      : shown && {
          label: shape === "json" ? "Copy JSON" : "Copy result",
          text: () => copyable(shown, shape),
        };

  const content = (
    <Content
      actions={
        copy && (
          <>
            <CopyButton {...copy} />
            {!expanded && (
              <Button
                variant="outline"
                size="icon"
                aria-label="Expand"
                title="Expand"
                onClick={() => setExpanded(true)}
                className={iconButton}
              >
                <Maximize />
              </Button>
            )}
          </>
        )
      }
      // The buttons float over text, but would cover the first card of a result.
      clearActions={pane === "output" && shape === "visual"}
      busy={running}
    >
      {pane === "code" ? (
        <CodeBlock code={code} />
      ) : (
        <Output kind={kind} run={run} result={shown} json={shape === "json" ? json : undefined} />
      )}
    </Content>
  );

  return (
    <>
      <section
        aria-label="Output"
        className={cn(
          card,
          "flex min-h-[420px] flex-col overflow-hidden max-lg:max-h-[80svh] lg:sticky lg:top-20 lg:h-[calc(100svh-6.5rem)]",
        )}
      >
        {toolbar}
        {content}
      </section>
      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent className="flex h-[calc(100svh-2rem)] flex-col gap-0 overflow-hidden rounded-[8px] p-0 text-sm sm:max-w-[1100px] [&>[data-slot=dialog-close]]:top-3.5 [&>[data-slot=dialog-close]]:right-3">
          <DialogTitle className="sr-only">Output</DialogTitle>
          <div className="[&>div]:pr-14">{toolbar}</div>
          {content}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Toolbar({
  run,
  pane,
  onPane,
  shape,
  onShape,
  language,
  onLanguage,
}: {
  run: Run;
  pane: Pane;
  onPane: (pane: Pane) => void;
  shape: Shape;
  onShape: (shape: Shape) => void;
  language: SnippetLanguage;
  onLanguage: (language: SnippetLanguage) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
      <Tabs value={pane} onValueChange={(value: Pane) => onPane(value)}>
        <TabsList className={tabList} aria-label="Panel">
          <TabsTrigger value="output" className={tab}>
            <Structure className="max-sm:hidden" />
            Output
          </TabsTrigger>
          <TabsTrigger value="code" className={tab}>
            <Code className="max-sm:hidden" />
            Code
          </TabsTrigger>
        </TabsList>
      </Tabs>
      {/* On small screens the time stays beside these tabs and the next ones get their own row. */}
      <div className="ml-auto flex items-center gap-3 max-sm:contents">
        {pane === "output" && <Elapsed run={run} />}
        <div className="max-sm:basis-full">
          {pane === "output" ? (
            <Tabs key="shape" value={shape} onValueChange={(value: Shape) => onShape(value)}>
              <TabsList className={tabList} aria-label="Output format">
                <TabsTrigger value="visual" className={tab}>
                  Visual
                </TabsTrigger>
                <TabsTrigger value="json" className={tab}>
                  JSON
                </TabsTrigger>
              </TabsList>
            </Tabs>
          ) : (
            <Tabs
              key="language"
              value={language}
              onValueChange={(value: SnippetLanguage) => onLanguage(value)}
            >
              <TabsList className={tabList} aria-label="Language">
                {snippetLanguages.map((l) => (
                  <TabsTrigger key={l.id} value={l.id} className={tab}>
                    {l.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          )}
        </div>
      </div>
    </div>
  );
}

function Content({
  actions,
  clearActions,
  busy,
  children,
}: {
  actions?: ReactNode;
  /** Starts the content below the actions instead of beside them. */
  clearActions: boolean;
  busy: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative min-h-0 flex-1 overflow-y-auto overscroll-contain",
        // On small screens the panel has no set height for `min-h-full` to fill, so a notice grows.
        !actions && "flex flex-col",
      )}
    >
      {actions && (
        <div className="sticky top-3 z-10 float-right mt-3 mr-3 ml-2 flex gap-1.5">{actions}</div>
      )}
      <div
        className={cn(
          "min-h-full p-3 sm:p-4",
          !actions && "grid shrink-0 grow place-items-center",
          actions && clearActions && "pt-14 sm:pt-14",
        )}
        aria-live="polite"
        aria-busy={busy}
      >
        {children}
      </div>
    </div>
  );
}

function Output({
  kind,
  run,
  result,
  json,
}: {
  kind: PlaygroundKind;
  run: Run;
  /** What there is to show so far. */
  result?: RunResult;
  /** The result as JSON, when that is how it should be shown. */
  json?: string;
}) {
  if (run.status === "idle") return <Empty />;
  if (run.status === "failed") return <Failure error={run.error} />;
  if (!result) return <Working kind={kind} />;
  return json === undefined ? <ResultView result={result} /> : <CodeBlock code={json} />;
}

function Elapsed({ run }: { run: Run }) {
  const [now, setNow] = useState(0);
  const running = run.status === "running";
  useEffect(() => {
    if (!running) return;
    setNow(performance.now());
    const timer = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(timer);
  }, [running]);
  if (run.status === "idle") return null;
  const text = running
    ? `${(Math.max(0, now - run.startedAt) / 1000).toFixed(1)}s`
    : `${(run.elapsedMs / 1000).toFixed(run.elapsedMs < 10_000 ? 3 : 1)}s`;
  return (
    <span className="font-mono text-[13px] tracking-normal text-muted-foreground tabular-nums max-sm:ml-auto">
      {text}
    </span>
  );
}

function Notice({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex max-w-[340px] flex-col items-center py-10 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-muted [&_svg]:size-5">
        {icon}
      </span>
      <p className="mt-4 text-sm font-medium tracking-[-0.02em]">{title}</p>
      {children && <div className="mt-1 text-sm leading-5 text-muted-foreground">{children}</div>}
    </div>
  );
}

const Empty = () => <Notice icon={<BoxMinimalistic />} title="Your results will show up here" />;

const working: Record<PlaygroundKind, string> = {
  scrape: "Reading the page",
  branding: "Measuring colors and fonts",
  crawl: "Looking for pages to read",
  map: "Looking for URLs",
};

const Working = ({ kind }: { kind: PlaygroundKind }) => (
  <Notice icon={<GlobeSpinner className="size-6!" />} title={working[kind]} />
);

const LOCAL_COMMAND = "docker run -p 3000:3000 ghcr.io/urdadx/buncrawl:latest";

function Failure({ error }: { error: ApiError }) {
  const limited = error.overLimit;
  return (
    <Notice icon={<DangerTriangle />} title={error.message}>
      {error.retryAfter !== undefined && <p>Try again {when(error.retryAfter)}.</p>}
      {error.code === "PLAYGROUND_OFF" && (
        <p>
          Start it with <code className="font-code text-[13px]">BUNCRAWL_PLAYGROUND=1</code>.
        </p>
      )}
      {error.code === "PAGE_BLOCKED" && <p>The site turned away automated visitors.</p>}
      {limited && (
        <div className="mt-4 text-left">
          <p className="mb-2 text-center">Or run it yourself, without limits:</p>
          <div className="flex items-center gap-2 rounded-[6px] bg-muted p-2 pl-3">
            <code className="min-w-0 flex-1 font-code text-xs leading-[18px] tracking-normal break-words text-foreground">
              {LOCAL_COMMAND}
            </code>
            <CopyButton label="Copy command" text={() => LOCAL_COMMAND} />
          </div>
        </div>
      )}
    </Notice>
  );
}

function when(seconds: number): string {
  if (seconds < 60) return `in ${seconds} ${seconds === 1 ? "second" : "seconds"}`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `in ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  const hours = Math.ceil(minutes / 60);
  return `in ${hours} ${hours === 1 ? "hour" : "hours"}`;
}

/** A screenshot is hundreds of kilobytes of base64; show that it is there, not all of it. */
function shortenImages(_key: string, value: unknown): unknown {
  if (typeof value !== "string" || !value.startsWith("data:image/")) return value;
  return `${value.slice(0, 40)}… (${Math.round(value.length / 1024)} KB)`;
}

function copyable(result: RunResult, shape: Shape): string {
  if (shape === "json") return JSON.stringify(result, null, 2);
  if (!isJob(result)) {
    const { markdown, html, links, branding } = result.data;
    if (branding) return JSON.stringify(branding, null, 2);
    return markdown || html || links?.join("\n") || result.data.metadata.finalURL;
  }
  if (result.type === "map") return (result.urls ?? []).join("\n");
  return (result.documents ?? []).map((page) => page.markdown ?? "").join("\n\n---\n\n");
}
