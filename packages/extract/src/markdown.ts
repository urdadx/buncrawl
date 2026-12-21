import { NodeHtmlMarkdown } from "node-html-markdown";

// node-html-markdown converts roughly 2.7x faster than turndown on real pages and turns layout
// tables into Markdown instead of passing them through as raw HTML.
const converter = new NodeHtmlMarkdown(
  {
    bulletMarker: "-",
    // Nested lists need at least the parent marker's width ("1. " is 3) to stay nested.
    indent: "    ",
    codeBlockStyle: "fenced",
    emDelimiter: "_",
    strongDelimiter: "**",
    useInlineLinks: true,
    ignore: ["script", "style", "noscript", "iframe", "svg", "canvas", "template"],
  },
  {
    // A fence must be longer than any backtick run inside the code, or the block ends early.
    pre: ({ node }) => {
      const code = codeText(node as unknown as PreNode).replace(/\n$/, "");
      const longestFence = Math.max(
        0,
        ...[...code.matchAll(/`+/g)].map((match) => match[0].length),
      );
      const fence = "`".repeat(Math.max(3, longestFence + 1));
      return {
        content: code,
        prefix: `${fence}\n`,
        postfix: `\n${fence}`,
        recurse: false,
        noEscape: true,
        preserveWhitespace: true,
        surroundingNewlines: 2,
      };
    },
  },
);

interface PreNode {
  textContent?: string | null;
  querySelectorAll(selector: string): ArrayLike<{ textContent?: string | null }>;
}

/**
 * Highlighters such as Shiki put each code line in its own `.line` element with no newline between
 * them, relying on CSS to break lines; without this, every line of the block runs together.
 */
function codeText(node: PreNode): string {
  const text = node.textContent ?? "";
  if (text.includes("\n")) return text;
  const lines = node.querySelectorAll(".line");
  if (lines.length < 2) return text;
  return Array.from(lines, (line) => line.textContent ?? "").join("\n");
}

export function htmlToMarkdown(html: string): string {
  // A doctype is not content; it leaks as text when whitespace precedes it.
  return normalizeMarkdown(converter.translate(html.replace(/^\s*<!doctype[^>]*>/i, "")));
}

function normalizeMarkdown(markdown: string): string {
  return (
    markdown
      .replace(/\r\n?/g, "\n")
      .replace(/ /g, " ")
      .replace(/^(\s*[-+*]) {2,}/gm, "$1 ")
      // A link with no text, such as a heading's permalink icon once the icon is gone, shows nothing.
      .replace(/(?<![!\]\\])\[\]\([^()\s]*(?:\s+"[^"]*")?\)/g, "")
      .replace(/^[ \t]+$/gm, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}
