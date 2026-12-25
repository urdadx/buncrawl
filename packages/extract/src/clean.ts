import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";

import { escapeAmpersands, readAttribute, writeAttribute } from "./attributes";
import { resolveUrl } from "./url";

const ALWAYS_REMOVE = "script, style, noscript, iframe, canvas, template";
const MAIN_CONTENT_REMOVE = [
  "body > header",
  "body > footer",
  "body > aside",
  "nav",
  "menu",
  "select",
  '[role="navigation"]',
  '[role="banner"]',
  '[role="contentinfo"]',
  ".cookie-banner",
  ".cookie-consent",
  ".advertisement",
  ".recommendations",
  ".related-content",
  '[aria-label="related"]',
  // Hidden until a script shows it: GitHub's "signed in with another tab" banner, closed menus.
  "[hidden]",
  "dialog",
  '[role="search"]',
  "search",
  // Skip links ("Skip to content", "Jump to content") only make sense in a browser.
  'a[class*="skip"][href^="#"]',
  ".mw-jump-link",
  // MediaWiki's "[edit]" links; Readability also drops a heading whose only link is one.
  ".mw-editsection",
  // Icon-only heading permalinks (GitHub, Sphinx, VitePress, Docusaurus). Readability drops the
  // heading too when its wrapper holds only the heading and an empty link. Not MDN's
  // a.heading-anchor: that link wraps the heading text itself.
  'a.anchor[href^="#"]',
  "a.headerlink",
  "a.header-anchor",
  "a.hash-link",
  'a[aria-label^="Permalink"]',
  // Links to the same page in other languages, such as Wikipedia's language list.
  "a[hreflang]",
];
const MIN_READABLE_TEXT = 200;
const MIN_READABLE_RETENTION = 0.65;
const MIN_READABLE_IMPROVEMENT = 1.05;
/** A Readability extract that keeps most of the text may score a little lower and still win. */
const MIN_RETAINED_SCORE = 0.9;
/** An article Readability finds on a link-heavy page must be at least this long to replace it. */
const MIN_ARTICLE_ON_LINK_HEAVY_PAGE = 500;
const LINK_HEAVY_PAGE = 0.4;
const MIN_PROSE_RETENTION = 0.5;

export interface CleanHtmlOptions {
  baseUrl: string;
  onlyMainContent?: boolean;
  excludeSelectors?: readonly string[];
}

export function absolutizeHtmlUrls(html: string, documentUrl: string): string {
  let baseUrl = documentUrl;
  const rewriter = new HTMLRewriter();

  rewriter.on("[href]", {
    element(element) {
      const href = readAttribute(element, "href");
      if (element.tagName === "base" && href) {
        baseUrl = resolveUrl(href, documentUrl) ?? documentUrl;
      }
      rewriteUrlAttribute(element, "href", element.tagName === "base" ? documentUrl : baseUrl);
    },
  });

  for (const attribute of ["src", "action", "formaction", "poster"] as const) {
    rewriter.on(`[${attribute}]`, {
      element(element) {
        rewriteUrlAttribute(element, attribute, baseUrl);
      },
    });
  }

  rewriter.on("[srcset]", {
    element(element) {
      rewriteSrcsetAttribute(element, baseUrl);
    },
  });
  rewriter.on("[style]", {
    element(element) {
      rewriteCssAttribute(element, baseUrl);
    },
  });
  rewriter.on("style", {
    text(text) {
      text.replace(rewriteCssUrls(text.text, baseUrl));
    },
  });

  return rewriter.transform(html);
}

export function cleanHtml(html: string, options: CleanHtmlOptions): string {
  const rewriter = new HTMLRewriter().on(ALWAYS_REMOVE, {
    element(element) {
      element.remove();
    },
  });
  // A doctype after leading whitespace is otherwise converted to Markdown as text.
  rewriter.onDocument({
    doctype(doctype) {
      doctype.remove();
    },
    comments(comment) {
      comment.remove();
    },
  });

  rewriter.on("a[href]", {
    element(element) {
      rewriteUrlAttribute(element, "href", options.baseUrl);
    },
  });
  rewriter.on("img[src]", {
    element(element) {
      const source = readAttribute(element, "src");
      if (source?.startsWith("data:")) {
        element.remove();
        return;
      }
      rewriteUrlAttribute(element, "src", options.baseUrl);
    },
  });
  rewriter.on("source[src]", {
    element(element) {
      rewriteUrlAttribute(element, "src", options.baseUrl);
    },
  });
  rewriter.on("[srcset]", {
    element(element) {
      rewriteSrcsetAttribute(element, options.baseUrl);
    },
  });
  rewriter.on("[style]", {
    element(element) {
      rewriteCssAttribute(element, options.baseUrl);
    },
  });

  if (options.onlyMainContent) {
    for (const selector of MAIN_CONTENT_REMOVE) {
      rewriter.on(selector, {
        element(element) {
          element.remove();
        },
      });
    }
  }

  for (const selector of options.excludeSelectors ?? []) {
    const trimmed = selector.trim();
    if (trimmed) {
      rewriter.on(trimmed, {
        element(element) {
          element.remove();
        },
      });
    }
  }

  const cleaned = rewriter.transform(html);
  return options.onlyMainContent ? selectMainContent(cleaned) : cleaned;
}

