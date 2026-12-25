// The playground's endpoints and options, shared by the landing page's query box and the dashboard.
// The caps mirror PLAYGROUND_LIMITS in apps/server/src/playground/config.ts, which enforces them.

/** What the landing page's query box offers. */
export type QueryMode = "scrape" | "crawl" | "map";
/** The dashboard's pages. Branding is a scrape that asks only for the `branding` format. */
export type PlaygroundKind = QueryMode | "branding";
export type PlaygroundFormat = "markdown" | "html" | "links" | "screenshots";
export type RenderMode = "auto" | "on" | "off";

export type PlaygroundOptions = {
  scrape: { formats: PlaygroundFormat[]; renderJs: RenderMode; onlyMainContent: boolean };
  crawl: { maxPages: number; maxDepth: number; pathPrefix: boolean; includeSubdomains: boolean };
  map: { maxUrls: number; maxDepth: number; pathPrefix: boolean; includeSubdomains: boolean };
  /** Nothing to set. */
  branding: Record<string, never>;
};

export const playgroundFormats: { id: PlaygroundFormat; label: string; hint: string }[] = [
  { id: "markdown", label: "Markdown", hint: "Clean text, ready for a model" },
  { id: "html", label: "HTML", hint: "The page's cleaned-up markup" },
  { id: "links", label: "Links", hint: "Every link on the page" },
  {
    id: "screenshots",
    label: "Screenshot",
    hint: "A picture of the page, taken in a real browser",
  },
];

export const playgroundCaps = {
  crawl: { maxPages: 10, maxDepth: 2 },
  map: { maxUrls: 100, maxDepth: 10 },
};

export const defaultPlaygroundOptions: PlaygroundOptions = {
  scrape: { formats: ["markdown"], renderJs: "auto", onlyMainContent: true },
  crawl: { maxPages: 10, maxDepth: 2, pathPrefix: true, includeSubdomains: false },
  map: { maxUrls: 100, maxDepth: 10, pathPrefix: false, includeSubdomains: false },
  branding: {},
};

/** Options from a link or saved run: unknown or invalid values fall back, numbers are capped. */
export function readPlaygroundOptions<K extends PlaygroundKind>(
  kind: K,
  raw: unknown,
): PlaygroundOptions[K] {
  const input = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const flag = (name: string, fallback: boolean) =>
    typeof input[name] === "boolean" ? (input[name] as boolean) : fallback;
  const count = (name: string, fallback: number, minimum: number, maximum: number) => {
    const value = input[name];
    if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
    return Math.min(maximum, Math.max(minimum, Math.round(value)));
  };

  if (kind === "branding") return {} as PlaygroundOptions[K];
  if (kind === "scrape") {
    const fallback = defaultPlaygroundOptions.scrape;
    const wanted = Array.isArray(input.formats) ? input.formats : [];
    const formats = playgroundFormats.map((f) => f.id).filter((id) => wanted.includes(id));
    const renderJs = (["auto", "on", "off"] as const).find((mode) => mode === input.renderJs);
    return {
      formats: formats.length > 0 ? formats : fallback.formats,
      renderJs: renderJs ?? fallback.renderJs,
      onlyMainContent: flag("onlyMainContent", fallback.onlyMainContent),
    } as PlaygroundOptions[K];
  }
  if (kind === "crawl") {
    const fallback = defaultPlaygroundOptions.crawl;
    return {
      maxPages: count("maxPages", fallback.maxPages, 1, playgroundCaps.crawl.maxPages),
      maxDepth: count("maxDepth", fallback.maxDepth, 0, playgroundCaps.crawl.maxDepth),
      pathPrefix: flag("pathPrefix", fallback.pathPrefix),
      includeSubdomains: flag("includeSubdomains", fallback.includeSubdomains),
    } as PlaygroundOptions[K];
  }
  const fallback = defaultPlaygroundOptions.map;
  return {
    maxUrls: count("maxUrls", fallback.maxUrls, 1, playgroundCaps.map.maxUrls),
    maxDepth: count("maxDepth", fallback.maxDepth, 0, playgroundCaps.map.maxDepth),
    pathPrefix: flag("pathPrefix", fallback.pathPrefix),
    includeSubdomains: flag("includeSubdomains", fallback.includeSubdomains),
  } as PlaygroundOptions[K];
}

export const URL_ERROR = "Enter a website address, like padyna.com";

/** The full address for what a visitor typed, or undefined when it isn't a website address. */
export function websiteUrl(typed: string): string | undefined {
  const text = typed.trim();
  const url = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  const host =
    url
      .replace(/^https?:\/\//i, "")
      .split(/[/?#]/)[0]
      ?.toLowerCase() ?? "";
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || !URL.canParse(url)) return;
  return url;
}
