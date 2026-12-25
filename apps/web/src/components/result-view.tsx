import { Button } from "@buncrawl/ui/components/button";
import { AltArrowDown, Global } from "@buncrawl/ui/components/icons";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@buncrawl/ui/components/tabs";
import { highlight } from "@buncrawl/ui/lib/code";
import { cn } from "@buncrawl/ui/lib/utils";
import { type ReactNode, useMemo, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { BrandingView } from "@/components/branding-view";
import type { JobResult, PageDocument } from "@/lib/api";
import { isFinished } from "@/lib/api";
import { isJob, resultCount, type RunResult } from "@/lib/run-result";
import { card, tab, tabList } from "@/lib/site";

// Pages come from anywhere on the web: links must not vouch for them or learn where they opened.
const outside = { target: "_blank", rel: "noopener noreferrer nofollow" };

/** Links straight from a page; anything but http(s) is shown as text. */
function PageLink({ href, className }: { href: string; className?: string }) {
  if (!/^https?:\/\//i.test(href)) return <span className={className}>{href}</span>;
  return (
    <a
      href={href}
      {...outside}
      className={cn("underline-offset-2 hover:text-foreground hover:underline", className)}
    >
      {href}
    </a>
  );
}

function Favicon({ url }: { url: string }) {
  const [broken, setBroken] = useState(false);
  if (broken || !URL.canParse("/favicon.ico", url))
    return <Global className="mt-0.5 size-4 shrink-0 text-label" />;
  return (
    <img
      src={new URL("/favicon.ico", url).href}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className="mt-0.5 size-4 shrink-0 object-contain"
    />
  );
}

/** Long text stays fast to scroll by drawing only its start until asked for more. */
const FIRST_CHARACTERS = 20_000;

function Prose({ text, base }: { text: string; base: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? text : text.slice(0, FIRST_CHARACTERS);
  const rendered = useMemo(
    () => (
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => {
            const link = href && URL.canParse(href, base) ? new URL(href, base) : undefined;
            if (!link || !/^https?:$/.test(link.protocol)) return <span>{children}</span>;
            return (
              <a href={link.href} {...outside}>
                {children}
              </a>
            );
          },
          img: ({ src, alt }) =>
            typeof src === "string" && URL.canParse(src, base) ? (
              <img
                src={new URL(src, base).href}
                alt={alt ?? ""}
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            ) : null,
        }}
      >
        {shown}
      </Markdown>
    ),
    [shown, base],
  );
  return (
    <>
      <div className="page-prose">{rendered}</div>
      {shown.length < text.length && <ShowMore onClick={() => setAll(true)}>Show all</ShowMore>}
    </>
  );
}

function ShowMore({
  onClick,
  open = false,
  children,
}: {
  onClick: () => void;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <Button
      variant="ghost"
      onClick={onClick}
      aria-expanded={open}
      className="h-11 w-full gap-1.5 rounded-none text-sm tracking-[-0.02em] text-muted-foreground aria-expanded:bg-transparent"
    >
      {children}
      <AltArrowDown className={cn("size-4 transition-transform", open && "rotate-180")} />
    </Button>
  );
}

export function CodeBlock({ code, className }: { code: string; className?: string }) {
  // Colouring makes an element per token, too many for a whole page's source.
  const content = useMemo(() => (code.length > 40_000 ? code : highlight(code)), [code]);
  return (
    <pre
      className={cn(
        "font-code text-[13px] leading-5 tracking-normal break-words whitespace-pre-wrap",
        className,
      )}
    >
      <code>{content}</code>
    </pre>
  );
}

function LinkList({ links }: { links: string[] }) {
  if (links.length === 0) return <Nothing>No links found on this page.</Nothing>;
  return (
    <ol className="divide-y divide-border">
      {links.map((link, index) => (
        <li key={link} className="flex gap-3 py-2 text-[13px] leading-[18px]">
          <span className="w-6 shrink-0 text-right text-label tabular-nums">{index + 1}</span>
          <PageLink href={link} className="min-w-0 break-all text-muted-foreground" />
        </li>
      ))}
    </ol>
  );
}

function Nothing({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>;
}

function PageHeading({ page }: { page: PageDocument }) {
  const { finalURL, title } = page.metadata;
  return (
    <div className="flex gap-2.5">
      <Favicon url={finalURL} />
      <div className="min-w-0">
        <h3 className="text-base leading-[22px] font-medium tracking-[-0.02em] break-words">
          {title || finalURL}
        </h3>
        <PageLink
          href={finalURL}
          className="mt-1 block text-[13px] leading-[18px] break-all text-muted-foreground"
        />
      </div>
    </div>
  );
}

function ScrapedPage({ page, warning }: { page: PageDocument; warning?: string }) {
  const base = page.metadata.finalURL;
  const views: { id: string; label: string; content: ReactNode }[] = [];
  if (page.markdown !== undefined)
    views.push({
      id: "markdown",
      label: "Markdown",
      content: page.markdown ? (
        <Prose text={page.markdown} base={base} />
      ) : (
        <Nothing>This page has no readable text.</Nothing>
      ),
    });
  if (page.html !== undefined)
    views.push({ id: "html", label: "HTML", content: <CodeBlock code={page.html} /> });
  if (page.links !== undefined)
    views.push({
      id: "links",
      label: `Links (${page.links.length})`,
      content: <LinkList links={[...new Set(page.links)]} />,
    });
  if (page.screenshot?.startsWith("data:image/"))
    views.push({
      id: "screenshot",
      label: "Screenshot",
      content: (
        <img
          src={page.screenshot}
          alt={`Screenshot of ${base}`}
          className="w-full rounded-[4px] border border-border"
        />
      ),
    });

  if (page.branding)
    views.push({
      id: "branding",
      label: "Branding",
      content: <BrandingView branding={page.branding} />,
    });

  return (
    <article className={cn(card, "p-4")}>
      <PageHeading page={page} />
      {warning && (
        <p className="mt-3 rounded-[4px] bg-[#fef6e7] px-3 py-2 text-[13px] leading-[18px] text-[#7a4b00]">
          {warning}
        </p>
      )}
      <Tabs
        key={views.map((view) => view.id).join()}
        defaultValue={views[0]?.id}
        className="mt-4 gap-4"
      >
        {views.length > 1 && (
          <div className="max-w-full overflow-x-auto [scrollbar-width:none]">
            <TabsList className={tabList}>
              {views.map((view) => (
                <TabsTrigger key={view.id} value={view.id} className={tab}>
                  {view.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
        )}
        {views.map((view) => (
          <TabsContent
            key={view.id}
            value={view.id}
            className="min-w-0 border-t border-border pt-4"
          >
            {view.content}
          </TabsContent>
        ))}
      </Tabs>
    </article>
  );
}

function CrawledPage({ page }: { page: PageDocument }) {
  const [open, setOpen] = useState(false);
  const text = page.markdown ?? "";
  return (
    <article className={cn(card, "overflow-hidden")}>
      <div className="p-4">
        <PageHeading page={page} />
        {text && (
          <div className="mt-4 border-t border-border pt-4">
            {open ? (
              <Prose text={text} base={page.metadata.finalURL} />
            ) : (
              <p className="line-clamp-4 text-sm leading-[22px] break-words text-muted-foreground">
                {excerpt(text)}
              </p>
            )}
          </div>
        )}
      </div>
      {text.length > 200 && (
        <div className="border-t border-border">
          <ShowMore open={open} onClick={() => setOpen(!open)}>
            {open ? "Show less" : "Show more"}
          </ShowMore>
        </div>
      )}
    </article>
  );
}

/** The start of a page as plain words, without Markdown's marks. */
function excerpt(markdown: string): string {
  return markdown
    .slice(0, 2000)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^[#>\s|*-]+/gm, "")
    .replace(/\\([^\w\s])/g, "$1")
    .replace(/[*_`|]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 400);
}

/** Why a job ended before it was complete. */
function endedEarly(job: JobResult): string {
  if (job.state === "cancelled") return "Stopped. This is what it had found.";
  if (job.error?.code !== "DEADLINE_EXCEEDED") return job.error?.message ?? "The job failed.";
  const found = resultCount(job) > 0 ? "; this is what it had found" : " before anything was found";
  return `Time ran out${found}. The playground allows ${job.type === "map" ? 20 : 45} seconds.`;
}

function FailedPages({ items }: { items: JobResult["items"] }) {
  if (items.length === 0) return null;
  return (
    <details className={cn(card, "px-4 py-3 text-[13px] leading-[18px] text-muted-foreground")}>
      <summary className="cursor-pointer">
        {items.length} {items.length === 1 ? "page" : "pages"} could not be read
      </summary>
      <ul className="mt-2 flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.url} className="break-all">
            {item.url}
            {item.error && <span className="block text-label">{item.error.message}</span>}
          </li>
        ))}
      </ul>
    </details>
  );
}

function JobView({ job }: { job: JobResult }) {
  const count = resultCount(job);
  const noun = job.type === "map" ? "URLs" : "Pages";
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium tracking-[-0.02em]">
        {noun} ({count})
      </p>
      {isFinished(job) && job.state !== "completed" && (
        <p className="rounded-[6px] bg-[#fef6e7] px-3 py-2 text-[13px] leading-[18px] text-[#7a4b00]">
          {endedEarly(job)}
        </p>
      )}
      {job.type === "map"
        ? count > 0 && (
            <div className={cn(card, "px-4 py-1")}>
              <LinkList links={job.urls ?? []} />
            </div>
          )
        : job.documents?.map((page) => <CrawledPage key={page.metadata.sourceURL} page={page} />)}
      <FailedPages items={job.items.filter((item) => item.state === "failed")} />
    </div>
  );
}

export function ResultView({ result }: { result: RunResult }) {
  if (isJob(result)) return <JobView job={result} />;
  return <ScrapedPage page={result.data} warning={result.warning} />;
}
