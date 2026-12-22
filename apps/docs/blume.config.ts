import { defineConfig } from "blume";
import { openapi } from "blume/reference";

export default defineConfig({
  title: "Buncrawl",
  description: "Give your AI agent structured internet data in Markdown, HTML, JSON and more.",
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
