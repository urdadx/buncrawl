import { cn } from "@buncrawl/ui/lib/utils";
import { agentLogos } from "@/lib/agent-logos";
import { type CSSProperties, type ReactNode, type RefObject, useEffect, useId, useRef, useState } from "react";

// How it works: three cards, one per stage of a scrape (packages/scrape: fetch over HTTP, render
// only when the page needs it, refuse block pages, keep the main content, build the formats).
// Every value in the demos is real, recorded 2026-12-22 with buncrawl built from commit 250203a:
//   buncrawl tailwindcss.com/docs/installation  → 307 to /docs/installation/using-vite, 200,
//     330 KB of HTML, renderer "fetch", about 1.0s; 104,110 tokens of HTML, 647 of Markdown
//     (tiktoken o200k); 218 links with -f links.
// The card fills are Deepgram's: a solid colour that fades to white, one colour per card.

const PAGE = "tailwindcss.com/docs/installation";

// ---------- timing ----------

function useInView(ref: RefObject<HTMLElement | null>) {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(!!e?.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return inView;
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

// steps through a list of frames, holding each for its own time, and loops while running
function useFrames(durations: number[], running: boolean, rest: number) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => setFrame((f) => (f + 1) % durations.length), durations[frame]);
    return () => clearTimeout(t);
  }, [frame, running, durations]);
  return running ? frame : rest;
}

// ---------- pieces ----------

function Window({ title, icon, dark, plain, children, className }: { title: string; icon?: ReactNode; dark?: boolean; plain?: boolean; children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "relative flex w-full max-w-[380px] flex-col overflow-hidden rounded-[10px] shadow-[0_14px_32px_-12px_rgb(29_29_29/0.35)]",
        dark
          ? "border border-white/10 bg-[#141414]/70 text-white backdrop-blur-xl backdrop-saturate-150"
          : "bg-card",
        className,
      )}
    >
      <div className={cn("flex items-center gap-1.5 border-b px-3 py-2", dark ? "border-white/10 bg-white/[0.06]" : "border-border bg-muted")}>
        {/* red, gold and green, or plain grey on the browser window */}
        <span className={cn("size-2.5 rounded-full", plain ? "bg-secondary" : "bg-[#ff5f57]")} />
        <span className={cn("size-2.5 rounded-full", plain ? "bg-secondary" : "bg-[#febc2e]")} />
        <span className={cn("size-2.5 rounded-full", plain ? "bg-secondary" : "bg-[#28c840]")} />
        <span className={cn("ml-2 flex min-w-0 items-center gap-1.5 font-code text-[11px] leading-4", dark ? "text-white/60" : "text-muted-foreground")}>
          {icon}
          <span className="truncate">{title}</span>
        </span>
      </div>
      {children}
    </div>
  );
}

function Spinner() {
  return <span className="inline-block size-3 animate-spin rounded-full border-[1.5px] border-[#c9c6c2] border-t-foreground" />;
}

const reveal = "animate-in fade-in slide-in-from-bottom-1 duration-300 fill-mode-both";

// ---------- the cast ----------

