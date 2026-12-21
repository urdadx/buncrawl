import { buttonVariants } from "@buncrawl/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@buncrawl/ui/components/dropdown-menu";
import { cn } from "@buncrawl/ui/lib/utils";
import { AltArrowDown, Bot, CheckCircleBold, Copy } from "@buncrawl/ui/components/icons";
import { useEffect, useState } from "react";
import { agentLogos } from "@/lib/agent-logos";
import { exaButton } from "@/lib/exa";

// Same prompts as the docs' AgentPrompts island (apps/docs/islands/AgentPrompts.tsx).
function prompt(howToRun: string): string {
  return `Install Buncrawl, the self-hosted web scraper, by following https://github.com/urdadx/buncrawl#readme.

1. Install it: \`curl -fsSL https://raw.githubusercontent.com/urdadx/buncrawl/main/install.sh | sh\`
2. Check it works: \`buncrawl --version\`
3. Scrape a page and show me the Markdown it prints: \`buncrawl example.com\`

${howToRun}

If I also want the API server, set \`BUNCRAWL_API_KEY\` to a random value of 16 or more characters and start it with \`buncrawl serve\`.`;
}

const agents = [
  {
    name: "Codex",
    logo: agentLogos.codex,
    // the Codex mark carries its own white tile, so it fills the badge
    badge: "overflow-hidden bg-white [&>svg]:size-full!",
    prompt: prompt(
      "The install and the scrape need network access; if your sandbox blocks it, ask me to allow it.",
    ),
  },
  {
    name: "Claude Code",
    logo: agentLogos.claudeCode,
    badge: "bg-white text-[#D97757] **:text-[#D97757]!",
    prompt: prompt(
      "Run the commands yourself with your shell tool, and ask me before anything that needs sudo.",
    ),
  },
  {
    name: "Cursor",
    logo: agentLogos.cursor,
    // the menu recolours everything in a hovered item; keep the mark white on its black badge
    badge: "bg-black text-white **:text-white!",
    prompt: prompt("Run the commands in the terminal from agent mode, and show me their output."),
  },
];
const otherPrompt = prompt("Run the commands in a terminal and show me their output.");

async function copyText(text: string) {
  try {
    if (navigator.clipboard?.writeText) return await navigator.clipboard.writeText(text);
  } catch {
    // fall through to the textarea copy (blocked permission, unfocused document)
  }
  const field = document.createElement("textarea");
  field.value = text;
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.append(field);
  field.select();
  document.execCommand("copy");
  field.remove();
}

function Logo({ svg, className }: { svg: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-6 shrink-0 place-items-center rounded-full [&>svg]:size-3.5!",
        className,
      )}
      // trusted, build-time SVG strings from lib/agent-logos.ts
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

export function ConnectAgent() {
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const copy = (name: string, text: string) => void copyText(text).then(() => setCopied(name));

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(buttonVariants(), exaButton.base, exaButton.white, "gap-2.5 pl-1.5 pr-3")}
      >
        <span className="flex -space-x-1.5" aria-hidden="true">
          {agents.map((a) => (
            <Logo key={a.name} svg={a.logo} className={cn(a.badge, "ring-2 ring-white")} />
          ))}
        </span>
        {copied ? (
          <span className="flex items-center gap-1.5">
            <CheckCircleBold className="size-4 text-green-ink" />
            Prompt copied
          </span>
        ) : (
          "Connect buncrawl"
        )}
        <AltArrowDown className="size-4 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" sideOffset={6} className="w-64 rounded-[6px] bg-card p-1">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="label-mono px-2 pt-2 pb-1.5 text-[11px] tracking-[0.1em] text-label">
            Copy a setup prompt for
          </DropdownMenuLabel>
          {agents.map((a) => (
            <DropdownMenuItem
              key={a.name}
              onClick={() => copy(a.name, a.prompt)}
              className="group gap-2.5 rounded-[4px] px-2 py-1.5 text-sm tracking-[-0.02em]"
            >
              <Logo
                svg={a.logo}
                className={cn(a.badge, a.badge.includes("bg-white") && "ring-1 ring-border")}
              />
              <span className="flex-1">{a.name}</span>
              <Copy className="size-3.5 text-label opacity-0 group-focus:opacity-100" />
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem
            onClick={() => copy("Other agents", otherPrompt)}
            className="group gap-2.5 rounded-[4px] px-2 py-1.5 text-sm tracking-[-0.02em]"
          >
            <span
              aria-hidden="true"
              className="grid size-6 place-items-center rounded-full bg-muted text-muted-foreground"
            >
              <Bot className="size-3.5" />
            </span>
            <span className="flex-1">Other agents</span>
            <Copy className="size-3.5 text-label opacity-0 group-focus:opacity-100" />
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
      <span className="sr-only" aria-live="polite">
        {copied ? `${copied} setup prompt copied` : ""}
      </span>
    </DropdownMenu>
  );
}
