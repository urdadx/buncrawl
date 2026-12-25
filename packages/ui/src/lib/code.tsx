import type { ReactNode } from "react";

// a light theme like autosend's: rose keywords, green strings, indigo calls, stone comments
const TOKEN =
  /(^[ \t]*(?:#|\/\/).*$)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(import|from|const|await|new|return|def|if|err|nil|defer|package|func|use|let|var|using|echo)\b|\b([A-Za-z_]\w*)(?=\()/gm;
const TOKEN_CLASS = ["text-[#a8a29e]", "text-[#15803d]", "text-[#f43f5e]", "text-[#6366f1]"];

export function highlight(code: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of code.matchAll(TOKEN)) {
    const i = m.index ?? 0;
    if (i > last) out.push(code.slice(last, i));
    const kind = [1, 2, 3, 4].findIndex((g) => m[g] !== undefined);
    out.push(
      <span key={i} className={TOKEN_CLASS[kind]}>
        {m[0]}
      </span>,
    );
    last = i + m[0].length;
  }
  if (last < code.length) out.push(code.slice(last));
  return out;
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const field = document.createElement("textarea");
    field.value = text;
    field.readOnly = true;
    // 16px and pinned to the top, so iOS Safari neither zooms in on it nor scrolls to it
    field.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
    document.body.append(field);
    field.select();
    document.execCommand("copy");
    field.remove();
  }
}
