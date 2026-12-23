import { Switch } from "@base-ui/react/switch";
import { Button } from "@buncrawl/ui/components/button";
import { Input } from "@buncrawl/ui/components/input";
import {
  AltArrowDown,
  ArrowRight,
  Bolt,
  BoxMinimalistic,
  CheckCircleBold,
  CodeSquare,
  Copy,
  ServerSquare,
} from "@buncrawl/ui/components/icons";
import { cn } from "@buncrawl/ui/lib/utils";
import { exaButton } from "@/lib/exa";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
// Full-colour logos from Iconify's svg-logos ("logos") and Devicon (Go's gopher, PHP, C#)
// sets; cURL keeps the original GNU Bash mark from Simple Icons, in black.
// Shown as <img> so their gradient ids stay inside each file: the list renders twice
// (desktop and mobile) and inline copies would clash.
import curlLogo from "@/assets/langs/gnubash.svg?url";
import csharpLogo from "@/assets/langs/csharp.svg?url";
import goLogo from "@/assets/langs/gopher.svg?url";
import javaLogo from "@/assets/langs/java.svg?url";
import nodeLogo from "@/assets/langs/node.svg?url";
import phpLogo from "@/assets/langs/php-color.svg?url";
import pythonLogo from "@/assets/langs/python-color.svg?url";
import rustLogo from "@/assets/langs/rust-color.svg?url";

// autosend's showcase, measured from autosend.com: four rows on the left, a photo on the right
// with a window floating on it. The active row fills a 4px bar down its left edge over six
// seconds and then hands over to the next one; hovering or focusing the section pauses it.
// Each row has its own kind of window, as autosend's do.

const DOCS = "/docs";

type Lang = { name: string; logo: string; code: string };

const restLangs: Lang[] = [
  {
    name: "Node.js",
    logo: nodeLogo,
    code: `const res = await fetch("http://localhost:3000/v1/scrape", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.BUNCRAWL_API_KEY}\`,
    "content-type": "application/json",
  },
  body: JSON.stringify({
    url: "https://example.com",
    formats: ["markdown", "links"],
  }),
});

const { data } = await res.json();
console.log(data.markdown);`,
  },
  {
    name: "cURL",
    logo: curlLogo,
    code: `curl -s localhost:3000/v1/scrape \\
  -H "Authorization: Bearer $BUNCRAWL_API_KEY" \\
  -H "content-type: application/json" \\
  -d '{
    "url": "https://example.com",
    "formats": ["markdown", "links"]
  }'`,
  },
  {
    name: "Rust",
    logo: rustLogo,
    code: `use serde_json::json;

let res = reqwest::Client::new()
    .post("http://localhost:3000/v1/scrape")
    .bearer_auth(std::env::var("BUNCRAWL_API_KEY")?)
    .json(&json!({
        "url": "https://example.com",
        "formats": ["markdown", "links"]
    }))
    .send()
    .await?;

let body: serde_json::Value = res.json().await?;
println!("{}", body["data"]["markdown"]);`,
  },
  {
    name: "Go",
    logo: goLogo,
    code: `body := strings.NewReader(\`{"url": "https://example.com", "formats": ["markdown"]}\`)

req, _ := http.NewRequest("POST", "http://localhost:3000/v1/scrape", body)
req.Header.Set("Authorization", "Bearer "+os.Getenv("BUNCRAWL_API_KEY"))
req.Header.Set("Content-Type", "application/json")

res, err := http.DefaultClient.Do(req)
if err != nil {
	log.Fatal(err)
}
defer res.Body.Close()`,
  },
  {
    name: "PHP",
    logo: phpLogo,
    code: `$ch = curl_init("http://localhost:3000/v1/scrape");
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        "Authorization: Bearer " . getenv("BUNCRAWL_API_KEY"),
        "Content-Type: application/json",
    ],
    CURLOPT_POSTFIELDS => json_encode([
        "url" => "https://example.com",
        "formats" => ["markdown", "links"],
    ]),
]);

$res = json_decode(curl_exec($ch), true);
echo $res["data"]["markdown"];`,
  },
  {
    name: "C#",
    logo: csharpLogo,
    code: `using System.Net.Http.Headers;
using System.Net.Http.Json;

var http = new HttpClient();
http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
    "Bearer", Environment.GetEnvironmentVariable("BUNCRAWL_API_KEY"));

var res = await http.PostAsJsonAsync("http://localhost:3000/v1/scrape", new {
    url = "https://example.com",
    formats = new[] { "markdown", "links" },
});

Console.WriteLine(await res.Content.ReadAsStringAsync());`,
  },
  {
    name: "Java",
    logo: javaLogo,
    code: `var body = "{\\"url\\": \\"https://example.com\\", \\"formats\\": [\\"markdown\\"]}";

var req = HttpRequest.newBuilder(URI.create("http://localhost:3000/v1/scrape"))
    .header("Authorization", "Bearer " + System.getenv("BUNCRAWL_API_KEY"))
    .header("Content-Type", "application/json")
    .POST(HttpRequest.BodyPublishers.ofString(body))
    .build();

var res = HttpClient.newHttpClient()
    .send(req, HttpResponse.BodyHandlers.ofString());
System.out.println(res.body());`,
  },
  {
    name: "Python",
    logo: pythonLogo,
    code: `import os
import requests

res = requests.post(
    "http://localhost:3000/v1/scrape",
    headers={"Authorization": "Bearer " + os.environ["BUNCRAWL_API_KEY"]},
    json={"url": "https://example.com", "formats": ["markdown", "links"]},
)

print(res.json()["data"]["markdown"])`,
  },
];

