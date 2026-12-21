import { Button } from "@buncrawl/ui/components/button";
import { Input } from "@buncrawl/ui/components/input";
import { cn } from "@buncrawl/ui/lib/utils";
import { Popover } from "@base-ui/react/popover";
import { Switch } from "@base-ui/react/switch";
import { Settings } from "@buncrawl/ui/components/icons";
import { type ReactNode, useId } from "react";

// The gear beside Run: a popover with the options of the selected mode.
// Every field and default is the API's own (docs: api/scrape, api/crawl, api/map).

export const scrapeFormats = [
  { id: "markdown", label: "Markdown" },
  { id: "html", label: "HTML" },
  { id: "links", label: "Links" },
  { id: "screenshots", label: "Screenshot" },
] as const;
type Format = (typeof scrapeFormats)[number]["id"];

export type QueryOptions = {
  scrape: { formats: Format[]; renderJs: "auto" | "on" | "off"; onlyMainContent: boolean };
  crawl: { maxPages: number; maxDepth: number; pathPrefix: boolean; includeSubdomains: boolean };
  map: { maxUrls: number; maxDepth: number; pathPrefix: boolean; includeSubdomains: boolean };
};
export type QueryMode = keyof QueryOptions;

export const defaultOptions: QueryOptions = {
  scrape: { formats: ["markdown"], renderJs: "auto", onlyMainContent: true },
  crawl: { maxPages: 100, maxDepth: 10, pathPrefix: true, includeSubdomains: false },
  map: { maxUrls: 100, maxDepth: 10, pathPrefix: false, includeSubdomains: false },
};

const titles: Record<QueryMode, string> = {
  scrape: "Scrape settings",
  crawl: "Crawl settings",
  map: "Map settings",
};

