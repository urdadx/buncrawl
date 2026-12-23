import { Book, Buildings, Cart, Notebook } from "@buncrawl/ui/components/icons";
import { cn } from "@buncrawl/ui/lib/utils";
import { type ComponentType, type PointerEvent, useEffect, useRef, useState } from "react";
import shotsJson from "@/assets/web-shots/index.json";

// After exa.ai's "All the data": a list of page kinds that cycles over a turning globe of real pages of that kind.

type Kind = "docs" | "article" | "store" | "brand";

// the thumbnails go through Vite, so they are fingerprinted in the build and the dev server always sees them
const urls = import.meta.glob<string>("../assets/web-shots/*/*.webp", { eager: true, query: "?url", import: "default" });
const shots = Object.fromEntries(
  Object.entries(shotsJson).map(([kind, list]) => [kind, list.map((s) => ({ src: urls[`../assets/web-shots/${s.file}`]!, host: s.host }))]),
) as Record<Kind, { src: string; host: string }[]>;

const STEP_MS = 5200;

const kinds: { id: Kind; label: string; icon: ComponentType<{ className?: string }> }[] = [
  { id: "article", label: "News and blogs", icon: Notebook },
  { id: "store", label: "Online stores", icon: Cart },
  { id: "docs", label: "Docs and references", icon: Book },
  { id: "brand", label: "Job boards", icon: Buildings },
];

// ---------------------------------------------------------------------------------------------------------------
// The globe, after exa's: real pages, all captured with `buncrawl --screenshot` (scripts/web-shots.mjs), laid on the
// surface of a sphere that turns slowly and can be dragged round. Pages on the far side face away and are hidden. When the kind changes, each
// page fades over to one of the new kind, one after another.

const TILES = 110;
const SWAP_STAGGER_MS = 12;

// a Fibonacci lattice spreads the pages evenly over the sphere: latitude and longitude in degrees
const spots = Array.from({ length: TILES }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / TILES;
  return { lat: (Math.asin(y) * 180) / Math.PI, lon: (i * 137.508) % 360 };
});

type Shown = { now: Kind; was: Kind; turn: number };

function shot(kind: Kind, i: number) {
  const list = shots[kind];
  return list[(i * 7) % list.length]!;
}

function Page({ kind, i }: { kind: Kind; i: number }) {
  const s = shot(kind, i);
  return <img src={s.src} alt="" title={s.host} width={320} height={180} loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover object-top" />;
}

const SPIN_DEG_PER_MS = 360 / 110_000;
const DRAG_DEG_PER_PX = 0.3;
const MAX_PITCH = 50;
const MAX_FLING = 1.2; // degrees per ms
const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));

