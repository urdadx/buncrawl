import { QueryBox } from "@buncrawl/ui/components/query-box";
import { type PlaygroundKind, readPlaygroundOptions } from "@buncrawl/ui/lib/playground";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { OutputPanel } from "@/components/output-panel";
import { PageHeader } from "@/components/page-header";
import { RunHistory } from "@/components/run-history";
import { Settings } from "@/components/settings";
import type { PlaygroundLink } from "@/lib/link";
import { modeOf } from "@/lib/modes";
import { usePlayground } from "@/lib/playground";

const taglines: Record<PlaygroundKind, string> = {
  scrape: "Turn any page into clean data",
  crawl: "Follow links and read a site's pages",
  map: "Find the URLs on a site",
  branding: "Get a site's logo, colors and fonts",
};

export function PlaygroundPage({ kind, link }: { kind: PlaygroundKind; link: PlaygroundLink }) {
  const { url, setUrl, urlError, options, setOptions, runs, start, stop, reveal, setReveal } =
    usePlayground();
  const navigate = useNavigate();
  const output = useRef<HTMLDivElement>(null);
  const run = runs[kind];
  const running = run.status === "running";

  // Take over what the landing page passed along, then drop it from the address, so reloading or
  // going back doesn't start the request again.
  const followed = useRef(false);
  useEffect(() => {
    if (followed.current || link.url === undefined) return;
    followed.current = true;
    const chosen = readPlaygroundOptions(kind, link.options);
    setUrl(link.url);
    setOptions(kind, chosen);
    void navigate({ to: `/${kind}`, search: {}, replace: true, resetScroll: false });
    if (link.run) start({ kind, url: link.url, options: chosen });
  }, [kind, link, navigate, setOptions, setUrl, start]);

  // Where the panels stack, the output starts below the fold.
  useEffect(() => {
    if (reveal !== kind) return;
    setReveal(null);
    if (window.matchMedia("(max-width: 1023px)").matches)
      output.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [reveal, kind, setReveal]);

  return (
    <>
      <PageHeader title={modeOf(kind).label} kind={kind} />

      <div className="grid flex-1 items-start gap-6 p-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:p-6">
        <div className="flex min-w-0 flex-col gap-3">
          <QueryBox
            label={kind === "branding" ? "Website to read the branding of" : `Website to ${kind}`}
            value={url}
            onChange={setUrl}
            error={urlError}
            running={running}
            onStop={() => stop(kind)}
            className="rounded-[8px]"
            onSubmit={() => start({ kind, url, options: options[kind] })}
          >
            <span className="mr-auto text-[13px] text-muted-foreground">{taglines[kind]}</span>
          </QueryBox>
          {kind !== "branding" && <Settings kind={kind} />}
        </div>
        <div
          ref={output}
          className="min-w-0 scroll-mt-18 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:h-full"
        >
          <OutputPanel kind={kind} />
        </div>
        <RunHistory kind={kind} />
      </div>
    </>
  );
}
