import type { PlaygroundKind, PlaygroundOptions } from "@buncrawl/ui/lib/playground";

import { requestBody } from "@/lib/api";

export type SnippetLanguage = "curl" | "node" | "python";
export const snippetLanguages: { id: SnippetLanguage; label: string }[] = [
  { id: "node", label: "Node.js" },
  { id: "python", label: "Python" },
  { id: "curl", label: "cURL" },
];

const pythonNames: Record<string, string> = {
  onlyMainContent: "only_main_content",
  renderJs: "render_js",
  maxPages: "limit",
  maxUrls: "limit",
  maxDepth: "max_depth",
  pathPrefix: "path_prefix",
  includeSubdomains: "include_subdomains",
};

/** The same request as code, for a server of your own. */
export function snippet<K extends PlaygroundKind>(
  language: SnippetLanguage,
  kind: K,
  url: string,
  options: PlaygroundOptions[K],
): string {
  const method = kind === "branding" ? "scrape" : kind;
  const { url: _, ...all } = requestBody(kind, url, options);
  // Leave out what the API does anyway.
  const defaults: Record<string, unknown> = {
    renderJs: "auto",
    onlyMainContent: true,
    pathPrefix: kind === "crawl",
    includeSubdomains: false,
  };
  const entries = Object.entries(all).filter(([name, value]) => defaults[name] !== value);

  if (language === "curl") {
    const body = JSON.stringify({ url, ...Object.fromEntries(entries) }, null, 2);
    return `curl http://localhost:3000/v1/${method} \\
  -H "Authorization: Bearer $BUNCRAWL_API_KEY" \\
  -H "content-type: application/json" \\
  -d '${body.replaceAll("'", "'\\''")}'`;
  }
  if (language === "node") {
    const lines = entries.map(([name, value]) => `  ${name}: ${spaced(value)},`).join("\n");
    const call = `await buncrawl.${method}(${JSON.stringify(url)}, {\n${lines}\n});`;
    const use = {
      scrape: `const page = ${call}\n\nconsole.log(page);`,
      crawl: `const { documents } = ${call}\n\nfor (const page of documents) console.log(page.markdown);`,
      branding: `const { branding } = ${call}\n\nconsole.log(branding);`,
      map: `const { urls } = ${call}\n\nconsole.log(urls);`,
    }[kind];
    return `import { Buncrawl } from "@buncrawl/sdk";

const buncrawl = new Buncrawl({
  apiUrl: "http://localhost:3000",
  apiKey: process.env.BUNCRAWL_API_KEY,
});

${use}`;
  }
  const lines = entries
    .map(([name, value]) => {
      const literal = typeof value === "boolean" ? (value ? "True" : "False") : spaced(value);
      return `    ${pythonNames[name] ?? name}=${literal},`;
    })
    .join("\n");
  const call = `app.${method}(\n    ${JSON.stringify(url)},\n${lines}\n)`;
  const use = {
    scrape: `page = ${call}\n\nprint(page)`,
    crawl: `job = ${call}\n\nfor page in job.data:\n    print(page.markdown)`,
    branding: `page = ${call}\n\nprint(page.branding)`,
    map: `result = ${call}\n\nprint(result.links)`,
  }[kind];
  return `import os

from buncrawl import Buncrawl

app = Buncrawl(
    api_url="http://localhost:3000",
    api_key=os.environ["BUNCRAWL_API_KEY"],
)

${use}`;
}

const spaced = (value: unknown) => JSON.stringify(value).replaceAll('","', '", "');