// The globe turns on its own and can be dragged round: sideways spins it, up and down tips it (clamped so it never
// flips). Let go and it coasts on, levels out and settles back into the slow spin.
// The loop only runs while something moves: the spin while the globe is on screen, a drag, or a throw coasting out.
// Off screen and at rest it stops, as the CSS animation used to pause. Dragging never re-renders the 110 pages: the
// state lives in a ref and the cursor is a data attribute.
function useDragSpin(running: boolean) {
  const spinRef = useRef<HTMLDivElement>(null);
  const state = useRef({ yaw: 0, pitch: 0, vYaw: 0, vPitch: 0, drag: null as null | { id: number; x: number; y: number; t: number } });
  const wakeRef = useRef(() => {});

  useEffect(() => {
    const el = spinRef.current;
    if (!el) return;
    const spins = running && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let last = 0;
    const frame = (now: number) => {
      const dt = last ? Math.min(now - last, 64) : 16;
      last = now;
      const s = state.current;
      if (!s.drag) {
        s.yaw += s.vYaw * dt - (spins ? SPIN_DEG_PER_MS * dt : 0);
        s.pitch = clamp(s.pitch + s.vPitch * dt, MAX_PITCH);
        // once the throw has died down, the tip eases back to level
        if (Math.abs(s.vPitch) < 0.01) s.pitch *= Math.exp(-dt / 1200);
        const decay = Math.exp(-dt / 400);
        s.vYaw *= decay;
        s.vPitch *= decay;
        if (Math.abs(s.vYaw) < 1e-4) s.vYaw = 0;
        if (Math.abs(s.vPitch) < 1e-4) s.vPitch = 0;
        if (Math.abs(s.pitch) < 0.05) s.pitch = 0;
      }
      el.style.transform = `rotateX(${s.pitch.toFixed(2)}deg) rotateY(${(s.yaw % 360).toFixed(2)}deg)`;
      if (!spins && !s.drag && !s.vYaw && !s.vPitch && !s.pitch) {
        raf = 0;
        last = 0;
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    const wake = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    wakeRef.current = wake;
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      wakeRef.current = () => {};
    };
  }, [running]);

  const handlers = {
    onPointerDown(e: PointerEvent<HTMLDivElement>) {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.dataset.dragging = "";
      const s = state.current;
      s.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
      s.vYaw = s.vPitch = 0;
      wakeRef.current();
    },
    onPointerMove(e: PointerEvent<HTMLDivElement>) {
      const s = state.current;
      if (s.drag?.id !== e.pointerId) return;
      const dx = (e.clientX - s.drag.x) * DRAG_DEG_PER_PX;
      const dy = (e.clientY - s.drag.y) * DRAG_DEG_PER_PX;
      const dt = Math.max(e.timeStamp - s.drag.t, 1);
      s.yaw += dx;
      s.pitch = clamp(s.pitch - dy, MAX_PITCH);
      s.vYaw = clamp(dx / dt, MAX_FLING);
      s.vPitch = clamp(-dy / dt, MAX_FLING);
      s.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
    },
    onPointerUp(e: PointerEvent<HTMLDivElement>) {
      const s = state.current;
      if (s.drag?.id !== e.pointerId) return;
      // a pause before letting go means no throw
      if (e.timeStamp - s.drag.t > 80) s.vYaw = s.vPitch = 0;
      s.drag = null;
      delete e.currentTarget.dataset.dragging;
    },
  };
  return { spinRef, handlers: { ...handlers, onPointerCancel: handlers.onPointerUp } };
}

function Globe({ shown, running }: { shown: Shown; running: boolean }) {
  const { spinRef, handlers } = useDragSpin(running);
  return (
    <div
      className="cov-stage absolute inset-0 cursor-grab touch-pan-y overflow-hidden select-none data-dragging:cursor-grabbing"
      aria-hidden="true"
      {...handlers}
    >
      <div className="cov-tilt pointer-events-none absolute top-1/2 left-[58%] md:left-[64%]">
        <div ref={spinRef} className="cov-spin">
          {spots.map((p, i) => (
            <div
              key={i}
              className="cov-page absolute overflow-hidden rounded-[3px] border border-[#e7e5e2] bg-[#f4f3f1]"
              style={{ transform: `rotateY(${p.lon}deg) rotateX(${p.lat}deg) translateZ(var(--r))` }}
            >
              <Page kind={shown.was} i={i} />
              <div key={shown.turn} className="cov-in absolute inset-0" style={{ animationDelay: `${i * SWAP_STAGGER_MS}ms` }}>
                <Page kind={shown.now} i={i} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------


export function Coverage() {
  const [index, setIndex] = useState(0);
  const [hover, setHover] = useState(false);
  const [running, setRunning] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const kind = kinds[index] ?? kinds[0]!;
  const [shown, setShown] = useState<Shown>({ now: kinds[0]!.id, was: kinds[0]!.id, turn: 0 });

  // the new kind's pages fade in over the old ones
  useEffect(() => {
    setShown((s) => (s.now === kind.id ? s : { now: kind.id, was: s.now, turn: s.turn + 1 }));
    // warm the next kind's pages so they are ready when it comes round
    const next = kinds[(index + 1) % kinds.length]!;
    for (const s of shots[next.id].slice(0, TILES)) new Image().src = s.src;
  }, [kind.id, index]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setRunning(Boolean(e?.isIntersecting)), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (hover || !running) return;
    const t = setTimeout(() => setIndex((i) => (i + 1) % kinds.length), STEP_MS);
    return () => clearTimeout(t);
  }, [index, hover, running]);

  return (
    <div ref={rootRef} className="grid grid-cols-1 md:grid-cols-12">
      {/* the globe sits behind the list, as on exa, and fades out under it */}
      <div className="relative flex flex-col max-md:h-[380px] md:col-span-12 md:col-start-1 md:row-start-1 md:min-h-[560px]">
        <div className="cov-fade absolute inset-0">
          <Globe shown={shown} running={running} />
        </div>
      </div>
      <div className="relative z-10 flex flex-col px-4 pt-8 pb-6 md:col-span-4 md:row-start-1 md:col-start-1 md:justify-center md:px-6 md:py-10">
        <ul className="flex flex-col gap-5" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
          {kinds.map((k, i) => {
            const on = i === index;
            const Icon = k.icon;
            return (
              <li key={k.id}>
                <button
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-pressed={on}
                  className="group flex w-full items-center gap-3 py-1.5 text-left"
                >
                  <span
                    className={cn(
                      "grid size-8 shrink-0 place-items-center text-[17px] transition-colors duration-300",
                      on ? "bg-primary text-foreground" : "bg-secondary text-muted-foreground group-hover:text-foreground",
                    )}
                  >
                    <Icon />
                  </span>
                  <span className="flex flex-col gap-1.5">
                    <span
                      className={cn(
                        "label-mono text-[13px] transition-colors duration-300",
                        on ? "text-foreground" : "text-label group-hover:text-muted-foreground",
                      )}
                    >
                      {k.label}
                    </span>
                    <span className="relative block h-[2px] w-40 overflow-hidden bg-transparent">
                      {on && (
                        <span
                          key={`${index}-${hover}`}
                          className={cn("cov-progress absolute inset-0 bg-[#7cd941]", (hover || !running) && "cov-progress-held")}
                          style={{ animationDuration: `${STEP_MS}ms` }}
                        />
                      )}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>


    </div>
  );
}
