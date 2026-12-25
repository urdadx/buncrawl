import { createHmac, timingSafeEqual } from "node:crypto";

import type { PlaygroundConfig } from "./config";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const SESSION_MS = 60 * 60 * 1000;
export const SESSION_HEADER = "x-playground-session";
/** The dashboard's widget names its check this; tokens made for another purpose are refused. */
export const TURNSTILE_ACTION = "playground";

export interface TurnstileResult {
  success: boolean;
  action?: string;
  hostname?: string;
}

export type VerifyToken = (token: string, secret: string) => Promise<TurnstileResult>;

const verifyWithCloudflare: VerifyToken = async (token, secret) => {
  const response = await fetch(VERIFY_URL, {
    method: "POST",
    body: new URLSearchParams({ secret, response: token }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Turnstile answered with ${response.status}`);
  return (await response.json()) as TurnstileResult;
};

/**
 * Proof that a visitor passed Turnstile, as `<expiry>.<signature>`. The signature covers the
 * visitor's address, so a session is useless from anywhere else, and the server stores nothing.
 */
export function createBotCheck(
  { secret, hostnames }: NonNullable<PlaygroundConfig["turnstile"]>,
  verify: VerifyToken = verifyWithCloudflare,
) {
  const key = createHmac("sha256", secret).update("buncrawl playground session").digest();
  const sign = (visitor: string, expiresAt: string) =>
    createHmac("sha256", key).update(`${expiresAt}|${visitor}`).digest();

  return {
    /** Checks a Turnstile token and opens a session; undefined when it is refused. */
    async open(token: unknown, visitor: string, now = Date.now()) {
      if (typeof token !== "string" || token === "" || token.length > 2048) return;
      try {
        const result = await verify(token, secret);
        if (result.success !== true || result.action !== TURNSTILE_ACTION) return;
        if (!result.hostname || !hostnames.includes(result.hostname)) return;
      } catch (error) {
        console.error("Turnstile check failed", error);
        return;
      }
      const expiresAt = now + SESSION_MS;
      const signature = sign(visitor, String(expiresAt)).toString("base64url");
      return { session: `${expiresAt}.${signature}`, expiresInMs: SESSION_MS };
    },

    isValid(request: Request, visitor: string, now = Date.now()): boolean {
      const match = /^(\d{1,16})\.([\w-]{43})$/.exec(request.headers.get(SESSION_HEADER) ?? "");
      if (!match || Number(match[1]) <= now) return false;
      const given = Buffer.from(match[2]!, "base64url");
      const expected = sign(visitor, match[1]!);
      return given.length === expected.length && timingSafeEqual(given, expected);
    },
  };
}
