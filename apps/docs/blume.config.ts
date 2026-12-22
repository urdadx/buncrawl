import { defineConfig } from "blume";
import { openapi } from "blume/reference";

export default defineConfig({
  title: "Buncrawl",
  description: "Give your AI agent structured internet data in Markdown, HTML, JSON and more.",
  // The landing nav's mark; public/favicon.svg and apple-icon.png are picked up by name.
  // All three come from apps/landing/scripts/brand.mjs.
  logo: { image: "/logo.svg", text: "buncrawl" },
  // Served by the landing page's nginx image at buncrawl.urdadx.com/docs (apps/landing/Dockerfile).
  deployment: { site: "https://buncrawl.urdadx.com", base: "/docs" },
  // Generated from the server's contracts: `pnpm --filter server openapi` rewrites openapi.json.
  theme: {
    fonts: { display: "inter", body: "inter" },
  },
  // Pages that moved, so published links keep working.
  redirects: [{ from: "/api/migrate-from-firecrawl", to: "/sdks/migrate-from-firecrawl" }],
  reference: [openapi({ spec: "./openapi.json", route: "/reference" })],
  navigation: {
    tabs: [
      { label: "Docs", path: "/" },
      { label: "API reference", path: "/reference" },
    ],
  },
});
