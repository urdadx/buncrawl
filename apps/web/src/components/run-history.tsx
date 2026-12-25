import { Button } from "@buncrawl/ui/components/button";
import { CloseCircle } from "@buncrawl/ui/components/icons";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@buncrawl/ui/components/tabs";
import { defaultPlaygroundOptions, type PlaygroundKind } from "@buncrawl/ui/lib/playground";
import { cn } from "@buncrawl/ui/lib/utils";
import { type ReactNode, useState } from "react";

import { isJobKind } from "@/lib/api";
import { statusOf } from "@/lib/history";
import { modeOf } from "@/lib/modes";
import { type RunRequest, usePlayground } from "@/lib/playground";
import { card, tab, tabList } from "@/lib/site";

const { scrape, crawl, map } = defaultPlaygroundOptions;

const examples: { title: string; request: RunRequest }[] = [
  {
    title: "Turn a Wikipedia article into Markdown",
    request: { kind: "scrape", url: "https://en.wikipedia.org/wiki/Web_crawler", options: scrape },
  },
  {
    title: "Take a screenshot of a homepage",
    request: {
      kind: "scrape",
      url: "https://bun.sh",
      options: { ...scrape, formats: ["screenshots"] },
    },
  },
  {
    title: "Collect every link on Hacker News",
    request: {
      kind: "scrape",
      url: "https://news.ycombinator.com",
      options: { ...scrape, formats: ["links"], onlyMainContent: false },
    },
  },
  {
    title: "Read the first pages of the Hono docs",
    request: { kind: "crawl", url: "https://hono.dev/docs", options: { ...crawl, maxPages: 5 } },
  },
  {
    title: "List the pages of a documentation site",
    request: { kind: "map", url: "https://hono.dev", options: { ...map, maxUrls: 30 } },
  },
  {
    title: "Find every post on a blog",
    request: { kind: "map", url: "https://overreacted.io", options: { ...map, maxUrls: 50 } },
  },
  {
    title: "Get Bun's logo, colors and fonts",
    request: { kind: "branding", url: "https://bun.sh", options: {} },
  },
  {
    title: "Get Linear's logo, colors and fonts",
    request: { kind: "branding", url: "https://linear.app", options: {} },
  },
  {
    title: "Gather a blog's posts for a model",
    request: {
      kind: "crawl",
      url: "https://overreacted.io",
      options: { ...crawl, maxPages: 5, maxDepth: 1 },
    },
  },
];

/** The rest are in the activity logs. */
const SHOWN_RUNS = 20;

function RunCard({
  kind,
  title,
  aside,
  onClick,
}: {
  kind: PlaygroundKind;
  title: string;
  aside?: ReactNode;
  onClick: () => void;
}) {
  const mode = modeOf(kind);
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        card,
        "flex min-w-0 cursor-pointer flex-col gap-1.5 p-3 text-left transition-colors duration-150 outline-none hover:bg-[#fafaf9] focus-visible:ring-2 focus-visible:ring-ring",
      )}
    >
      <span className="flex w-full items-center gap-1.5 text-[13px] leading-[18px] text-muted-foreground">
        <mode.icon className="size-3.5 shrink-0" />
        {mode.label}
        {aside}
      </span>
      <span className="line-clamp-2 w-full text-[15px] leading-5 tracking-[-0.02em] break-words">
        {title}
      </span>
    </button>
  );
}

/** The endpoint's own past and example runs. */
export function RunHistory({ kind }: { kind: PlaygroundKind }) {
  const { history, reopen, clearHistory, start, setUrl, setOptions } = usePlayground();
  const past = history.filter((run) => run.kind === kind);
  const [shown, setShown] = useState(past.length > 0 ? "past" : "examples");

  function tryExample(request: RunRequest) {
    setUrl(request.url);
    setOptions(request.kind, request.options);
    start(request);
  }

  return (
    <section aria-label="Runs" className="min-w-0">
      <Tabs value={shown} onValueChange={setShown} className="gap-3">
        <div className="flex items-center justify-between">
          <TabsList className={tabList}>
            <TabsTrigger value="past" className={tab}>
              Past runs
            </TabsTrigger>
            <TabsTrigger value="examples" className={tab}>
              Example runs
            </TabsTrigger>
          </TabsList>
          {past.length > 0 && (
            <Button
              variant="ghost"
              onClick={() => clearHistory(kind)}
              className="rounded-[4px] text-[13px] text-muted-foreground"
            >
              Clear history
            </Button>
          )}
        </div>

        <TabsContent value="past">
          {past.length === 0 ? (
            <p className="rounded-[8px] border border-dashed border-[#e5e7eb] px-4 py-8 text-center text-sm text-muted-foreground">
              Your runs show up here. They are kept in this browser only.
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {past.slice(0, SHOWN_RUNS).map((run) => (
                <RunCard
                  key={run.id}
                  kind={run.kind}
                  title={run.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                  onClick={() => reopen(run)}
                  aside={
                    <span className="ml-auto flex min-w-0 items-center gap-1.5">
                      {statusOf(run) === "failed" && (
                        <CloseCircle className="size-3.5 shrink-0 text-[#b42318]" />
                      )}
                      <span className="truncate" title={run.summary}>
                        {run.ok
                          ? !isJobKind(run.kind)
                            ? ago(run.at)
                            : `${run.summary}, ${ago(run.at)}`
                          : run.stopped
                            ? "Stopped"
                            : "Failed"}
                      </span>
                    </span>
                  }
                />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="examples">
          <div className="grid gap-2 sm:grid-cols-2">
            {examples
              .filter((example) => example.request.kind === kind)
              .map((example) => (
                <RunCard
                  key={example.title}
                  kind={example.request.kind}
                  title={example.title}
                  onClick={() => tryExample(example.request)}
                />
              ))}
          </div>
        </TabsContent>
      </Tabs>
    </section>
  );
}

function ago(at: number): string {
  const minutes = Math.floor((Date.now() - at) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}
