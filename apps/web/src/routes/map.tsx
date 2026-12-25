import { createFileRoute } from "@tanstack/react-router";

import { PlaygroundPage } from "@/components/playground-page";
import { linkSchema } from "@/lib/link";

export const Route = createFileRoute("/map")({
  validateSearch: linkSchema,
  head: () => ({ meta: [{ title: "Map | buncrawl playground" }] }),
  component: MapPage,
});

function MapPage() {
  return <PlaygroundPage key="map" kind="map" link={Route.useSearch()} />;
}
