import type { Database } from "@buncrawl/db";
import type { RendererCapabilityReport } from "@buncrawl/renderer";

import type { PlaygroundConfig } from "../playground/config";
import { artifactRoutes } from "./artifacts";
import { batchScrapeRoutes } from "./batch-scrape";
import { capabilitiesRoutes } from "./capabilities";
import { crawlRoutes } from "./crawl";
import { firecrawlRoutes } from "./firecrawl";
import { healthRoutes } from "./health";
import { mapRoutes } from "./map";
import { playgroundRoutes } from "./playground";
import { scrapeRoutes } from "./scrape";
import { trpcRoutes } from "./trpc";

export {
  artifactRoutes,
  batchScrapeRoutes,
  capabilitiesRoutes,
  crawlRoutes,
  firecrawlRoutes,
  healthRoutes,
  mapRoutes,
  playgroundRoutes,
  scrapeRoutes,
  trpcRoutes,
};

export function createRoutes(
  db: Database,
  capabilities: Promise<RendererCapabilityReport>,
  playground?: PlaygroundConfig,
) {
  const routes = {
    ...healthRoutes,
    ...capabilitiesRoutes(capabilities),
    ...trpcRoutes,
    ...scrapeRoutes(db),
    ...batchScrapeRoutes(db),
    ...mapRoutes(db),
    ...crawlRoutes(db),
    ...firecrawlRoutes(db),
    ...artifactRoutes(),
  };
  return playground ? { ...routes, ...playgroundRoutes(db, playground) } : routes;
}
