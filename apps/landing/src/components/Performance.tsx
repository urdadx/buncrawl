import { ChartSquareBold, StopwatchBold } from "@buncrawl/ui/components/icons";
import { cn } from "@buncrawl/ui/lib/utils";
import { type ReactNode, useEffect, useRef, useState } from "react";
import curlLogo from "@/assets/brands/curl.svg?raw";
import chromeLogo from "@/assets/brands/googlechrome.svg?raw";

// Measured 2026-12-22 with buncrawl v0.1.1 (default settings), curl -sL and google-chrome --headless=new --dump-dom,
// on the ten docs pages below, three runs each; times are medians. Tokens are the first run's output, counted with
// OpenAI's o200k_base tokenizer. Every run of every tool returned the page. Re-measure before changing.
const tokens = [
  { name: "Buncrawl", value: 48_712, ours: true },
  { name: "cURL", value: 528_145, logo: curlLogo },
  { name: "Headless Chrome", value: 557_032, logo: chromeLogo },
];
// Scrape is `buncrawl <url>`, crawl is `buncrawl crawl <url> --limit 1` (one page, through the crawl queue),
// three runs each, medians. MDN and Node.js are their final URLs: crawl mode will not follow a redirect off the path.
const pages = [
  { host: "en.wikipedia.org", path: "/wiki/Web_crawler", scrape: 2942, crawl: 2632 },
  { host: "developer.mozilla.org", path: "/en-US/docs/Web/HTTP/Guides/Overview", scrape: 729, crawl: 3240 },
  { host: "docs.python.org", path: "/3/tutorial/introduction.html", scrape: 1262, crawl: 2117 },
  { host: "react.dev", path: "/learn", scrape: 2644, crawl: 2108 },
  { host: "bun.sh", path: "/docs", scrape: 736, crawl: 1613 },
  { host: "docs.astro.build", path: "/en/getting-started", scrape: 771, crawl: 1106 },
  { host: "go.dev", path: "/doc/tutorial/getting-started", scrape: 1137, crawl: 2217 },
  { host: "doc.rust-lang.org", path: "/book/ch01-00-getting-started.html", scrape: 3855, crawl: 3815 },
  { host: "nodejs.org", path: "/learn/getting-started/introduction-to-nodejs", scrape: 545, crawl: 1100 },
  { host: "tailwindcss.com", path: "/docs/installation", scrape: 865, crawl: 2608 },
];

const fmt = (n: number) => n.toLocaleString("en-US");
const short = (n: number) => `${(n / 1000).toFixed(1)}K`;

function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setSeen(true), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, seen] as const;
}

function Mark() {
  return (
    <span className="grid size-5 place-items-center bg-primary" aria-hidden="true">
      <span className="size-2 bg-foreground" />
    </span>
  );
}

function Card({ icon, label, lead, children, visual }: { icon: ReactNode; label: string; lead: string; children: ReactNode; visual: ReactNode }) {
  return (
    <div className="flex h-full w-full flex-col">
      <div className="px-6 pt-10 pb-12 md:px-10 md:pt-14 md:pb-16">
        <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <span className="text-base text-primary">{icon}</span>
          {label}
        </p>
        <p className="mt-4 max-w-[400px] text-[20px] leading-7 tracking-[-0.01em] text-dither text-muted-foreground">
          <span className="font-medium text-foreground">{lead}</span> {children}
        </p>
      </div>
      <div className="flex flex-1 flex-col border-t border-border">{visual}</div>
    </div>
  );
}