const cliCode = `# install
curl -fsSL https://raw.githubusercontent.com/urdadx/buncrawl/main/install.sh | sh

# scrape a page as Markdown
buncrawl example.com

# list a site's URLs
buncrawl map example.com --limit 500

# crawl it, one JSON line per page
buncrawl crawl example.com --limit 50 > pages.jsonl`;

const sdkCode: Record<"Node.js" | "Python", string> = {
  "Node.js": `import { Buncrawl } from "@buncrawl/sdk";

const buncrawl = new Buncrawl({
  apiUrl: "http://localhost:3000",
  apiKey: process.env.BUNCRAWL_API_KEY,
});

const doc = await buncrawl.scrape("https://example.com", {
  formats: ["markdown"],
});`,
  Python: `import os
from buncrawl import Buncrawl

app = Buncrawl(
    api_url="http://localhost:3000",
    api_key=os.environ["BUNCRAWL_API_KEY"],
)

doc = app.scrape("https://example.com", formats=["markdown"])`,
};

const rows = [
  {
    id: "rest",
    title: "REST API",
    body: "Self-host with Docker, call it over HTTP.",
    icon: ServerSquare,
  },
  {
    id: "cli",
    title: "CLI",
    body: "Scrape, map and crawl from your terminal.",
    icon: CodeSquare,
  },
  {
    id: "sdk",
    title: "SDK",
    body: "Typed clients for Node.js and Python.",
    icon: BoxMinimalistic,
  },
  {
    id: "webhooks",
    title: "Webhooks",
    body: "Signed job events POSTed to your server.",
    icon: Bolt,
  },
] as const;

// a light theme like autosend's: rose keywords, green strings, indigo calls, stone comments
const TOKEN =
  /(^[ \t]*(?:#|\/\/).*$)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(import|from|const|await|new|return|def|if|err|nil|defer|package|func|use|let|var|using|echo)\b|\b([A-Za-z_]\w*)(?=\()/gm;
const TOKEN_CLASS = ["text-[#a8a29e]", "text-[#15803d]", "text-[#f43f5e]", "text-[#6366f1]"];

function highlight(code: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of code.matchAll(TOKEN)) {
    const i = m.index ?? 0;
    if (i > last) out.push(code.slice(last, i));
    const kind = [1, 2, 3, 4].findIndex((g) => m[g] !== undefined);
    out.push(
      <span key={i} className={TOKEN_CLASS[kind]}>
        {m[0]}
      </span>,
    );
    last = i + m[0].length;
  }
  if (last < code.length) out.push(code.slice(last));
  return out;
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const field = document.createElement("textarea");
    field.value = text;
    field.readOnly = true;
    // 16px and pinned to the top, so iOS Safari neither zooms in on it nor scrolls to it
    field.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
    document.body.append(field);
    field.select();
    document.execCommand("copy");
    field.remove();
  }
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div className="absolute top-4 right-4 z-10">
      <button
        type="button"
        aria-label={copied ? "Copied" : "Copy code"}
        onClick={async () => {
          await copyText(text);
          setCopied(true);
        }}
        className="group flex size-6 items-center justify-center rounded-[6px] border border-border bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {copied ? (
          <CheckCircleBold className="size-4 text-ring" />
        ) : (
          <Copy className="size-4 text-[#a8a29e] transition-colors group-hover:text-foreground" />
        )}
      </button>
    </div>
  );
}

