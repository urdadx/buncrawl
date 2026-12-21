import { describe, expect, test } from "bun:test";
import type { FetchPageResult } from "@buncrawl/fetcher";
import type { Renderer, RenderResult } from "@buncrawl/renderer";

import { scrape } from "../src/scrape";

// Block and challenge pages saved from live sites (December 2026), with IP addresses, ray IDs and
// session tokens replaced.
const fixture = (name: string) => Bun.file(new URL(`fixtures/${name}`, import.meta.url)).text();

const article = `<html><head><title>Article</title></head><body><main><h1>Article</h1><p>${"Real article text. ".repeat(40)}</p></main></body></html>`;

function fetched(body: string, statusCode: number): FetchPageResult {
  return {
    sourceUrl: "https://site.example/",
    finalUrl: "https://site.example/",
    statusCode,
    headers: new Headers({ "content-type": "text/html" }),
    contentType: "text/html",
    charset: "utf-8",
    body,
    rawBody: new TextEncoder().encode(body),
    elapsedMs: 5,
    redirectCount: 0,
  };
}

/** A browser that sees the same page the fetch did, or a given one. */
function browser(html: string): Renderer {
  return {
    name: "fake-browser",
    capabilities: () => ({
      available: true,
      browser: true,
      javascript: true,
      screenshots: true,
      cdp: true,
    }),
    render: async (request): Promise<RenderResult> => ({
      sourceUrl: request.url,
      finalUrl: request.url,
      title: "",
      html,
      renderer: "fake-browser",
      elapsedMs: 1,
    }),
  };
}

async function scrapeServed(
  body: string,
  statusCode: number,
  options: { renderJs?: boolean | "auto"; rendered?: string } = {},
) {
  return scrape(
    { url: "https://site.example/", renderJs: options.renderJs ?? "auto" },
    { resolver: async () => ["93.184.216.34"] },
    {
      fetch: async () => fetched(body, statusCode),
      renderer: browser(options.rendered ?? body),
    },
  );
}

describe("blocked and challenged pages", () => {
  const cases = [
    ["Cloudflare block page", "cloudflare-blocked.html", 403, "cloudflare"],
    ["DataDome challenge", "datadome-challenge.html", 403, "datadome"],
    ["AWS WAF challenge", "aws-waf-challenge.html", 202, "aws-waf"],
    ["Amazon captcha", "amazon-captcha.html", 200, "amazon"],
  ] as const;

  for (const [name, file, status, vendor] of cases) {
    test(`fails a ${name} (HTTP ${status}) with PAGE_BLOCKED`, async () => {
      const response = await scrapeServed(await fixture(file), status);
      expect(response).toMatchObject({ success: false, code: "PAGE_BLOCKED" });
      if (!response.success) {
        expect(response.error).toContain(`${vendor} bot protection`);
        expect(response.error).toContain(`HTTP ${status}`);
      }
    });
  }

  test("fails a 403 error page without a known challenge", async () => {
    const response = await scrapeServed(await fixture("ebay-403.html"), 403);
    expect(response).toMatchObject({ success: false, code: "PAGE_BLOCKED" });
    if (!response.success) expect(response.error).toContain("refused access (HTTP 403)");
  });

  test("fails a refused request even without a browser", async () => {
    for (const status of [401, 403, 429]) {
      const response = await scrapeServed(article, status, { renderJs: false });
      expect(response).toMatchObject({ success: false, code: "PAGE_BLOCKED" });
    }
  });

  test("fails when a required browser render lands on a challenge", async () => {
    const response = await scrapeServed(article, 200, {
      renderJs: true,
      rendered: await fixture("cloudflare-blocked.html"),
    });
    expect(response).toMatchObject({ success: false, code: "PAGE_BLOCKED" });
  });

  test("succeeds when a browser render gets past a refused fetch, with a warning", async () => {
    const response = await scrapeServed(await fixture("datadome-challenge.html"), 403, {
      rendered: article,
    });
    expect(response.success).toBe(true);
    if (response.success) {
      expect(response.data.markdown).toContain("Real article text.");
      expect(response.data.metadata.statusCode).toBe(403);
      expect(response.warning).toContain("HTTP 403; the content comes from a browser render");
    }
  });

  test("returns other error pages with their status and a warning", async () => {
    const response = await scrapeServed(article, 404, { renderJs: false });
    expect(response.success).toBe(true);
    if (response.success) {
      expect(response.data.metadata.statusCode).toBe(404);
      expect(response.warning).toBe("The page responded with HTTP 404");
    }
  });

  test("adds no warning to an ordinary page", async () => {
    const response = await scrapeServed(article, 200, { renderJs: false });
    expect(response.success).toBe(true);
    if (response.success) expect(response.warning).toBeUndefined();
  });
});
