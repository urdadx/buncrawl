import { Button } from "@buncrawl/ui/components/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@buncrawl/ui/components/tooltip";
import { cn } from "@buncrawl/ui/lib/utils";
import { ArrowUp, DocumentText, Global, Structure } from "@buncrawl/ui/components/icons";
import { defaultOptions, type QueryOptions, QuerySettings } from "@/components/QuerySettings";
import { type FormEvent, useEffect, useId, useState } from "react";

// exa's query box: white card, segmented mode switch, a settings gear and the send square.
// Run only checks the address for now; it will open the playground page once that exists.

const EXAMPLE_URL = "https://padyna.com";

const modes = [
  { id: "scrape", label: "Scrape", icon: DocumentText, tip: "Turn one page into clean Markdown" },
  {
    id: "crawl",
    label: "Crawl",
    icon: Global,
    tip: "Follow links and fetch every page on the site",
  },
  {
    id: "map",
    label: "Map",
    icon: Structure,
    tip: "List every URL on the site, without fetching pages",
  },
] as const;

type Mode = (typeof modes)[number]["id"];

// types the text, holds, deletes it and starts again; paused (and shown whole) when `paused`
// or when the visitor prefers reduced motion
function useTypewriter(text: string, paused: boolean) {
  const [shown, setShown] = useState(text);
  useEffect(() => {
    if (paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(text);
      return;
    }
    let n = 0;
    let deleting = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      n += deleting ? -1 : 1;
      setShown(text.slice(0, n));
      let wait = deleting ? 35 : 75 + Math.random() * 60;
      if (!deleting && n === text.length) {
        deleting = true;
        wait = 2200;
      } else if (deleting && n === 0) {
        deleting = false;
        wait = 600;
      }
      timer = setTimeout(tick, wait);
    };
    setShown("");
    timer = setTimeout(tick, 400);
    return () => clearTimeout(timer);
  }, [text, paused]);
  return shown;
}

function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: React.ReactNode; tip?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <TooltipProvider delay={300}>
      <div
        role="radiogroup"
        aria-label={label}
        className="inline-flex rounded-[6px] bg-muted p-0.5 shadow-[inset_0_0_0_1px_rgb(0_0_0/0.04)]"
      >
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Tooltip key={String(o.value)}>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => onChange(o.value)}
                    className={cn(
                      "inline-flex h-7 items-center gap-1 rounded-[4px] px-2 text-sm sm:gap-1.5 sm:px-3 tracking-[-0.02em] transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-3.5",
                      on
                        ? "bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08),inset_0_0_0_1px_rgb(0_0_0/0.04)]"
                        : "text-label hover:text-muted-foreground",
                    )}
                  >
                    {o.label}
                  </button>
                }
              />
              {o.tip && (
                <TooltipContent
                  side="top"
                  sideOffset={8}
                  // white card instead of the shared dark one, without the shared tooltip's arrow
                  className="rounded-[6px] border border-[#e5e7eb] bg-white tracking-[-0.01em] text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08),0_4px_12px_rgb(0_0_0/0.06)] [&>div]:hidden"
                >
                  {o.tip}
                </TooltipContent>
              )}
            </Tooltip>
          );
        })}
      </div>
    </TooltipProvider>
  );
}

export function QueryConsole() {
  const inputId = useId();
  const [url, setUrl] = useState("");
  const [mode, setMode] = useState<Mode>("scrape");
  const [focused, setFocused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<QueryOptions>(defaultOptions);

  const typed = useTypewriter(EXAMPLE_URL, url !== "" || focused);

  function submit(e: FormEvent) {
    e.preventDefault();
    const raw = (url.trim() || EXAMPLE_URL).replace(/^https?:\/\//, "");
    const host = raw.split(/[/?#]/)[0]?.toLowerCase() ?? "";
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) {
      setError("Enter a website address, like padyna.com");
      return;
    }
    setError(null);
  }

  return (
    <form onSubmit={submit} className="text-left">
      <div className="relative z-10 rounded-[12px] border border-[#e5e7eb] bg-card p-3.5 pr-2.5 pb-2.5">
        <label htmlFor={inputId} className="sr-only">
          Website to {mode}
        </label>
        <div className="mb-3 flex items-center gap-2.5">
          <Global className="size-[18px] shrink-0 text-label" />
          <div className="relative min-w-0 flex-1">
            <input
              id={inputId}
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setError(null);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${inputId}-error` : undefined}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder={focused ? EXAMPLE_URL : ""}
              autoComplete="off"
              spellCheck={false}
              className="w-full bg-transparent text-base leading-[22px] tracking-[-0.02em] text-foreground outline-none placeholder:text-label"
            />
            {/* typewriter placeholder: drawn over the empty input until the visitor clicks in */}
            {url === "" && !focused && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 flex items-center text-[15px] leading-[22px] tracking-[-0.02em] whitespace-nowrap text-label"
              >
                {typed}
                <span className="ml-px inline-block h-[18px] w-[1.5px] animate-[caret_1s_steps(1)_infinite] bg-foreground/60 motion-reduce:animate-none" />
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Segmented
            label="Mode"
            value={mode}
            onChange={setMode}
            options={modes.map((m) => ({
              value: m.id,
              tip: m.tip,
              label: (
                <>
                  <m.icon aria-hidden="true" />
                  {m.label}
                </>
              ),
            }))}
          />
          <QuerySettings mode={mode} options={options} onChange={setOptions} />
          <Button
            type="submit"
            size="icon"
            aria-label="Run"
            className="rounded-[6px] bg-[linear-gradient(#1f4d0a,#46a818)] text-white shadow-[inset_0_-1.5px_2px_#a6ee78,inset_0_0_10px_#3f9a14] hover:bg-[linear-gradient(#245a0c,#52bb1f)]"
          >
            <ArrowUp />
          </Button>
        </div>
      </div>

      {error && (
        <p id={`${inputId}-error`} className="mt-2 px-1 text-[13px] text-[#b42318]">
          {error}
        </p>
      )}
    </form>
  );
}