function rewriteUrlAttribute(
  element: HTMLRewriterTypes.Element,
  attribute: string,
  baseUrl: string,
) {
  const value = readAttribute(element, attribute);
  if (!value || value.startsWith("#") || /^(?:data|javascript):/i.test(value)) return;

  try {
    writeAttribute(element, attribute, new URL(value, baseUrl).href);
  } catch {
    // Invalid document URLs are left untouched; they are content, not fetch targets.
  }
}

function rewriteSrcsetAttribute(element: HTMLRewriterTypes.Element, baseUrl: string) {
  const srcset = readAttribute(element, "srcset");
  if (!srcset) return;

  const rewritten = srcset
    .split(",")
    .map((candidate) => {
      const match = candidate.trim().match(/^(\S+)(\s+.+)?$/);
      if (!match) return candidate.trim();
      return `${resolveContentUrl(match[1]!, baseUrl)}${match[2] ?? ""}`;
    })
    .join(", ");
  writeAttribute(element, "srcset", rewritten);
}

function rewriteCssAttribute(element: HTMLRewriterTypes.Element, baseUrl: string) {
  const style = readAttribute(element, "style");
  if (style) writeAttribute(element, "style", rewriteCssUrls(style, baseUrl));
}

function rewriteCssUrls(css: string, baseUrl: string): string {
  return css.replace(/url\(\s*(["']?)(.*?)\1\s*\)/gi, (_match, quote: string, value: string) => {
    return `url(${quote}${resolveContentUrl(value.trim(), baseUrl)}${quote})`;
  });
}

function resolveContentUrl(value: string, baseUrl: string): string {
  if (!value || value.startsWith("#") || /^(?:data|javascript):/i.test(value)) return value;
  return resolveUrl(value, baseUrl) ?? value;
}

interface ContentQuality {
  score: number;
  textLength: number;
  linkDensity: number;
  semanticCoverage: number;
}

type ParsedDocument = ReturnType<typeof parseHTML>["document"];

interface ArticleElement {
  innerHTML: string;
  querySelectorAll(selector: string): Iterable<{
    getAttribute(name: string): string | null;
    setAttribute(name: string, value: string): void;
  }>;
}

interface TextElement {
  textContent: string | null;
}

function selectMainContent(cleaned: string): string {
  let document: ParsedDocument;
  try {
    ({ document } = parseHTML(cleaned));
  } catch {
    return cleaned;
  }
  // Measure first: Readability mutates the document, and parsing it once saves a full DOM build.
  const cleanedQuality = measureDocumentQuality(document);
  const readable = extractReadableContent(document);
  if (!readable) return cleaned;

  const readableQuality = measureContentQuality(readable);
  const retention = readableQuality.textLength / Math.max(1, cleanedQuality.textLength);
  const canDiscardLinkedNavigation =
    cleanedQuality.linkDensity >= 0.5 && readableQuality.linkDensity < 0.3;

  // Readability kept most of the text and dropped links: what it removed was page chrome. Scores
  // saturate on long pages, so it need not score higher than the whole page to win.
  if (
    retention >= MIN_READABLE_RETENTION &&
    readableQuality.linkDensity <= cleanedQuality.linkDensity &&
    readableQuality.score >= cleanedQuality.score * MIN_RETAINED_SCORE
  ) {
    return readable;
  }
  // A link-heavy page (a repository, a docs page with a long sidebar) whose prose Readability
  // mostly kept: the links it dropped were navigation. A listing keeps its prose in the cards
  // Readability leaves out, so it fails the prose retention check and stays whole.
  const proseRetention =
    unlinkedTextLength(readableQuality) / Math.max(1, unlinkedTextLength(cleanedQuality));
  if (
    cleanedQuality.linkDensity >= LINK_HEAVY_PAGE &&
    readableQuality.linkDensity < 0.3 &&
    readableQuality.textLength >= MIN_ARTICLE_ON_LINK_HEAVY_PAGE &&
    readableQuality.semanticCoverage >= 0.8 &&
    proseRetention >= MIN_PROSE_RETENTION
  ) {
    return readable;
  }

  if (retention < MIN_READABLE_RETENTION && !canDiscardLinkedNavigation) return cleaned;
  const improvesSemanticCoverage =
    readableQuality.semanticCoverage >= cleanedQuality.semanticCoverage + 0.05;
  return readableQuality.score >= cleanedQuality.score * MIN_READABLE_IMPROVEMENT ||
    improvesSemanticCoverage
    ? readable
    : cleaned;
}

function extractReadableContent(document: ParsedDocument): string | undefined {
  try {
    // Read before Readability mutates the document.
    const pageHeading = normalizedText(document.querySelector("h1")?.textContent);
    // Highlighters mark each code line with "line"; Markdown conversion needs it to break lines.
    const article = new Readability(document, {
      classesToPreserve: ["line"],
      serializer: (node) => serializeArticle(node as unknown as ArticleElement),
    }).parse();
    if (!article?.content || (article.textContent?.trim().length ?? 0) < MIN_READABLE_TEXT) {
      return undefined;
    }
    // The <title> often carries the site name ("Web crawler - Wikipedia"); the page's own heading
    // is the better title when the <title> contains it.
    const title = pageHeading && article.title?.includes(pageHeading) ? pageHeading : article.title;
    const heading =
      title && !/<h1(?:\s|>)/i.test(article.content) ? `<h1>${escapeHtml(title)}</h1>` : "";
    return `<article>${heading}${article.content}</article>`;
  } catch {
    return undefined;
  }
}

/** linkedom writes attribute values without escaping ampersands, so URLs are escaped beforehand. */
function serializeArticle(article: ArticleElement): string {
  for (const attribute of ["href", "src", "srcset"]) {
    for (const element of article.querySelectorAll(`[${attribute}]`)) {
      element.setAttribute(attribute, escapeAmpersands(element.getAttribute(attribute) ?? ""));
    }
  }
  return article.innerHTML;
}

function measureContentQuality(html: string): ContentQuality {
  try {
    return measureDocumentQuality(parseHTML(html).document);
  } catch {
    return { score: 0, textLength: 0, linkDensity: 0, semanticCoverage: 0 };
  }
}

function measureDocumentQuality(document: ParsedDocument): ContentQuality {
  try {
    const textLength = normalizedTextLength(
      document.body?.textContent || document.documentElement?.textContent,
    );

    const linkedText = Array.from(
      document.querySelectorAll("a") as unknown as Iterable<TextElement>,
    ).reduce((total, element) => total + normalizedTextLength(element.textContent), 0);

    const proseLength = Array.from(
      document.querySelectorAll("p, pre, blockquote, td") as unknown as Iterable<TextElement>,
    ).reduce((total, element) => total + normalizedTextLength(element.textContent), 0);

    const semanticLength = Array.from(
      document.querySelectorAll(
        "p, pre, blockquote, td, li, h1, h2, h3",
      ) as unknown as Iterable<TextElement>,
    ).reduce((total, element) => total + normalizedTextLength(element.textContent), 0);

    const headingCount = document.querySelectorAll("h1, h2, h3").length;
    const structuralCount = document.querySelectorAll("p, li, pre, blockquote, tr").length;
    const linkDensity = linkedText / Math.max(1, textLength);
    const semanticCoverage = Math.min(1, semanticLength / Math.max(1, textLength));

    const score =
      Math.min(textLength, 4_000) / 25 +
      Math.min(proseLength, 3_000) / 12 +
      Math.min(headingCount, 12) * 5 +
      Math.min(structuralCount, 40) * 2 -
      linkDensity * 80 +
      semanticCoverage * 80;

    return { score, textLength, linkDensity, semanticCoverage };
  } catch {
    return { score: 0, textLength: 0, linkDensity: 0, semanticCoverage: 0 };
  }
}

/** Characters of text outside links. */
function unlinkedTextLength(quality: ContentQuality): number {
  return quality.textLength * (1 - quality.linkDensity);
}

function normalizedText(value: string | null | undefined): string {
  return value?.replace(/\s+/g, " ").trim() ?? "";
}

function normalizedTextLength(value: string | null | undefined): number {
  return normalizedText(value).length;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    return `&#${character.charCodeAt(0)};`;
  });
}
