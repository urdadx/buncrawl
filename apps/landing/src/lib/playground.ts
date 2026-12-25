/** Where the playground (apps/web) is served, without a trailing slash. Set at build time; without it, the hero only checks the address. */
export const PLAYGROUND_URL: string | undefined =
  import.meta.env.PUBLIC_PLAYGROUND_URL ||
  (import.meta.env.DEV ? "http://localhost:3001/playground" : undefined);
