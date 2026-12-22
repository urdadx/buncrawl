import { Book, Buildings, Cart, Notebook } from "@buncrawl/ui/components/icons";
import { cn } from "@buncrawl/ui/lib/utils";
import { type ComponentType, useEffect, useRef, useState } from "react";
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
// surface of a sphere that turns slowly. Pages on the far side face away and are hidden. When the kind changes, each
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

function Globe({ shown, running }: { shown: Shown; running: boolean }) {
  return (
    <div className={cn("cov-stage absolute inset-0 overflow-hidden", !running && "cov-paused")} aria-hidden="true">
      <div className="cov-tilt absolute top-1/2 left-[58%] md:left-[64%]">
        <div className="cov-spin">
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
