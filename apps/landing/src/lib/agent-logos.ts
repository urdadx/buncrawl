// Official marks of the agents buncrawl works with, from LobeHub Icons (@lobehub/icons-static-svg, MIT).
// They are trademarks of their owners and only say which agents buncrawl works with.
// Served as data URLs for <img>, so no markup is injected and each copy keeps its gradient ids to itself.
import claudeCode from "@/assets/agents/claude-code.svg?raw";
import codex from "@/assets/agents/codex.svg?raw";
import cursor from "@/assets/agents/cursor.svg?raw";

const url = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

export const agentLogos = {
  claudeCode: url(claudeCode),
  codex: url(codex),
  // the Cursor mark is drawn in currentColor, which an <img> can't inherit: it sits white on a black badge
  cursor: url(cursor.replace('fill="currentColor"', 'fill="#fff"')),
};
