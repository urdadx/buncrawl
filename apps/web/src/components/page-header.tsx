import { buttonVariants } from "@buncrawl/ui/components/button";
import { SidebarTrigger, useSidebar } from "@buncrawl/ui/components/sidebar";
import type { PlaygroundKind } from "@buncrawl/ui/lib/playground";
import { cn } from "@buncrawl/ui/lib/utils";

import { XLogo } from "@/components/brand-logos";
import type { Usage } from "@/lib/api";
import { usePlayground } from "@/lib/playground";
import { control, site } from "@/lib/site";

export function PageHeader({ title, kind }: { title: string; kind?: PlaygroundKind }) {
  const { state } = useSidebar();
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b border-border bg-background px-4 lg:px-6">
      <SidebarTrigger
        className={cn("rounded-[4px] [&_svg]:size-5", state === "expanded" && "md:hidden")}
      />
      <h1 className="text-base font-medium tracking-[-0.02em] whitespace-nowrap">{title}</h1>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <a
          href={site.x}
          target="_blank"
          rel="noopener"
          className={cn(buttonVariants(), control, "h-8 gap-1.5 px-3 hover:bg-[#6cc832]")}
        >
          <XLogo className="size-3.5" />
          <span>
            Follow me<span className="max-sm:sr-only"> on X</span>
          </span>
        </a>
        <RequestsLeft kind={kind} />
      </div>
    </header>
  );
}

/** What is left today for the page's endpoint, or for all of them on other pages. */
function RequestsLeft({ kind }: { kind?: PlaygroundKind }) {
  const { usage, options } = usePlayground();
  if (!usage) return null;
  const screenshots = kind === "scrape" && options.scrape.formats.includes("screenshots");
  const count = leftFor(usage.remaining, screenshots ? "branding" : kind);
  const reset = new Date(usage.resetsAt).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <p
      title={`${kind ? "For this endpoint" : "Across all endpoints"}. Resets at ${reset}.`}
      className={cn(
        "flex h-8 items-center rounded-[4px] bg-secondary px-3 text-sm font-medium tracking-[-0.02em] whitespace-nowrap tabular-nums",
        count === 0 && "bg-[#fdecea] text-[#b42318]",
      )}
    >
      {count}
      <span className="max-sm:sr-only">&nbsp;{count === 1 ? "request" : "requests"}</span>
      &nbsp;left
    </p>
  );
}

function leftFor(remaining: Usage["remaining"], kind?: PlaygroundKind): number {
  if (kind === "branding") return remaining.browser;
  if (kind) return remaining[kind];
  // Screenshots and branding are scrapes, so they are already in that number.
  return remaining.scrape + remaining.crawl + remaining.map;
}
