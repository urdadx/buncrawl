import { createFileRoute } from "@tanstack/react-router";

import { PlaygroundPage } from "@/components/playground-page";
import { linkSchema } from "@/lib/link";

export const Route = createFileRoute("/crawl")({
  validateSearch: linkSchema,
  head: () => ({ meta: [{ title: "Crawl | buncrawl playground" }] }),
  component: CrawlPage,
});

function CrawlPage() {
  return <PlaygroundPage key="crawl" kind="crawl" link={Route.useSearch()} />;
}