function Code({ code, className }: { code: string; className?: string }) {
  return (
    <pre className={cn("overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}>
      <code className="font-code text-[13px] leading-5 tracking-normal text-foreground">{highlight(code)}</code>
    </pre>
  );
}

// the window chrome: a stone title bar with three dots
function Window({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("overflow-hidden rounded-[10px] bg-card shadow-xl", className)}>
      <div className="flex items-center gap-1.5 border-b border-border bg-muted px-3 py-2.5">
        <span className="size-3 rounded-full bg-[#ff5f57]" />
        <span className="size-3 rounded-full bg-[#febc2e]" />
        <span className="size-3 rounded-full bg-[#28c840]" />
      </div>
      {children}
    </div>
  );
}

function Logo({ src }: { src: string }) {
  return <img src={src} alt="" width={16} height={16} loading="lazy" className="size-4 shrink-0 object-contain" />;
}

// autosend's first window: full height, a language list down the side
function RestWindow() {
  const [lang, setLang] = useState(0);
  const current = restLangs[lang]!;
  return (
    <div className="absolute inset-0 flex items-center justify-center p-3 md:p-6">
      <Window className="flex size-full flex-col">
        <div className="flex min-h-0 flex-1">
          <div className="flex shrink-0 flex-col overflow-y-auto border-r border-border bg-muted">
            {restLangs.map((l, i) => (
              <button
                key={l.name}
                type="button"
                aria-pressed={i === lang}
                onClick={() => setLang(i)}
                className={cn(
                  "flex h-12 cursor-pointer items-center gap-1 border-b border-border px-3 font-mono md:px-4 text-sm font-medium tracking-normal whitespace-nowrap text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                  i === lang ? "bg-card" : "bg-muted hover:bg-[#f8f8f7]",
                )}
              >
                <Logo src={l.logo} />
                {l.name}
              </button>
            ))}
          </div>
          <div className="relative min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
            <CopyButton text={current.code} />
            <Code code={current.code} className="p-3 pr-10 md:p-4 md:pr-12" />
          </div>
        </div>
      </Window>
    </div>
  );
}

// autosend's second window: a small card centred on the photo
function CliWindow() {
  return (
    <div className="absolute inset-0 flex items-center justify-center p-3 md:p-6">
      <Window className="w-full max-w-[560px]">
        <div className="relative p-6">
          <CopyButton text={cliCode} />
          <Code code={cliCode} className="pr-8" />
        </div>
      </Window>
    </div>
  );
}

// autosend's third window: a segmented pill above the code
function SdkWindow() {
  const [lang, setLang] = useState<keyof typeof sdkCode>("Node.js");
  return (
    <div className="absolute inset-0 flex items-center justify-center p-3 md:p-6">
      <Window className="w-full max-w-[560px]">
        <div className="flex items-center justify-center border-b border-border p-4">
          <div
            role="tablist"
            aria-label="SDK language"
            className="flex min-h-6 items-center overflow-hidden rounded-[6px] border border-border bg-muted"
          >
            {(Object.keys(sdkCode) as (keyof typeof sdkCode)[]).map((l) => (
              <button
                key={l}
                type="button"
                role="tab"
                aria-selected={l === lang}
                onClick={() => setLang(l)}
                className={cn(
                  "relative isolate flex min-h-6 shrink-0 grow cursor-pointer items-center justify-center px-2 font-mono text-xs font-medium tracking-wide uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                  l === lang ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {l}
                {l === lang && <span className="absolute inset-0 -z-10 rounded-[6px] bg-card" />}
              </button>
            ))}
          </div>
        </div>
        <div className="relative p-6">
          <CopyButton text={sdkCode[lang]} />
          <Code code={sdkCode[lang]} className="pr-8" />
        </div>
      </Window>
    </div>
  );
}

// autosend's fourth window: the form you'd fill in, here the webhook block of a request
const eventGroups = [
  { label: "Job", events: ["state_changed", "progress", "error"] },
  { label: "Pages", events: ["page_completed", "item_completed"] },
];

function WebhookWindow() {
  const [on, setOn] = useState<Record<string, boolean>>({ state_changed: true, page_completed: true });
  const [started, setStarted] = useState(false);
  const field = "h-8 rounded-[6px] bg-card px-2.5 font-mono text-xs tracking-normal text-foreground";
  return (
    <div className="absolute inset-0 flex items-center justify-center p-3 md:p-6">
      <div className="w-full max-w-[560px] overflow-hidden rounded-[10px] bg-card shadow-xl">
        <div className="border-b border-border bg-muted px-4 py-3">
          <p className="text-sm font-semibold text-foreground">Add a webhook</p>
          <p className="mt-0.5 text-xs leading-[18px] text-muted-foreground">
            Get crawl, map and batch scrape events POSTed to your server.
          </p>
        </div>
        <div className="flex flex-col gap-3.5 p-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-foreground">
              Endpoint URL <span className="text-[#f43f5e]">*</span>
            </span>
            <Input readOnly tabIndex={-1} className={field} value="https://hooks.example.net/buncrawl" />
            <span className="text-[11px] text-muted-foreground">Where buncrawl should POST each event.</span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-foreground">
              Signing secret <span className="text-[#f43f5e]">*</span>
            </span>
            <Input readOnly tabIndex={-1} className={field} value="a-random-secret-of-16-plus-characters" />
          </label>
          <div>
            <p className="text-xs font-medium text-foreground">
              Events to send <span className="text-[#f43f5e]">*</span>
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-x-6">
              {eventGroups.map((g) => (
                <div key={g.label} className="flex flex-col gap-2.5">
                  <p className="font-mono text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                    {g.label}
                  </p>
                  {g.events.map((e) => (
                    <label key={e} className="flex cursor-pointer items-center gap-2 font-mono text-xs tracking-normal">
                      <Switch.Root
                        checked={!!on[e]}
                        onCheckedChange={(v) => setOn((s) => ({ ...s, [e]: v }))}
                        className="relative inline-flex h-[18px] w-[30px] shrink-0 items-center rounded-[5px] bg-[#dcdad7] p-[3px] transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 data-[checked]:bg-[#46a818]"
                      >
                        <Switch.Thumb className="size-3 rounded-[3px] bg-white transition-transform duration-150 data-[checked]:translate-x-3 motion-reduce:transition-none" />
                      </Switch.Root>
                      {e}
                    </label>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
        {/* no room for it on phones */}
        <div className="flex justify-end border-t border-border bg-card px-4 py-3 max-md:hidden">
          <Button
            type="button"
            onClick={() => setStarted(true)}
            className={cn(exaButton.small, exaButton.primary, "gap-1.5")}
          >
            {started && <CheckCircleBold className="size-4" />}
            {started ? "Webhook started" : "Start webhook"}
          </Button>
        </div>
      </div>
    </div>
  );
}

const windows = [RestWindow, CliWindow, SdkWindow, WebhookWindow];

function Backdrop({ src }: { src: string }) {
  return <img src={src} alt="" loading="lazy" decoding="async" className="size-full object-cover" />;
}

export function CodeTabs({ backdrop }: { backdrop: string }) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [active, setActive] = useState(0);
  const [inView, setInView] = useState(false);
  const [held, setHeld] = useState(false);
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState<number | null>(0);

  // the bar only runs while the section is on screen and nobody is pointing at or tabbing through it
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(!!e?.isIntersecting), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const running = inView && !held && !focused;

  const onKey = (e: KeyboardEvent) => {
    const n = rows.length;
    const next = (
      {
        ArrowDown: (active + 1) % n,
        ArrowRight: (active + 1) % n,
        ArrowUp: (active - 1 + n) % n,
        ArrowLeft: (active - 1 + n) % n,
        Home: 0,
        End: n - 1,
      } as Record<string, number>
    )[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  };

  return (
    <div ref={root}>
      {/* md and up: autosend's two halves, 520px tall */}
      <div
        className="hidden md:grid md:h-[520px] md:grid-cols-2 md:overflow-hidden"
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={(e) => setFocused(e.target.matches(":focus-visible"))}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
        }}
      >
        <div className="flex flex-col border-r border-border">
          <div role="tablist" aria-label="Ways to use buncrawl" aria-orientation="vertical" className="flex h-full flex-col divide-y divide-border">
            {rows.map((r, i) => {
              const on = i === active;
              return (
                <button
                  key={r.id}
                  ref={(el) => {
                    tabs.current[i] = el;
                  }}
                  id={`${id}-tab-${r.id}`}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-controls={`${id}-panel-${r.id}`}
                  tabIndex={on ? 0 : -1}
                  onClick={() => setActive(i)}
                  onKeyDown={onKey}
                  className="relative isolate flex grow cursor-pointer items-center gap-4 p-6 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  {on && (
                    <>
                      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 overflow-hidden">
                        <span
                          key={active}
                          className="ways-progress absolute inset-0 bg-[linear-gradient(to_bottom,#fff_0%,#fff_40%,#7cd941_100%)]"
                          style={{ animationPlayState: running ? "running" : "paused" }}
                          onAnimationEnd={() => setActive((a) => (a + 1) % rows.length)}
                        />
                      </span>
                      <span aria-hidden="true" className="absolute inset-0 -z-10 bg-card" />
                    </>
                  )}
                  <span className="flex gap-4">
                    <r.icon className="size-5 shrink-0 text-foreground" />
                    <span className="flex flex-col gap-2">
                      <span className="font-mono text-base leading-4 font-medium tracking-normal text-foreground uppercase">
                        {r.title}
                      </span>
                      <span className="text-dither text-base leading-6 text-muted-foreground">{r.body}</span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="relative overflow-hidden">
          <Backdrop src={backdrop} />
          {windows.map((W, i) => {
            const on = i === active;
            return (
              <div
                key={rows[i]!.id}
                id={`${id}-panel-${rows[i]!.id}`}
                role="tabpanel"
                aria-labelledby={`${id}-tab-${rows[i]!.id}`}
                inert={!on}
                className={cn(
                  "absolute inset-0 transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none",
                  on ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2.5 opacity-0",
                )}
              >
                <W />
              </div>
            );
          })}
        </div>
      </div>

      {/* phones: autosend turns the rows into an accordion */}
      <div className="flex flex-col md:hidden">
        {rows.map((r, i) => {
          const W = windows[i]!;
          const expanded = open === i;
          return (
            <div key={r.id} className="flex flex-col">
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={`${id}-m-${r.id}`}
                onClick={() => setOpen(expanded ? null : i)}
                className={cn(
                  "flex items-center gap-2 border-b border-border p-4 transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                  expanded ? "bg-card" : "bg-background",
                )}
              >
                <r.icon className="size-5 shrink-0 text-foreground" />
                <span className="flex-1 text-left font-mono text-base leading-4 font-medium tracking-normal text-foreground uppercase">
                  {r.title}
                </span>
                <AltArrowDown
                  className={cn("size-6 shrink-0 text-foreground transition-transform duration-200", expanded && "rotate-180")}
                />
              </button>
              {expanded && (
                <div id={`${id}-m-${r.id}`} className="border-b border-border bg-card">
                  <p className="text-dither px-4 pt-3 pb-4 text-base leading-6 text-muted-foreground">{r.body}</p>
                  <div className="relative h-[440px] overflow-hidden">
                    <Backdrop src={backdrop} />
                    <W />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <a
        href={`${DOCS}/api`}
        className="flex items-center justify-center border-border bg-card px-4 py-4 transition-colors duration-200 ease-out hover:bg-[#fafaf9] md:border-t"
      >
        <span className="inline-flex h-8 items-center gap-x-2 px-4 font-mono text-sm leading-5 font-semibold tracking-normal text-green-ink uppercase">
          All about the API
          <ArrowRight className="size-4" />
        </span>
      </a>
    </div>
  );
}