// a magic wand for the Clean demo: its star tip sits on the point, and it flicks when it taps
function Wand({ x, y, tap }: { x: number; y: number; tap: boolean }) {
  return (
    <div
      className="pointer-events-none absolute z-20 transition-[left,top] duration-[550ms] ease-[cubic-bezier(0.45,0,0.2,1)]"
      style={{ left: `${x}%`, top: `${y}%` }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 40 40"
        className={cn(
          "-mt-[7px] -ml-[7px] w-9 origin-[7px_7px] drop-shadow-[0_3px_4px_rgb(29_29_29/0.3)] transition-transform duration-200 ease-out",
          tap ? "-rotate-[18deg]" : "rotate-0",
        )}
      >
        <defs>
          <linearGradient id="hiw-wand" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#4a3f35" />
            <stop offset="1" stopColor="#1d1a17" />
          </linearGradient>
        </defs>
        <path d="M10 10 L35 35" stroke="url(#hiw-wand)" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M29.5 29.5 L35 35" stroke="#f5d77a" strokeWidth="3.6" strokeLinecap="round" />
        <path d="M7 0.5 Q8.2 5.8 13.5 7 Q8.2 8.2 7 13.5 Q5.8 8.2 0.5 7 Q5.8 5.8 7 0.5Z" fill="#ffe58a" stroke="#e8b931" strokeWidth=".8" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

// a live cursor, like a collaborator in a shared doc: it glides to a point
// (left/top in % of the window it sits in) and presses when `press` is set
function Cursor({ x, y, press, color = "#46a818" }: { x: number; y: number; press: boolean; color?: string }) {
  return (
    <div
      className="pointer-events-none absolute z-20 transition-[left,top] duration-[550ms] ease-[cubic-bezier(.45,0,.2,1)] motion-reduce:transition-none"
      style={{ left: `${x}%`, top: `${y}%` }}
      aria-hidden="true"
    >
      {press && <span key={`${x}-${y}`} className="hiw-ripple absolute -top-3 -left-3 size-6 rounded-full" style={{ background: `${color}66` }} />}
      <svg viewBox="0 0 16 20" className={cn("relative w-4 drop-shadow-[0_1px_1px_rgb(0_0_0/0.3)] transition-transform duration-150", press && "scale-[0.82]")}>
        <path d="M1 1l13 11.5-6 .6 3.6 6-2.6 1.4-3.5-6.2L1 18Z" fill={color} stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

// ---------- 01 fetch ----------

type Tone = "ok" | "move" | "plain";
type Hop = { tag: string; tone: Tone; text: string };
type Run = { command: string; hops: Hop[]; result: { ok: boolean; text: string } };

const runs: Run[] = [
  {
    command: `buncrawl ${PAGE}`,
    hops: [
      { tag: "GET", tone: "plain", text: `https://${PAGE}` },
      { tag: "307", tone: "move", text: "/docs/installation/using-vite" },
      { tag: "200", tone: "ok", text: "text/html · 330 KB" },
      { tag: "JS", tone: "plain", text: "not needed, no browser" },
    ],
    result: { ok: true, text: "Fetched in 1.0s" },
  },
];

const toneClass: Record<Tone, string> = {
  ok: "bg-[#e3f5d3] text-green-ink",
  move: "bg-[#fdf0d5] text-[#8a5a00]",
  plain: "bg-black/[0.06] text-muted-foreground",
};

// the command, then each hop waiting and then answered, then the result held
type FetchFrame = { run: number; shown: number; waiting: boolean; done: boolean };
const fetchFrames: FetchFrame[] = runs.flatMap((_, run) => [
  { run, shown: 0, waiting: false, done: false },
  ...[1, 2, 3, 4].flatMap((shown) => [
    { run, shown, waiting: true, done: false },
    { run, shown, waiting: false, done: false },
  ]),
  { run, shown: 4, waiting: false, done: true },
]);
const fetchTimes = fetchFrames.map((f) => (f.done ? 2600 : f.shown === 0 ? 700 : f.waiting ? 420 : 260));

function FetchDemo({ running }: { running: boolean }) {
  const f = fetchFrames[useFrames(fetchTimes, running, fetchFrames.length - 1)]!;
  const run = runs[f.run]!;
  return (
    <div className="relative w-full max-w-[380px]">
    <Window title="Terminal" className="h-[252px]">
      <div key={f.run} className="flex flex-1 flex-col gap-2 p-3 font-code text-[12px] leading-[18px]">
        <p className="truncate text-foreground">
          <span className="text-label">$ </span>
          {run.command}
        </p>
        <ul className="flex flex-col gap-1.5">
          {run.hops.slice(0, f.shown).map((h, i) => {
            const pending = f.waiting && i === f.shown - 1;
            return (
              <li key={i} className={cn("flex items-center gap-2", reveal)}>
                <span className={cn("inline-flex h-[18px] w-9 shrink-0 items-center justify-center rounded-[4px] text-[10px] font-semibold", pending ? "bg-black/[0.06]" : toneClass[h.tone])}>
                  {pending ? <Spinner /> : h.tag}
                </span>
                <span className={cn("truncate transition-colors duration-200", pending ? "text-label" : "text-foreground")}>{h.text}</span>
              </li>
            );
          })}
        </ul>
        {f.done && (
          <p
            className={cn(
              "mt-auto flex items-center gap-1.5 border-t border-black/[0.08] pt-2 font-semibold text-green-ink",
              reveal,
            )}
          >
            {/* Solar check-circle-bold */}
            <svg viewBox="0 0 24 24" className="size-4 shrink-0" aria-hidden="true">
              <path
                fill="currentColor"
                fillRule="evenodd"
                clipRule="evenodd"
                d="M22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12ZM16.0303 8.96967C16.3232 9.26256 16.3232 9.73744 16.0303 10.0303L11.0303 15.0303C10.7374 15.3232 10.2626 15.3232 9.96967 15.0303L7.96967 13.0303C7.67678 12.7374 7.67678 12.2626 7.96967 11.9697C8.26256 11.6768 8.73744 11.6768 9.03033 11.9697L10.5 13.4393L12.7348 11.2045L14.9697 8.96967C15.2626 8.67678 15.7374 8.67678 16.0303 8.96967Z"
              />
            </svg>
            {run.result.text}
          </p>
        )}
      </div>
    </Window>
    </div>
  );
}

// ---------- 02 clean ----------

// 0 the page as served; then the agent's cursor moves to the nav, the sidebar and the footer in
// turn (odd steps) and taps each one away with fairy sprinkles (even steps); 7 the space folds away;
// 8 the content as Markdown
const cleanTimes = [900, 550, 700, 550, 700, 550, 1300, 700, 3000];
// where the cursor is on each step, in % of the window (the title bar included)
const cleanCursor: [number, number][] = [
  [74, 82],
  [42, 17],
  [42, 17],
  [14, 41],
  [14, 41],
  [52, 94],
  [52, 94],
  [74, 72],
  [74, 72],
];

// Fairy sprinkles: a wand sweeps across the part from left to right, scattering glittering
// four-point stars that pop up, twinkle and drift down while the part fades away behind them.
// The stars are drawn once into small glowing sprites and reused, on one canvas that runs for
// about 1.5s per part and then stops.
const PAD = { left: 24, top: 40, right: 24, bottom: 60 };
// soft, light pastels with a white core: magic, not confetti
const SPARKLE = ["#f5d77a", "#f9e3a3", "#e9c7f0", "#c9d6fb", "#f5d77a"];
let sprites: HTMLCanvasElement[] | null = null;

function sparkleSprites() {
  if (sprites) return sprites;
  const n = 48;
  sprites = SPARKLE.map((color) => {
    const c = document.createElement("canvas");
    c.width = c.height = n;
    const x = c.getContext("2d")!;
    const m = n / 2;
    const glow = x.createRadialGradient(m, m, 0, m, m, m);
    glow.addColorStop(0, `${color}aa`);
    glow.addColorStop(0.25, `${color}44`);
    glow.addColorStop(1, `${color}00`);
    x.fillStyle = glow;
    x.fillRect(0, 0, n, n);
    // a four-point star: long thin points with curved sides
    x.fillStyle = color;
    x.beginPath();
    x.moveTo(m, m - m * 0.92);
    x.quadraticCurveTo(m + 3, m - 3, m + m * 0.92, m);
    x.quadraticCurveTo(m + 3, m + 3, m, m + m * 0.92);
    x.quadraticCurveTo(m - 3, m + 3, m - m * 0.92, m);
    x.quadraticCurveTo(m - 3, m - 3, m, m - m * 0.92);
    x.fill();
    x.fillStyle = "#ffffff";
    x.beginPath();
    x.arc(m, m, 2.2, 0, Math.PI * 2);
    x.fill();
    return c;
  });
  return sprites;
}

function sprinkle(el: HTMLElement, cv: HTMLCanvasElement) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const box = el.getBoundingClientRect();
  const w = Math.ceil(box.width);
  const h = Math.ceil(box.height);
  if (!w || !h) return () => {};
  const stars = sparkleSprites();

  const count = Math.round(Math.min(90, Math.max(34, (w * h) / 100)));
  const ps = Array.from({ length: count }, () => {
    const x = Math.random() * w;
    return {
      x,
      y: Math.random() * h,
      start: (x / w) * 520 + Math.random() * 180,
      life: 750 + Math.random() * 650,
      vx: -12 + Math.random() * 34,
      vy: -(18 + Math.random() * 46),
      size: 4 + Math.random() * 6,
      spin: (Math.random() - 0.5) * 6,
      phase: Math.random() * Math.PI * 2,
      sprite: stars[Math.floor(Math.random() * stars.length)]!,
    };
  });

  const W = w + PAD.left + PAD.right;
  const H = h + PAD.top + PAD.bottom;
  cv.width = W * dpr;
  cv.height = H * dpr;
  cv.style.cssText = `position:absolute;left:${-PAD.left}px;top:${-PAD.top}px;width:${W}px;height:${H}px;pointer-events:none;z-index:10`;
  const ctx = cv.getContext("2d")!;
  ctx.scale(dpr, dpr);

  // the part fades and softens away behind the sweep
  el.style.transition = "opacity 650ms ease-in 150ms, filter 650ms ease-in 150ms, transform 650ms ease-in 150ms";
  el.style.opacity = "0";
  el.style.filter = "blur(2px)";
  el.style.transform = "scale(0.98)";

  const t0 = performance.now();
  const end = 520 + 180 + 1400;
  let raf = 0;
  const frame = (now: number) => {
    const t = now - t0;
    ctx.clearRect(0, 0, W, H);
    for (const p of ps) {
      const age = t - p.start;
      if (age < 0 || age > p.life) continue;
      const k = age / p.life;
      const s = age / 1000;
      // up first, then drifting down like dust from a wand
      const x = PAD.left + p.x + p.vx * s + Math.sin(p.phase + s * 5) * 4;
      const y = PAD.top + p.y + p.vy * s + 70 * s * s;
      const twinkle = 0.55 + 0.45 * Math.sin(p.phase + age / 55);
      const size = p.size * (k < 0.15 ? k / 0.15 : 1 - k * 0.5) * twinkle;
      ctx.globalAlpha = Math.min(1, (1 - k) * 1.4);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p.spin * s);
      ctx.drawImage(p.sprite, -size, -size, size * 2, size * 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    if (t < end) raf = requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, W, H);
  };
  raf = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(raf);
    ctx.clearRect(0, 0, W, H);
    el.style.transition = "";
    el.style.opacity = "";
    el.style.filter = "";
    el.style.transform = "";
  };
}

function Chrome({ gone, dust, className, children }: { gone: boolean; dust: boolean; className?: string; children: ReactNode }) {
  const content = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!dust || !content.current || !canvas.current) return;
    return sprinkle(content.current, canvas.current);
  }, [dust]);
  return (
    <div
      className={cn(
        "relative transition-all duration-500 ease-out",
        className,
        gone ? "overflow-hidden opacity-0" : "overflow-visible",
        dust && "border-transparent",
      )}
    >
      <div ref={content}>{children}</div>
      {!gone && <canvas ref={canvas} className="pointer-events-none absolute" aria-hidden="true" />}
    </div>
  );
}

