import { describe, expect, test } from "bun:test";

import { absolutizeHtmlUrls, cleanHtml } from "../src/clean";
import { extractDocument } from "../src/extract";
import { extractLinks } from "../src/links";
import { htmlToMarkdown } from "../src/markdown";
import { extractMetadata } from "../src/metadata";

const PAGE = `<!doctype html><html lang="en"><head>
<title>Example Article</title><meta name="description" content="A useful article">
<meta property="og:image" content="/cover.jpg"><link rel="canonical" href="/article">
<link rel="icon" href="/favicon.ico"><base href="https://cdn.example.com/docs/">
<style>.hidden { display: none }</style></head><body>
<header>Site header</header><nav><a href="/home">Home</a></nav><main><article>
<h1>Example Article</h1><p>Hello <strong>world</strong> &amp; Bun.</p>
<p><a href="guide">Read the guide</a></p><img src="/image.png" alt="Example image">
</article></main><aside>Related content</aside><script>window.secret = true</script>
<footer>Site footer</footer></body></html>`;

describe("cleanHtml", () => {
  test("removes executable content and rewrites URLs", () => {
    const cleaned = cleanHtml(PAGE, { baseUrl: "https://example.com/page" });
    expect(cleaned).not.toContain("window.secret");
    expect(cleaned).not.toContain("display: none");
    expect(cleaned).toContain('href="https://example.com/home"');
    expect(cleaned).toContain('src="https://example.com/image.png"');
  });

  test("supports main-content and caller exclusions", () => {
    const cleaned = cleanHtml(`${PAGE}<div class="remove">Drop</div>`, {
      baseUrl: "https://example.com/page",
      onlyMainContent: true,
      excludeSelectors: [".remove"],
    });
    expect(cleaned).not.toContain("Site header");
    expect(cleaned).not.toContain("Site footer");
    expect(cleaned).not.toContain("Drop");
    expect(cleaned).toContain("Example Article");
  });
});

describe("metadata and links", () => {
  test("extracts and resolves common metadata", () => {
    expect(extractMetadata(PAGE, "https://example.com/page")).toEqual({
      title: "Example Article",
      description: "A useful article",
      language: "en",
      canonicalUrl: "https://example.com/article",
      favicon: "https://example.com/favicon.ico",
      ogImage: "https://example.com/cover.jpg",
    });
  });

  test("honors base href, removes fragments, and deduplicates links", () => {
    const links = extractLinks(
      '<base href="/docs/"><a href="guide#one">One</a><a href="guide#two">Two</a><a href="#top">Top</a><a href="mailto:test@example.com">Mail</a>',
      "https://example.com/page",
    );
    expect(links).toEqual(["https://example.com/docs/guide", "mailto:test@example.com"]);
  });
});

describe("character references", () => {
  const baseUrl = "https://a.example/";

  test.each([
    ["/v?id=1&amp;how=up", "https://a.example/v?id=1&how=up"],
    ["/v?id=1&#38;how=up", "https://a.example/v?id=1&how=up"],
    ["/v?id=1&#x26;how=up", "https://a.example/v?id=1&how=up"],
    ["/v?a=1&b=2", "https://a.example/v?a=1&b=2"],
    // A legacy reference without a semicolon stays literal before "=" or a letter.
    ["/v?a=1&copy=2", "https://a.example/v?a=1&copy=2"],
    // Decoded once only.
    ["/v?q=&amp;amp;", "https://a.example/v?q=&amp;"],
  ])("resolves the link %s", (href, expected) => {
    expect(extractLinks(`<a href="${href}">x</a>`, baseUrl)).toEqual([expected]);
  });

  test("decodes references in base href and link schemes", () => {
    expect(
      extractLinks(
        '<base href="&#47;docs/"><a href="guide">x</a><a href="&#106;avascript:run()">y</a>',
        baseUrl,
      ),
    ).toEqual(["https://a.example/docs/guide"]);
  });

  test("decodes metadata values", () => {
    expect(
      extractMetadata(
        `<meta name="description" content="Salt &amp; pepper &#8212; it&#x27;s &quot;fine&quot;">
        <meta property="og:image" content="/i?w=1&amp;h=2">
        <link rel="canonical" href="/p?a=1&amp;copy=2"><link rel="icon" href="/f?a=1&copy=2">`,
        baseUrl,
      ),
    ).toEqual({
      description: 'Salt & pepper — it\'s "fine"',
      ogImage: "https://a.example/i?w=1&h=2",
      canonicalUrl: "https://a.example/p?a=1&copy=2",
      favicon: "https://a.example/f?a=1&copy=2",
    });
  });

  test.each([
    ["Salt &amp; pepper &#8212; it&#x27;s", "Salt & pepper — it's"],
    ["AT&T Q&A", "AT&T Q&A"],
    ["Using &amp;lt;b&amp;gt;", "Using &lt;b&gt;"],
  ])("decodes the title %s", (title, expected) => {
    expect(extractMetadata(`<title>${title}</title>`, baseUrl).title).toBe(expected);
  });

  test("writes rewritten URLs back as valid HTML without double encoding", () => {
    const html =
      '<a href="/v?a=1&amp;b=2">x</a><a href="/v?a=1&copy=2">y</a><img src="/i?q=&amp;copy;" srcset="/s?w=1&amp;h=2 1x, /l?w=2&#38;h=4 2x"><p style="background: url(&quot;/bg?a=1&amp;b=2&quot;)">z</p>';
    const expected =
      '<a href="https://a.example/v?a=1&amp;b=2">x</a><a href="https://a.example/v?a=1&amp;copy=2">y</a><img src="https://a.example/i?q=&amp;copy;" srcset="https://a.example/s?w=1&amp;h=2 1x, https://a.example/l?w=2&amp;h=4 2x"><p style="background: url(&quot;https://a.example/bg?a=1&amp;b=2&quot;)">z</p>';
    for (const rewrite of [
      (input: string) => absolutizeHtmlUrls(input, baseUrl),
      (input: string) => cleanHtml(input, { baseUrl }),
    ]) {
      expect(rewrite(html)).toBe(expected);
      expect(rewrite(expected)).toBe(expected);
    }
  });

  test("keeps query strings intact through main-content extraction and Markdown", () => {
    const cleaned = cleanHtml(
      `<html><body><article><h1>Title</h1><p>${"Some long prose here. ".repeat(40)}<a href="/v?a=1&amp;copy=2">x</a></p></article></body></html>`,
      { baseUrl, onlyMainContent: true },
    );
    // The wrapper shows that Readability's serialized output was used.
    expect(cleaned).toContain("readability-page-1");
    expect(cleaned).toContain('href="https://a.example/v?a=1&amp;copy=2"');
    expect(htmlToMarkdown(cleaned)).toContain("[x](https://a.example/v?a=1&copy=2)");
  });
});

describe("extractDocument", () => {
  test("returns the complete extraction result", () => {
    const result = extractDocument(PAGE, {
      baseUrl: "https://example.com/page",
      onlyMainContent: true,
    });
    expect(result.metadata.title).toBe("Example Article");
    expect(result.markdown).toContain("# Example Article");
    expect(result.links).toContain("https://cdn.example.com/home");
    expect(result.html).not.toContain("window.secret");
  });
});
