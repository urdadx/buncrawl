import { createFileRoute } from "@tanstack/react-router";

import { PlaygroundPage } from "@/components/playground-page";
import { linkSchema } from "@/lib/link";

export const Route = createFileRoute("/branding")({
  validateSearch: linkSchema,
  head: () => ({ meta: [{ title: "Branding | buncrawl playground" }] }),
  component: BrandingPage,
});

function BrandingPage() {
  return <PlaygroundPage key="branding" kind="branding" link={Route.useSearch()} />;
}