function CleanDemo({ running }: { running: boolean }) {
  const step = useFrames(cleanTimes, running, 8);
  const gone = step >= 7;
  const md = step === 8;
  const [cx, cy] = cleanCursor[step]!;
  return (
    <div className="flex w-full max-w-[380px] flex-col items-center">
      <Window title={PAGE} plain className="h-[252px]">
        <div className="flex min-h-0 flex-1 flex-col text-[10px] leading-[14px]">
          <Chrome dust={step >= 2} gone={gone} className={cn("border-b border-border", gone ? "max-h-0 border-b-0" : "max-h-8")}>
            <div className="flex h-7 items-center gap-3 px-3 font-medium text-muted-foreground">
              <span className="font-semibold text-foreground">tailwindcss</span>
              <span>Docs</span>
              <span>Blog</span>
              <span>Showcase</span>
              <span className="ml-auto">Plus</span>
            </div>
          </Chrome>
          <div className="flex min-h-0 flex-1">
            <Chrome dust={step >= 4} gone={gone} className={cn("shrink-0 border-r border-border", gone ? "w-0 border-r-0" : "w-[92px]")}>
              <ul className="flex w-[92px] flex-col gap-1.5 p-3 text-muted-foreground">
                <li className="font-medium text-foreground">Installation</li>
                <li>Editor setup</li>
                <li>Compatibility</li>
                <li>Upgrade guide</li>
              </ul>
            </Chrome>
            <div className="relative min-w-0 flex-1 p-3">
              <div className={cn("flex flex-col gap-1.5 transition-opacity", md ? "opacity-0 duration-150" : "opacity-100 duration-300 delay-150")}>
                <p className="text-[13px] leading-4 font-semibold text-foreground">Installing with Vite</p>
                <p className="line-clamp-2 text-muted-foreground">
                  Tailwind CSS works by scanning all of your HTML files, JavaScript components, and any other templates for class names.
                </p>
                <p className="truncate rounded-[4px] bg-[#1d1d1d] px-2 py-1 font-code text-[9.5px] text-white">npm install tailwindcss @tailwindcss/vite</p>
              </div>
              <div
                className={cn(
                  "absolute inset-3 flex flex-col gap-1 font-code text-[10.5px] leading-[15px] text-foreground transition-opacity duration-300",
                  md ? "opacity-100 delay-200" : "opacity-0 duration-150",
                )}
              >
                <p className="truncate font-semibold">
                  <span className="text-green-ink"># </span>Installing with Vite - Installation
                </p>
                <p className="line-clamp-3 text-muted-foreground">
                  Tailwind CSS works by scanning all of your HTML files, JavaScript components, and any other templates for class names…
                </p>
                <p className="truncate">
                  <span className="text-label">```</span>
                  <br />
                  npm install tailwindcss @tailwindcss/vite
                </p>
              </div>
            </div>
          </div>
          <Chrome dust={step >= 6} gone={gone} className={cn("border-t border-border", gone ? "max-h-0 border-t-0" : "max-h-7")}>
            <p className="flex h-6 items-center px-3 text-muted-foreground">© Tailwind Labs Inc. · Privacy · GitHub</p>
          </Chrome>
        </div>
        <Wand x={cx} y={cy} tap={step === 2 || step === 4 || step === 6} />
      </Window>
    </div>
  );
}

// ---------- 03 give it to your agent ----------

// A chat with Claude Code after pasting the Connect buncrawl prompt, in a dark frosted window: the
// question types in, the cursor sends it, Claude Code runs buncrawl (its mascot bobs while it
// fetches) and answers from the page's Markdown: the three install steps on
// tailwindcss.com/docs/installation.
const QUESTION = "How do I add Tailwind to Vite?";
// 0 typing, 1 the cursor presses send, 2 buncrawl running, 3 buncrawl done, 4 the answer
const agentTimes = [1900, 450, 1100, 600, 3600];
const agentCursor: [number, number][] = [
  [66, 88],
  [92, 90],
  [92, 90],
  [66, 88],
  [66, 88],
];

function ClaudeMark({ className }: { className?: string }) {
  // the official mark (Claude Code's mascot), a trusted build-time SVG string from lib/agent-logos.ts
  return <span className={cn("inline-block shrink-0 [&_svg]:size-full", className)} dangerouslySetInnerHTML={{ __html: agentLogos.claudeCode }} />;
}

// Claude Code's orange for the highlights and the send button
const code = "rounded-[3px] bg-white/10 px-1 font-code text-[10.5px] text-[#e8916f]";
const answer: ReactNode[] = [
  "From the Tailwind docs, three steps:",
  <>
    1. <code className={code}>npm install tailwindcss @tailwindcss/vite</code>
  </>,
  <>
    2. Add <code className={code}>tailwindcss()</code> to the Vite plugins
  </>,
  <>
    3. <code className={code}>@import "tailwindcss";</code> in your CSS
  </>,
];

function AgentDemo({ running }: { running: boolean }) {
  const step = useFrames(agentTimes, running, 4);
  const sent = step >= 2;
  const [cx, cy] = agentCursor[step]!;
  return (
    <Window title="Claude Code" icon={<ClaudeMark className="size-3.5" />} dark className="h-[252px]">
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-3 text-[12px] leading-[17px] [&>*]:shrink-0">
        {sent && <p className={cn("self-end rounded-[8px] rounded-br-[3px] bg-white/10 px-2.5 py-1 text-white", reveal)}>{QUESTION}</p>}
        {sent && (
          <div className={cn("flex items-start gap-2", reveal)}>
            <ClaudeMark className={cn("mt-0.5 size-5", step === 2 ? "hiw-bob" : "hiw-hop")} />
            <div className="min-w-0 font-code text-[11px] leading-4">
              <p className="truncate text-white">
                <span className="font-semibold">buncrawl</span> <span className="text-white/70">{PAGE}</span>
              </p>
              {step === 2 ? (
                <p className="flex items-center gap-1.5 text-white/50">
                  <span className="inline-block size-3 animate-spin rounded-full border-[1.5px] border-white/25 border-t-white" /> fetching
                </p>
              ) : (
                <p className={cn("font-semibold text-[#e8916f]", reveal)}>✓ 647 tokens of Markdown</p>
              )}
            </div>
          </div>
        )}
        {step === 4 && (
          <div className="flex flex-col gap-0.5 text-white/90">
            {answer.map((l, i) => (
              <p key={i} className={cn("truncate", reveal)} style={{ animationDelay: `${i * 220}ms` }}>
                {l}
              </p>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-center gap-2 border-t border-white/10 px-3 py-2">
        <p className="min-w-0 flex-1 truncate font-code text-[11.5px] leading-6 text-white">
          {step === 0 ? (
            <>
              <span key="typing" className="hiw-type inline-block overflow-hidden align-bottom whitespace-nowrap" style={{ "--n": QUESTION.length } as CSSProperties}>
                {QUESTION}
              </span>
              <span className="ml-px inline-block h-3.5 w-px animate-[caret_1s_steps(1)_infinite] bg-white align-middle" />
            </>
          ) : step === 1 ? (
            QUESTION
          ) : (
            <span className="text-white/40">Ask Claude Code</span>
          )}
        </p>
        <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-[6px] text-white transition-colors duration-150", step === 1 ? "bg-[#b5573a]" : "bg-[#d97757]")}>
          <svg viewBox="0 0 12 12" className="size-3" aria-hidden="true">
            <path d="M6 10V2M2.5 5.5 6 2l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </div>
      <Cursor x={cx} y={cy} press={step === 1} color="#d97757" />
    </Window>
  );
}

// ---------- the cards ----------

function Grain() {
  const id = useId().replace(/:/g, "");
  // film grain like Deepgram's cards: one pixel-fine, colourless noise with both light and dark
  // specks, contrast pushed so it reads, laid over the colour. Overlay leaves near-white alone, so
  // the grain fades out on its own where the card fades to white behind the text. Drawn once.
  return (
    <svg className="pointer-events-none absolute inset-0 size-full opacity-[0.7] mix-blend-overlay" aria-hidden="true">
      <filter id={`g${id}`} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="1.15" numOctaves="1" seed="7" stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
        <feComponentTransfer>
          <feFuncR type="linear" slope="3" intercept="-1" />
          <feFuncG type="linear" slope="3" intercept="-1" />
          <feFuncB type="linear" slope="3" intercept="-1" />
          <feFuncA type="linear" slope="0" intercept="1" />
        </feComponentTransfer>
      </filter>
      <rect width="100%" height="100%" filter={`url(#g${id})`} />
    </svg>
  );
}

// ---------- the objects ----------

// Deepgram's cards each hold a tactile object (a clay brick, a stone, a metal disc) cropped by the
// card's edge. These are drawn in code, each a different kind of thing: lit from the top left,
// with a fine grain over the surface and a soft shadow under it.

// the shared surface: a drop shadow plus grain kept inside the shape
function Surface({ id }: { id: string }) {
  return (
    <filter id={id} x="-25%" y="-25%" width="150%" height="170%">
      <feDropShadow dx="0" dy="10" stdDeviation="9" floodColor="#1d1d1d" floodOpacity=".22" result="s" />
      <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="4" result="n" />
      <feColorMatrix in="n" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .22 0" result="d" />
      <feComposite in="d" in2="SourceGraphic" operator="in" result="g" />
      <feMerge>
        <feMergeNode in="s" />
        <feMergeNode in="g" />
      </feMerge>
    </filter>
  );
}

function Art({ view, className, children }: { view: string; className?: string; children: (id: string) => ReactNode }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox={view} className={cn("pointer-events-none absolute overflow-visible", className)} aria-hidden="true">
      {children(id)}
    </svg>
  );
}