function Row({ label, hint, children, htmlFor }: { label: string; hint?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-border px-4 py-3">
      <div className="min-w-0">
        <label htmlFor={htmlFor} className="block text-[13px] leading-4 font-medium text-foreground">
          {label}
        </label>
        {hint && <p className="mt-1 text-xs leading-4 text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <Switch.Root
      checked={checked}
      onCheckedChange={onChange}
      aria-label={label}
      // exa's switch: a 34×20 rounded rectangle, black when on, with a square white thumb
      className="relative inline-flex h-5 w-[34px] shrink-0 items-center rounded-[6px] bg-[#dcdad7] p-[3px] transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 data-[checked]:bg-[#46a818]"
    >
      <Switch.Thumb className="size-3.5 rounded-[4px] bg-white transition-transform duration-150 data-[checked]:translate-x-[14px] motion-reduce:transition-none" />
    </Switch.Root>
  );
}

function NumberInput({
  id,
  value,
  max,
  onChange,
}: {
  id: string;
  value: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <Input
      id={id}
      type="number"
      inputMode="numeric"
      min={1}
      max={max}
      value={value}
      onChange={(e) => {
        const n = Math.round(Number(e.target.value));
        if (Number.isFinite(n)) onChange(Math.min(max, Math.max(1, n)));
      }}
      className="h-8 w-20 shrink-0 rounded-[4px] bg-white px-2 text-right font-mono text-[13px] text-foreground tabular-nums"
    />
  );
}

function Choice<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex shrink-0 rounded-[6px] bg-muted p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          onClick={() => onChange(o.id)}
          className={cn(
            "h-6 rounded-[4px] px-2 text-xs transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring",
            o.id === value
              ? "bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08),inset_0_0_0_1px_rgb(0_0_0/0.04)]"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function QuerySettings({
  mode,
  options,
  onChange,
}: {
  mode: QueryMode;
  options: QueryOptions;
  onChange: (next: QueryOptions) => void;
}) {
  const id = useId();
  const changed = JSON.stringify(options[mode]) !== JSON.stringify(defaultOptions[mode]);
  const set = <M extends QueryMode>(m: M, patch: Partial<QueryOptions[M]>) =>
    onChange({ ...options, [m]: { ...options[m], ...patch } });

  let body: ReactNode;
  if (mode === "scrape") {
    const o = options.scrape;
    body = (
      <>
        <div className="border-t border-border px-4 py-3">
          <p id={`${id}-formats`} className="text-[13px] leading-4 font-medium text-foreground">
            Formats
          </p>
          <div role="group" aria-labelledby={`${id}-formats`} className="mt-2.5 flex flex-wrap gap-1.5">
            {scrapeFormats.map((f) => {
              const on = o.formats.includes(f.id);
              // at least one format: the last one on can't be turned off
              const locked = on && o.formats.length === 1;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={on}
                  disabled={locked}
                  onClick={() =>
                    set("scrape", {
                      formats: on ? o.formats.filter((x) => x !== f.id) : [...o.formats, f.id],
                    })
                  }
                  className={cn(
                    "h-7 rounded-[4px] border px-2.5 text-xs transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
                    on
                      ? "border-[#b9e39b] bg-green-tint text-green-ink"
                      : "border-border bg-white text-muted-foreground hover:text-foreground",
                  )}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>
        <Row label="Render JavaScript" hint="Auto uses a browser only when the page needs one.">
          <Choice
            label="Render JavaScript"
            value={o.renderJs}
            onChange={(renderJs) => set("scrape", { renderJs })}
            options={[
              { id: "auto", label: "Auto" },
              { id: "on", label: "On" },
              { id: "off", label: "Off" },
            ]}
          />
        </Row>
        <Row label="Main content only" hint="Drop navigation, headers and footers.">
          <Toggle
            label="Main content only"
            checked={o.onlyMainContent}
            onChange={(onlyMainContent) => set("scrape", { onlyMainContent })}
          />
        </Row>
      </>
    );
  } else {
    const o = options[mode];
    const limitKey = mode === "crawl" ? "maxPages" : "maxUrls";
    const limit = mode === "crawl" ? options.crawl.maxPages : options.map.maxUrls;
    body = (
      <>
        <Row label={mode === "crawl" ? "Max pages" : "Max URLs"} htmlFor={`${id}-limit`}>
          <NumberInput
            id={`${id}-limit`}
            value={limit}
            max={100_000}
            onChange={(v) => set(mode, { [limitKey]: v } as Partial<QueryOptions[typeof mode]>)}
          />
        </Row>
        <Row label="Max depth" hint="Path segments below the start URL." htmlFor={`${id}-depth`}>
          <NumberInput id={`${id}-depth`} value={o.maxDepth} max={100} onChange={(maxDepth) => set(mode, { maxDepth })} />
        </Row>
        <Row label="Stay under start path">
          <Toggle label="Stay under start path" checked={o.pathPrefix} onChange={(pathPrefix) => set(mode, { pathPrefix })} />
        </Row>
        <Row label="Include subdomains">
          <Toggle
            label="Include subdomains"
            checked={o.includeSubdomains}
            onChange={(includeSubdomains) => set(mode, { includeSubdomains })}
          />
        </Row>
      </>
    );
  }

  return (
    <Popover.Root>
      <Popover.Trigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={titles[mode]}
            className="relative ml-auto rounded-[6px] bg-muted text-muted-foreground hover:bg-secondary data-[popup-open]:bg-secondary data-[popup-open]:text-foreground"
          />
        }
      >
        <Settings />
        {/* a green dot when this mode's settings differ from the defaults */}
        {changed && <span aria-hidden="true" className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" />}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={8} className="z-50">
          <Popover.Popup className="w-[300px] origin-[var(--transform-origin)] rounded-[8px] border border-[#e5e7eb] bg-white text-left shadow-[0_1px_2px_rgb(0_0_0/0.06),0_12px_32px_rgb(0_0_0/0.10)] transition-[transform,opacity] duration-150 outline-none data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 motion-reduce:transition-none">
            <div className="flex items-center justify-between px-4 py-3">
              <Popover.Title className="text-sm leading-5 font-semibold text-foreground">{titles[mode]}</Popover.Title>
              <button
                type="button"
                disabled={!changed}
                onClick={() => onChange({ ...options, [mode]: defaultOptions[mode] })}
                className="text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:underline disabled:opacity-40 disabled:hover:text-muted-foreground"
              >
                Reset
              </button>
            </div>
            {body}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