function TokenBars() {
  const [ref, seen] = useInView<HTMLDivElement>();
  const max = Math.max(...tokens.map((t) => t.value));
  return (
    <div ref={ref} className="divide-y divide-border">
      {tokens.map((t, i) => (
        <div key={t.name} className="flex items-center gap-4 px-6 py-7 md:px-10 md:py-9">
          <span className="grid size-10 shrink-0 place-items-center rounded-full border border-border bg-card [&_svg]:size-5">
            {t.ours ? <Mark /> : <span dangerouslySetInnerHTML={{ __html: t.logo ?? "" }} />}
          </span>
          <span className="w-[132px] shrink-0 text-base whitespace-nowrap text-foreground">{t.name}</span>
          <div className="relative h-10 flex-1 rounded-full border border-border bg-card p-[2px]">
            <div
              className={cn(
                "flex h-full items-center justify-end rounded-full pr-1 transition-[width] duration-1000 ease-out motion-reduce:transition-none",
                t.ours
                  ? "bg-primary shadow-[inset_0_-6px_12px_rgb(45_106_16/0.25),0_4px_12px_rgb(124_217_65/0.35)]"
                  : "bg-[#e6e4e1]",
              )}
              style={{
                width: seen ? `max(${(t.value / max) * 100}%, 76px)` : "76px",
                transitionDelay: `${i * 120}ms`,
              }}
            >
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 font-code text-[13px] leading-5 font-medium",
                  t.ours ? "bg-white/35 text-foreground" : "bg-card text-muted-foreground",
                )}
              >
                {short(t.value)}
              </span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ASCII fire under the bun mark, the speed card's moving part: a heat grid that rises from a hot base row,
// cooling and drifting at random, drawn as mono characters from pale tips to deep green at the base
const FIRE_CHARS = " .:-=+*#%@";
const FIRE_COLOURS = ["#e3f5d6", "#c6eba9", "#a6df7c", "#7cd941", "#5cbf2a", "#46a818", "#3a8c14", "#2d6a10"];
const CELL_W = 7;
const CELL_H = 12;

function Fire() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let cols = 0;
    let rows = 0;
    let heat = new Float32Array(0);
    let frame = 0;
    let last = 0;
    let visible = false;

    const size = () => {
      const dpr = window.devicePixelRatio || 1;
      const { width, height } = canvas.getBoundingClientRect();
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(width / CELL_W);
      rows = Math.ceil(height / CELL_H);
      heat = new Float32Array(cols * rows);
    };
    let t = 0;
    const step = () => {
      // the base burns unevenly: a few slow waves of fuel along it, plus flicker, so tongues rise in places
      t += 1;
      for (let x = 0; x < cols; x++) {
        const fuel = 0.55 + 0.25 * Math.sin(x * 0.21 + t * 0.07) + 0.2 * Math.sin(x * 0.53 - t * 0.11);
        heat[(rows - 1) * cols + x] = Math.min(1, Math.max(0, fuel + Math.random() * 0.35));
      }
      // each cell takes the heat from just below, blown a cell either way, and cools by a random amount;
      // squaring the random makes most steps cool a little and a few cool a lot, which splits the flames
      for (let y = 0; y < rows - 1; y++) {
        for (let x = 0; x < cols; x++) {
          const from = Math.min(cols - 1, Math.max(0, x + Math.round(Math.random() * 2 - 1)));
          const below = heat[(y + 1) * cols + from] ?? 0;
          const r = Math.random();
          heat[y * cols + x] = Math.max(0, below - r * r * (3.2 / rows));
        }
      }
    };
    const draw = () => {
      ctx.clearRect(0, 0, cols * CELL_W, rows * CELL_H);
      ctx.font = `11px "Geist Mono Variable", ui-monospace, monospace`;
      ctx.textBaseline = "top";
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const h = heat[y * cols + x] ?? 0;
          if (h < 0.08) continue;
          const ch = FIRE_CHARS[Math.min(FIRE_CHARS.length - 1, Math.floor(h * FIRE_CHARS.length))] ?? " ";
          ctx.fillStyle = FIRE_COLOURS[Math.min(FIRE_COLOURS.length - 1, Math.floor(h * FIRE_COLOURS.length))] ?? "#46a818";
          ctx.fillText(ch, x * CELL_W, y * CELL_H);
        }
      }
    };
    const tick = (t: number) => {
      frame = requestAnimationFrame(tick);
      if (!visible || t - last < 60) return; // about 16 frames a second, only while on screen
      last = t;
      step();
      draw();
    };

    size();
    for (let i = 0; i < rows * 2; i++) step();
    draw();
    const ro = new ResizeObserver(() => {
      size();
      for (let i = 0; i < rows * 2; i++) step();
      draw();
    });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = !!e?.isIntersecting;
    });
    io.observe(canvas);
    if (!still) frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
    };
  }, []);
  return <canvas ref={ref} className="size-full" aria-hidden="true" />;
}

function SpeedTable() {
  // twice over, so the scroll loops; the second copy is hidden from screen readers
  const rows = [...pages.map((p) => ({ ...p, copy: false })), ...pages.map((p) => ({ ...p, copy: true }))];
  return (
    <div className="flex flex-1 flex-col">
      <div className="grid grid-cols-[1fr_76px_76px] md:grid-cols-[1fr_88px_88px] gap-3 border-b border-border px-6 py-3 text-[13px] text-muted-foreground md:px-10">
        <span>URL</span>
        <span>Scrape</span>
        <span>Crawl</span>
      </div>
      <div className="relative min-h-[300px] flex-1 overflow-hidden">
        {/* rows scroll up and fade out into the fire */}
        <div className="absolute inset-0 [mask-image:linear-gradient(to_bottom,#000_30%,transparent_62%)]">
          <ul className="perf-scroll" aria-label="Median time per page, scrape and crawl">
            {rows.map((p) => (
              <li
                key={`${p.host}${p.path}${p.copy ? "-copy" : ""}`}
                aria-hidden={p.copy || undefined}
                className="grid h-10 grid-cols-[1fr_76px_76px] md:grid-cols-[1fr_88px_88px] items-center gap-3 border-b border-border px-6 text-[13px] md:px-10"
              >
                <span className="truncate">
                  <span className="text-muted-foreground/60">{p.host}</span>
                  <span className="text-foreground">{p.path}</span>
                </span>
                {[p.scrape, p.crawl].map((ms, j) => (
                  <span key={j} className="font-code text-foreground">
                    {fmt(ms)}
                    <span className="text-muted-foreground"> ms</span>
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[150px]" aria-hidden="true">
          <Fire />
        </div>
        <span
          className="absolute bottom-[44px] left-1/2 grid size-16 -translate-x-1/2 place-items-center rounded-full border border-border bg-card shadow-[0_8px_24px_rgb(0_0_0/0.08)] [&>span]:size-7 [&>span>span]:size-3"
          aria-hidden="true"
        >
          <Mark />
        </span>
      </div>
    </div>
  );
}

export function Performance() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2">
      <Card icon={<ChartSquareBold />} label="Light on tokens" lead="91% fewer tokens." visual={<TokenBars />}>
        The ten pages came to 48,712 tokens as Markdown, against 528,145 as the raw HTML cURL fetched.
      </Card>
      <div className="flex border-t border-border md:border-t-0 md:border-l">
        <Card icon={<StopwatchBold />} label="Quick to wait on" lead="1.1s a page." visual={<SpeedTable />}>
          About three times quicker than loading the same pages in headless Chrome, which took 3.6s.
        </Card>
      </div>
    </div>
  );
}