// cylindrical shading across a tube: a dark edge, a bright specular line, the body, a dark edge
function tube(id: string, [edge, shine, body, shade]: [string, string, string, string]) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor={shade} />
      <stop offset=".18" stopColor={shine} />
      <stop offset=".32" stopColor={body} />
      <stop offset=".75" stopColor={edge} />
      <stop offset="1" stopColor={shade} />
    </linearGradient>
  );
}
const BRASS: [string, string, string, string] = ["#9a6a1c", "#fff3c4", "#d8a945", "#5e3f0c"];

// a magnifying glass: a polished brass rim with a bevel, clear glass that darkens and tints at its
// edge and catches two reflections, a brass ferrule and a dark lacquered wooden handle
function Magnifier({ className }: { className?: string }) {
  return (
    <Art view="0 0 200 200" className={className}>
      {(id) => (
        <>
          <defs>
            <Surface id={`s${id}`} />
            <linearGradient id={`rim${id}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fff3c4" />
              <stop offset=".3" stopColor="#d8a945" />
              <stop offset=".55" stopColor="#f6dc95" />
              <stop offset=".8" stopColor="#9a6a1c" />
              <stop offset="1" stopColor="#5e3f0c" />
            </linearGradient>
            <linearGradient id={`bev${id}`} x1="1" y1="1" x2="0" y2="0">
              <stop offset="0" stopColor="#fff3c4" />
              <stop offset=".5" stopColor="#b98a2e" />
              <stop offset="1" stopColor="#6e4a10" />
            </linearGradient>
            <radialGradient id={`lens${id}`} cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor="#ffffff" stopOpacity=".12" />
              <stop offset=".78" stopColor="#fff4e8" stopOpacity=".22" />
              <stop offset=".93" stopColor="#c9a27a" stopOpacity=".35" />
              <stop offset="1" stopColor="#6b4a2a" stopOpacity=".45" />
            </radialGradient>
            {tube(`fer${id}`, BRASS)}
            {tube(`wood${id}`, ["#2a160c", "#8a5434", "#4a2716", "#160a05"])}
          </defs>
          {/* the handle runs from the rim down to the left */}
          <g transform="rotate(135 66 134)" filter={`url(#s${id})`}>
            <rect x="52" y="125" width="22" height="18" rx="2" fill={`url(#fer${id})`} />
            <rect x="72" y="124" width="82" height="20" rx="10" fill={`url(#wood${id})`} />
            <rect x="148" y="125.5" width="8" height="17" rx="4" fill={`url(#fer${id})`} />
          </g>
          <circle cx="120" cy="80" r="52" fill={`url(#lens${id})`} />
          <path
            fillRule="evenodd"
            d="M120 18a62 62 0 1 1 0 124A62 62 0 0 1 120 18Zm0 10a52 52 0 1 0 0 104A52 52 0 0 0 120 28Z"
            fill={`url(#rim${id})`}
            filter={`url(#s${id})`}
          />
          <circle cx="120" cy="80" r="52" fill="none" stroke={`url(#bev${id})`} strokeWidth="2" />
          {/* reflections on the glass: a sharp arc up top, a soft one on the far side */}
          <path d="M87 62a38 38 0 0 1 24-22" fill="none" stroke="#fff" strokeOpacity=".9" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M95 74a26 26 0 0 1 8-12" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="2" strokeLinecap="round" />
          <path d="M150 104a40 40 0 0 1-20 14" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="5" strokeLinecap="round" />
        </>
      )}
    </Art>
  );
}

// a fern frond: leaflets in pairs along a curving stem, longest at the base, tapering to the tip
function Fern({ className }: { className?: string }) {
  // the stem is a quadratic curve from the base (bottom) to the tip (top)
  const p0 = [86, 236];
  const p1 = [118, 120];
  const p2 = [46, 8];
  const at = (t: number) => [
    (1 - t) ** 2 * p0[0]! + 2 * (1 - t) * t * p1[0]! + t * t * p2[0]!,
    (1 - t) ** 2 * p0[1]! + 2 * (1 - t) * t * p1[1]! + t * t * p2[1]!,
  ];
  const dir = (t: number) => {
    const dx = 2 * (1 - t) * (p1[0]! - p0[0]!) + 2 * t * (p2[0]! - p1[0]!);
    const dy = 2 * (1 - t) * (p1[1]! - p0[1]!) + 2 * t * (p2[1]! - p1[1]!);
    return (Math.atan2(dy, dx) * 180) / Math.PI;
  };
  const leaves: { x: number; y: number; a: number; l: number }[] = [];
  for (let t = 0.12; t < 0.97; t += 0.055) {
    const [x, y] = at(t);
    const l = 8 + 50 * Math.sin(Math.PI * (0.18 + 0.82 * (1 - t))) * (1 - t * 0.55);
    for (const side of [-1, 1]) leaves.push({ x: x!, y: y!, a: dir(t) + side * 58, l });
  }
  const leaf = (l: number) => {
    const w = Math.max(2.4, l * 0.16);
    return `M0 0C${l * 0.25} ${-w} ${l * 0.7} ${-w * 0.9} ${l} 0C${l * 0.7} ${w * 0.9} ${l * 0.25} ${w} 0 0Z`;
  };
  return (
    <Art view="0 0 170 240" className={className}>
      {(id) => (
        <>
          <defs>
            <Surface id={`s${id}`} />
            <linearGradient id={`f${id}`} x1="0" y1="0" x2="0" y2="240" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#4e9e22" />
              <stop offset=".45" stopColor="#24700e" />
              <stop offset="1" stopColor="#123f04" />
            </linearGradient>
          </defs>
          <g filter={`url(#s${id})`}>
            {leaves.map((v, i) => (
              <path key={i} d={leaf(v.l)} transform={`translate(${v.x.toFixed(1)} ${v.y.toFixed(1)}) rotate(${v.a.toFixed(1)})`} fill={`url(#f${id})`} />
            ))}
            <path d={`M${p0[0]} ${p0[1]}Q${p1[0]} ${p1[1]} ${p2[0]} ${p2[1]}`} fill="none" stroke="#24600c" strokeWidth="3" strokeLinecap="round" />
          </g>
        </>
      )}
    </Art>
  );
}

// a cluster of matte balls shaded like real spheres: one soft light from the top left, the
// shadow side darkening towards the edge, and a faint rim of light bounced back from the card
type BallTone = { lit: string; base: string; shade: string; bounce: string };
function Balls({ className }: { className?: string }) {
  const balls: { cx: number; cy: number; r: number; t: BallTone }[] = [
    { cx: 118, cy: 70, r: 58, t: { lit: "#ece2ff", base: "#b89bf7", shade: "#5f3fc2", bounce: "#9d7ff0" } },
    { cx: 42, cy: 128, r: 30, t: { lit: "#ffe6fa", base: "#eea3e6", shade: "#9a3f9f", bounce: "#d67fd6" } },
    { cx: 50, cy: 52, r: 18, t: { lit: "#f6f0ff", base: "#cdb8fb", shade: "#7656d4", bounce: "#ad93f2" } },
  ];
  return (
    <Art view="0 0 190 170" className={className}>
      {(id) => (
        <>
          <defs>
            <Surface id={`s${id}`} />
            {balls.map((b, i) => (
              <g key={i}>
                <radialGradient id={`o${id}${i}`} cx="36%" cy="30%" r="78%" fx="32%" fy="26%">
                  <stop offset="0" stopColor={b.t.lit} />
                  <stop offset=".38" stopColor={b.t.base} />
                  <stop offset=".86" stopColor={b.t.shade} />
                  <stop offset="1" stopColor={b.t.shade} />
                </radialGradient>
                <radialGradient id={`u${id}${i}`} cx="60%" cy="100%" r="60%">
                  <stop offset="0" stopColor={b.t.bounce} stopOpacity=".7" />
                  <stop offset="1" stopColor={b.t.bounce} stopOpacity="0" />
                </radialGradient>
              </g>
            ))}
          </defs>
          {balls.map((b, i) => (
            <g key={i} filter={`url(#s${id})`}>
              <circle cx={b.cx} cy={b.cy} r={b.r} fill={`url(#o${id}${i})`} />
              <circle cx={b.cx} cy={b.cy} r={b.r} fill={`url(#u${id}${i})`} />
            </g>
          ))}
        </>
      )}
    </Art>
  );
}

// a gold disc, thick as a coin stack, tipped towards the viewer
function Disc({ className }: { className?: string }) {
  return (
    <Art view="0 0 120 90" className={className}>
      {(id) => (
        <>
          <defs>
            <Surface id={`s${id}`} />
            <linearGradient id={`e${id}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#b98318" />
              <stop offset=".35" stopColor="#f6d27a" />
              <stop offset="1" stopColor="#a8720f" />
            </linearGradient>
            <radialGradient id={`t${id}`} cx="35%" cy="30%" r="80%">
              <stop offset="0" stopColor="#fff2cc" />
              <stop offset="1" stopColor="#e9b745" />
            </radialGradient>
          </defs>
          <g filter={`url(#s${id})`}>
            <path d="M8 30v26c0 14 23 26 52 26s52-12 52-26V30Z" fill={`url(#e${id})`} />
            <ellipse cx="60" cy="30" rx="52" ry="24" fill={`url(#t${id})`} />
          </g>
        </>
      )}
    </Art>
  );
}

type Card = {
  n: string;
  title: string;
  body: string;
  Demo: (p: { running: boolean }) => ReactNode;
  fill: string;
  blobs: [string, string];
  ink: string;
  art: ReactNode;
};

const steps: Card[] = [
  {
    n: "01",
    title: "Fetch",
    body: "Plain HTTP first, following redirects. A browser opens only when the page needs JavaScript, so most pages come back in about a second.",
    Demo: FetchDemo,
    fill: "bg-[linear-gradient(180deg,#6fb8ff_0%,#6fb8ff_34%,#c0dfff_52%,#eef6ff_64%,#fafcff_72%,#fcfdff_100%)]",
    blobs: ["#b8f0ff", "#3a6cff"],
    ink: "text-[#1d5bb5]",
    art: (
      <>
        <Magnifier className="-top-3 -left-8 w-[170px]" />
      </>
    ),
  },
  {
    n: "02",
    title: "Clean",
    body: "Navigation, sidebars and footers are stripped. Only the page’s main content is converted, so your agent pays for words, not markup.",
    Demo: CleanDemo,
    fill: "bg-[linear-gradient(180deg,#7cd941_0%,#7cd941_34%,#c8eea8_52%,#f1faea_64%,#fbfdf8_72%,#fcfefb_100%)]",
    blobs: ["#e3fa9a", "#2f9e2c"],
    ink: "text-green-ink",
    art: (
      <>
        <Fern className="-top-[58px] -left-11 w-[210px] rotate-[112deg]" />
      </>
    ),
  },
  {
    n: "03",
    title: "Give it to your agent",
    body: "Paste one prompt into Claude Code, Codex or Cursor: the one behind Connect buncrawl. Your agent runs buncrawl itself and answers from clean Markdown.",
    Demo: AgentDemo,
    fill: "bg-[linear-gradient(180deg,#a487ff_0%,#a487ff_34%,#d6c8ff_52%,#f3efff_64%,#fcfbff_72%,#fdfcff_100%)]",
    blobs: ["#f5a8ff", "#6a45ff"],
    ink: "text-[#5233c2]",
    art: (
      <>
        <Balls className="-top-10 -right-10 w-[190px]" />
        <Disc className="bottom-2 -left-8 w-[120px] rotate-[-10deg]" />
      </>
    ),
  },
];

// frosted glass over the card's colour: two soft blobs of colour behind a pale, blurred pane,
// with a sheen across the top left and a bright edge, so the fill reads like tinted glass
function Glass({ blobs }: { blobs: [string, string] }) {
  return (
    <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
      <span className="absolute -top-16 -right-10 size-64 rounded-full opacity-80" style={{ background: blobs[0] }} />
      <span className="absolute top-24 -left-16 size-56 rounded-full opacity-60" style={{ background: blobs[1] }} />
      <span className="absolute inset-0 rounded-[12px] bg-white/25 shadow-[inset_0_1px_0_rgb(255_255_255/0.75),inset_0_0_0_1px_rgb(255_255_255/0.4)] backdrop-blur-[40px] backdrop-saturate-150" />
      <span className="absolute inset-0 rounded-[12px] bg-[linear-gradient(135deg,rgb(255_255_255/0.45)_0%,rgb(255_255_255/0)_38%)]" />
    </div>
  );
}

export function HowItWorks() {
  const root = useRef<HTMLDivElement>(null);
  const inView = useInView(root);
  const reduced = useReducedMotion();
  const running = inView && !reduced;
  return (
    <div ref={root} className={cn("hiw grid grid-cols-1 gap-3 p-3 md:gap-4 md:p-4 lg:grid-cols-3", !running && "hiw-paused")}>
      {steps.map(({ n, title, body, Demo, fill, blobs, ink, art }) => (
        <article key={n} className={cn("relative isolate flex flex-col overflow-hidden rounded-[12px]", fill)}>
          <Glass blobs={blobs} />
          <Grain />
          <div className="relative flex h-[360px] items-center justify-center px-6 pt-20 pb-6" aria-hidden="true">
            {art}
            <div className="relative z-10 flex w-full justify-center">
              <Demo running={running} />
            </div>
          </div>
          <div className="flex flex-col gap-2 px-6 pt-5 pb-6">
            <p className={cn("font-mono text-sm leading-4 font-medium tracking-normal", ink)}>{n}</p>
            <h3 className="font-display text-[32px] leading-[1] text-foreground">{title}</h3>
            <p className="max-w-[360px] text-base leading-6 text-muted-foreground">{body}</p>
          </div>
        </article>
      ))}
    </div>
  );
}
