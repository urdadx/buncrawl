import { ENV } from "@/env";

const SITE_KEY = ENV.VITE_TURNSTILE_SITE_KEY;
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
/** Long enough for someone to tick the box when Cloudflare wants them to. */
const TIMEOUT_MS = 120_000;

interface Turnstile {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      appearance: "interaction-only";
      theme: "light";
      callback: (token: string) => void;
      "before-interactive-callback": () => void;
      "error-callback": () => boolean;
    },
  ) => string | undefined;
  remove: (widget: string) => void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

/** Whether this dashboard was built for a server that asks for a bot check. */
export const botCheckOn = Boolean(SITE_KEY);

let script: Promise<Turnstile> | undefined;

function loadTurnstile(): Promise<Turnstile> {
  script ??= new Promise<Turnstile>((resolve, reject) => {
    const element = document.createElement("script");
    element.src = SCRIPT;
    element.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile did not load"));
    element.onerror = () => reject(new Error("Turnstile did not load"));
    document.head.append(element);
  }).catch((error: unknown) => {
    script = undefined;
    throw error;
  });
  return script;
}

/**
 * A fresh Turnstile token. Most visitors see nothing; a dialog only opens when Cloudflare wants a
 * click, and closing it calls the run off. Each token works once.
 */
export async function solveBotCheck(signal: AbortSignal): Promise<string> {
  const turnstile = await loadTurnstile();
  signal.throwIfAborted();
  const dialog = document.createElement("dialog");
  dialog.className =
    "m-auto rounded-[8px] border border-[#e5e7eb] bg-card p-5 text-foreground backdrop:bg-black/20";
  const title = document.createElement("h2");
  title.id = "bot-check-title";
  title.className = "mb-3 text-sm font-medium tracking-[-0.02em]";
  title.textContent = "Quick check before your first run";
  dialog.setAttribute("aria-labelledby", title.id);
  const box = document.createElement("div");
  dialog.append(title, box);
  document.body.append(dialog);
  let widget: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: (() => void) | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      abort = () => reject(new DOMException("Aborted", "AbortError"));
      signal.addEventListener("abort", abort, { once: true });
      timer = setTimeout(() => reject(new Error("The bot check took too long")), TIMEOUT_MS);
      dialog.addEventListener("cancel", () => reject(new Error("The bot check was closed")));
      widget = turnstile.render(box, {
        sitekey: SITE_KEY!,
        action: "playground",
        appearance: "interaction-only",
        theme: "light",
        callback: resolve,
        "before-interactive-callback": () => {
          if (!dialog.open) dialog.showModal();
        },
        "error-callback": () => {
          reject(new Error("The bot check failed"));
          return true;
        },
      });
    });
  } finally {
    clearTimeout(timer);
    if (abort) signal.removeEventListener("abort", abort);
    if (widget) turnstile.remove(widget);
    dialog.remove();
  }
}
