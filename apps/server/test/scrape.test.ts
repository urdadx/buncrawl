import { describe, expect, test } from "bun:test";

import { createScrapeHandler } from "../src/routes/v1/scrape";

describe("POST /v1/scrape", () => {
  test("validates the request body", async () => {
    const handler = createScrapeHandler(async () => {
      throw new Error("must not run");
    });
    const response = await handler(
      new Request("http://localhost/v1/scrape", {
        method: "POST",
        body: JSON.stringify({ url: "file:///etc/passwd" }),
        headers: { "content-type": "application/json" },
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ success: false, code: "INVALID_REQUEST" });
  });

  test("returns successful scrape output", async () => {
    const handler = createScrapeHandler(async (request) => ({
      success: true,
      data: {
        markdown: `# ${request.url}`,
        metadata: {
          sourceURL: request.url,
          finalURL: request.url,
          statusCode: 200,
          renderer: "fetch",
        },
      },
    }));
    const response = await handler(
      new Request("http://localhost/v1/scrape", {
        method: "POST",
        body: JSON.stringify({ url: "https://example.com" }),
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true });
  });

  test("persists screenshot bytes before returning success", async () => {
    let persisted: string | undefined;
    const screenshot = "data:image/png;base64,iVBORw0KGgo=";
    const handler = createScrapeHandler(
      async (request) => ({
        success: true,
        data: {
          screenshot,
          metadata: {
            sourceURL: request.url,
            finalURL: request.url,
            statusCode: 200,
            renderer: "webview",
          },
        },
      }),
      async (dataUrl) => {
        persisted = dataUrl;
        return "aa/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png";
      },
    );

    const response = await handler(
      new Request("http://localhost/v1/scrape", {
        method: "POST",
        body: JSON.stringify({ url: "https://example.com", formats: ["screenshots"] }),
      }),
    );

    expect(response.status).toBe(200);
    expect(persisted).toBe(screenshot);
  });

  test("maps pipeline errors to HTTP status codes", async () => {
    const handler = createScrapeHandler(async () => ({
      success: false,
      code: "DEADLINE_EXCEEDED",
      error: "timed out",
    }));
    const response = await handler(
      new Request("http://localhost/v1/scrape", {
        method: "POST",
        body: JSON.stringify({ url: "https://example.com" }),
      }),
    );

    expect(response.status).toBe(504);
  });

  test("rejects non-POST methods", async () => {
    const response = await createScrapeHandler()(new Request("http://localhost/v1/scrape"));
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST, OPTIONS");
  });

  test("reports a blocked page as 502 PAGE_BLOCKED", async () => {
    const handler = createScrapeHandler(async () => ({
      success: false,
      code: "PAGE_BLOCKED",
      error:
        "Blocked by cloudflare bot protection: the site returned a challenge or block page instead of the content (HTTP 403)",
    }));
    const response = await handler(
      new Request("http://localhost/v1/scrape", {
        method: "POST",
        body: JSON.stringify({ url: "https://example.com" }),
      }),
    );

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ success: false, code: "PAGE_BLOCKED" });
  });
});
