import { createFileRoute } from "@tanstack/react-router";

import { PlaygroundPage } from "@/components/playground-page";
import { linkSchema } from "@/lib/link";

export const Route = createFileRoute("/scrape")({
  validateSearch: linkSchema,
  head: () => ({ meta: [{ title: "Scrape | buncrawl playground" }] }),
  component: ScrapePage,
});

function ScrapePage() {
  return <PlaygroundPage key="scrape" kind="scrape" link={Route.useSearch()} />;
}
