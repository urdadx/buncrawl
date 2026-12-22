# @buncrawl/sdk

Node.js SDK for [buncrawl](https://github.com/urdadx/buncrawl). Use it to scrape, map, crawl and batch-scrape pages through your own buncrawl server. It has no dependencies, ships with full TypeScript types and runs on Node 20.3+ and Bun.

```bash
npm install @buncrawl/sdk
```

```ts
import { Buncrawl } from "@buncrawl/sdk";

const buncrawl = new Buncrawl({
  apiUrl: "http://localhost:3000",
  apiKey: process.env.BUNCRAWL_API_KEY,
});

const doc = await buncrawl.scrape("https://example.com", { formats: ["markdown"] });
console.log(doc.markdown);
```

When you leave out `apiUrl` and `apiKey`, they come from `BUNCRAWL_API_URL` and `BUNCRAWL_API_KEY`. The default URL is `http://localhost:3000`.

## Scrape

```ts
const doc = await buncrawl.scrape("https://example.com", {
  formats: [
    "markdown",
    "links",
    { type: "screenshot", fullPage: true },
    { type: "json", selectors: { title: "h1", links: { selector: "a", attribute: "href", all: true } } },
  ],
  onlyMainContent: true,
  renderJs: "auto",
  maxAge: 60 * 60 * 1000, // a cached copy up to an hour old is fine
});

doc.markdown;
doc.json?.title;
doc.metadata.statusCode;
```

## Map, crawl and batch scrape

These run as jobs on the server. Each method comes in two forms:

- The short form starts the job, waits for it and returns every result.
- The `start*` form returns the job ID right away.

```ts
// Wait for the whole result
const { urls } = await buncrawl.map("https://example.com", { maxUrls: 500 });

const crawl = await buncrawl.crawl("https://example.com", {
  maxPages: 50,
  maxDepth: 2,
  scrapeOptions: { formats: ["markdown"] },
  pollInterval: 2000, // ms between status checks
  timeout: 10 * 60 * 1000, // stop waiting (the job keeps running)
});
for (const page of crawl.documents) console.log(page.metadata.finalURL);

const batch = await buncrawl.batchScrape(
  ["https://a.example", "https://b.example", { url: "https://c.example", formats: ["html"] }],
  { options: { formats: ["markdown"] } }, // applied to the plain URLs
);
for (const item of batch.items) {
  if (item.state === "completed") console.log(item.document.markdown);
  if (item.state === "failed") console.error(item.url, item.error.message);
}
```

```ts
// Start now, check later
const { jobId } = await buncrawl.startCrawl("https://example.com", { maxPages: 1000 });

const status = await buncrawl.getCrawlStatus(jobId); // follows every results page
const firstPage = await buncrawl.getCrawlStatus(jobId, { autoPaginate: false, limit: 100 });

await buncrawl.cancelCrawl(jobId);
```

`startMap` / `getMapStatus` / `cancelMap` and `startBatchScrape` / `getBatchScrapeStatus` / `cancelBatchScrape` follow the same pattern.

A waiting method returns once the job reaches `completed`, `failed` or `cancelled`. Check `job.state`: a failed or cancelled crawl still returns the pages it finished.

## Live events

`watch` streams a job's events over server-sent events. The stream ends when the job finishes, and it picks up from the last event if the connection drops.

```ts
const { jobId } = await buncrawl.startCrawl("https://example.com", { maxPages: 100 });

for await (const event of buncrawl.watch(jobId, { kind: "crawl" })) {
  switch (event.event) {
    case "progress":
      console.log(`${event.progress.succeeded}/${event.progress.total}`);
      break;
    case "page_completed":
      console.log(event.state, event.url);
      break;
    case "state_changed":
      console.log("job is", event.state);
      break;
  }
}
```

## Webhooks

A map, crawl or batch scrape can also deliver its events to an HTTPS endpoint:

```ts
await buncrawl.startCrawl("https://example.com", {
  webhook: {
    url: "https://your-app.example/hooks/buncrawl",
    secret: process.env.WEBHOOK_SECRET!, // 16–256 characters, used to sign deliveries
    events: ["page_completed", "state_changed"],
  },
});
```

## Screenshots and artifacts

Job results store screenshots and large content as `artifact://<key>` references. To fetch one:

```ts
const { data, contentType } = await buncrawl.getArtifact(page.screenshot!);
const url = buncrawl.artifactUrl(page.screenshot!); // needs the API key to open
```

## Errors

A failed request throws `BuncrawlError`. It carries buncrawl's error `code`, the HTTP `status` and any validation `details`. When a wait runs past its `timeout`, the SDK throws `BuncrawlTimeoutError`, which carries the `jobId`.

```ts
import { BuncrawlError, BuncrawlTimeoutError } from "@buncrawl/sdk";

try {
  await buncrawl.scrape("https://example.com");
} catch (error) {
  if (error instanceof BuncrawlError) console.error(error.code, error.status, error.details);
}
```

The SDK retries a request up to `maxRetries` times (default 2) in these cases:

- The server returns `429` or `503`. The SDK waits as long as `Retry-After` asks.
- A `GET` or `DELETE` hits a network error.

Every method accepts a `signal: AbortSignal`. Each HTTP request has a deadline of `timeoutMs`, 130 s by default.

## Client options

| Option       | Default                                     | Description                                 |
| ------------ | ------------------------------------------- | ------------------------------------------- |
| `apiUrl`     | `BUNCRAWL_API_URL` or `http://localhost:3000` | Your buncrawl server                        |
| `apiKey`     | `BUNCRAWL_API_KEY`                          | Sent as `Authorization: Bearer`             |
| `timeoutMs`  | `130000`                                    | Deadline for each HTTP request              |
| `maxRetries` | `2`                                         | Retries for rate limits and network errors  |
| `headers`    | `{}`                                        | Extra headers sent with every request       |
| `fetch`      | `globalThis.fetch`                          | A custom fetch, for proxies or tests        |

## Coming from Firecrawl

The method names match Firecrawl's JS SDK (`scrape`, `crawl`, `startCrawl`, `getCrawlStatus`, `batchScrape` and the rest). The options use buncrawl's own names:

- `maxPages` instead of `limit`
- `maxUrls` for map
- `scrapeOptions` for crawls
- `options` for batch scrapes

`map` runs as a job, so it waits for its result like `crawl` does.
