import { createScrapeCache, type Database } from "@buncrawl/db";
import { scrape } from "@buncrawl/scrape";

import { endpoint } from "../http";
import type { PlaygroundConfig } from "../playground/config";
import { createPlaygroundHandlers } from "../playground/handlers";

/**
 * Public routes, registered only when BUNCRAWL_PLAYGROUND is on; see playground/handlers. They sit
 * under /playground/api so one address can serve the dashboard at /playground and nothing else of
 * the API.
 */
export function playgroundRoutes(db: Database, config: PlaygroundConfig) {
  const cache = createScrapeCache(db);
  const playground = createPlaygroundHandlers({
    db,
    config,
    cache,
    scrape: (request, context) => scrape(request, context, { cache }),
  });
  const open = { public: true };
  return {
    "/playground/api/usage": endpoint(
      (request, address) => playground.usage(request, address),
      open,
    ),
    "/playground/api/session": endpoint(
      (request, address) => playground.session(request, address),
      open,
    ),
    "/playground/api/scrape": endpoint(
      (request, address) => playground.submit("scrape", request, address),
      open,
    ),
    "/playground/api/map": endpoint(
      (request, address) => playground.submit("map", request, address),
      open,
    ),
    "/playground/api/map/:id": endpoint<"/playground/api/map/:id">(
      (request, address) => playground.job("map", request, request.params.id, address),
      open,
    ),
    "/playground/api/crawl": endpoint(
      (request, address) => playground.submit("crawl", request, address),
      open,
    ),
    "/playground/api/crawl/:id": endpoint<"/playground/api/crawl/:id">(
      (request, address) => playground.job("crawl", request, request.params.id, address),
      open,
    ),
  };
}
