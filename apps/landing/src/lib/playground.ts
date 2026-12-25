/**
 * Where the playground (apps/web) is served, without a trailing slash: next to this page unless
 * PUBLIC_PLAYGROUND_URL says otherwise at build time.
 */
export const PLAYGROUND_URL: string =
  import.meta.env.PUBLIC_PLAYGROUND_URL ||
  (import.meta.env.DEV ? "http://localhost:3001/playground" : "/playground");
