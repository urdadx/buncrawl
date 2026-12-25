import { Button } from "@buncrawl/ui/components/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@buncrawl/ui/components/collapsible";
import { Add, AltArrowRight, Minus } from "@buncrawl/ui/components/icons";
import { Input } from "@buncrawl/ui/components/input";
import { Segmented } from "@buncrawl/ui/components/query-box";
import { Switch } from "@buncrawl/ui/components/switch";
import { playgroundCaps, type QueryMode, type RenderMode } from "@buncrawl/ui/lib/playground";
import { cn } from "@buncrawl/ui/lib/utils";
import { type ReactNode, useEffect, useId, useState } from "react";

import { FormatPicker } from "@/components/format-picker";
import { usePlayground } from "@/lib/playground";
import { card, site } from "@/lib/site";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Collapsible defaultOpen>
      <CollapsibleTrigger className="group flex h-13 w-full cursor-pointer items-center justify-between px-4 text-sm font-medium tracking-[-0.02em] outline-none transition-colors hover:bg-[#fafaf9] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-panel-open:hover:bg-transparent">
        {title}
        <AltArrowRight className="size-4 text-muted-foreground transition-transform duration-200 group-data-panel-open:rotate-90 motion-reduce:transition-none" />
      </CollapsibleTrigger>
      <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none">
        <div className="flex flex-col gap-5 px-4 pt-1 pb-5">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function Row({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={id} className="block text-sm leading-5 font-medium tracking-[-0.02em]">
          {label}
        </label>
        {hint && <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <Row id={id} label={label} hint={hint}>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </Row>
  );
}

function Stepper({
  label,
  hint,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  hint?: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  // What is being typed may be empty or out of range for a moment; it settles on blur.
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const clamp = (number: number) => Math.min(max, Math.max(min, Math.round(number)));
  const button =
    "h-full w-9 rounded-none border-0 bg-transparent text-foreground hover:bg-muted active:not-aria-[haspopup]:translate-y-0 disabled:opacity-30";

  return (
    <Row id={id} label={label} hint={hint}>
      <div className="flex h-9 shrink-0 items-center overflow-hidden rounded-[4px] border border-[#e5e7eb] focus-within:ring-2 focus-within:ring-ring">
        <Button
          variant="ghost"
          size="icon"
          className={button}
          aria-label={`Lower ${label.toLowerCase()}`}
          disabled={value <= min}
          onClick={() => onChange(clamp(value - step))}
        >
          <Minus />
        </Button>
        <Input
          id={id}
          inputMode="numeric"
          value={text}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "");
            setText(digits);
            const number = Number(digits);
            if (digits !== "" && number >= min && number <= max) onChange(number);
          }}
          onBlur={() => {
            const settled = text === "" ? value : clamp(Number(text));
            setText(String(settled));
            onChange(settled);
          }}
          className="h-full w-12 rounded-none border-y-0 border-x border-[#e5e7eb] px-0 text-center text-sm tabular-nums shadow-none focus-visible:border-[#e5e7eb] focus-visible:ring-0 md:text-sm"
        />
        <Button
          variant="ghost"
          size="icon"
          className={button}
          aria-label={`Raise ${label.toLowerCase()}`}
          disabled={value >= max}
          onClick={() => onChange(clamp(value + step))}
        >
          <Add />
        </Button>
      </div>
    </Row>
  );
}

function MaxHint({ max }: { max: number }) {
  return (
    <>
      Max: {max}.{" "}
      <a
        href={site.selfHosting}
        target="_blank"
        rel="noopener"
        className="text-green-ink underline underline-offset-2"
      >
        Self-host
      </a>{" "}
      for more.
    </>
  );
}

function ScrapeSettings() {
  const { options, setOptions } = usePlayground();
  const { formats, renderJs, onlyMainContent } = options.scrape;
  const renderId = useId();
  return (
    <>
      <Section title="Outputs">
        <FormatPicker
          value={formats}
          onChange={(chosen) => setOptions("scrape", { formats: chosen })}
        />
      </Section>
      <Section title="Page">
        <Toggle
          label="Main content only"
          hint="Drop navigation, headers and footers"
          checked={onlyMainContent}
          onChange={(checked) => setOptions("scrape", { onlyMainContent: checked })}
        />
        <Row
          id={renderId}
          label="Render JavaScript"
          hint="Auto opens a browser only when the page needs one"
        >
          <Segmented<RenderMode>
            label="Render JavaScript"
            value={renderJs}
            onChange={(mode) => setOptions("scrape", { renderJs: mode })}
            options={[
              { value: "auto", label: "Auto" },
              { value: "on", label: "On" },
              { value: "off", label: "Off" },
            ]}
          />
        </Row>
      </Section>
    </>
  );
}

function SiteSettings({ kind }: { kind: "crawl" | "map" }) {
  const { options, setOptions } = usePlayground();
  const { maxDepth, pathPrefix, includeSubdomains } = options[kind];
  return (
    <>
      <Section title="Limits">
        {kind === "crawl" ? (
          <Stepper
            label="Number of pages"
            hint={<MaxHint max={playgroundCaps.crawl.maxPages} />}
            value={options.crawl.maxPages}
            min={1}
            max={playgroundCaps.crawl.maxPages}
            onChange={(maxPages) => setOptions("crawl", { maxPages })}
          />
        ) : (
          <Stepper
            label="Number of URLs"
            hint={<MaxHint max={playgroundCaps.map.maxUrls} />}
            value={options.map.maxUrls}
            min={1}
            max={playgroundCaps.map.maxUrls}
            step={10}
            onChange={(maxUrls) => setOptions("map", { maxUrls })}
          />
        )}
        <Stepper
          label="Depth"
          hint="Path segments below the start URL"
          value={maxDepth}
          min={0}
          max={playgroundCaps[kind].maxDepth}
          onChange={(depth) => setOptions(kind, { maxDepth: depth })}
        />
      </Section>
      <Section title="Scope">
        <Toggle
          label="Stay under the start path"
          hint="Starting at /docs only follows links below /docs"
          checked={pathPrefix}
          onChange={(checked) => setOptions(kind, { pathPrefix: checked })}
        />
        <Toggle
          label="Include subdomains"
          hint="Also follow links to blog.example.com and the like"
          checked={includeSubdomains}
          onChange={(checked) => setOptions(kind, { includeSubdomains: checked })}
        />
      </Section>
    </>
  );
}

export function Settings({ kind }: { kind: QueryMode }) {
  return (
    <div className={cn(card, "divide-y divide-border overflow-hidden")}>
      {kind === "scrape" ? <ScrapeSettings /> : <SiteSettings kind={kind} />}
    </div>
  );
}
