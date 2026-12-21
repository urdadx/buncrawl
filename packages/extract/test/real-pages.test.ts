import { describe, expect, test } from "bun:test";

import { extractDocument } from "../src/extract";
import { htmlToMarkdown } from "../src/markdown";

// Saved from live pages (December 2026) with scripts, styles, SVG and bulky attributes stripped.
const fixture = (name: string) => Bun.file(new URL(`fixtures/${name}`, import.meta.url)).text();

async function markdownOf(name: string, baseUrl: string, onlyMainContent = true) {
  return extractDocument(await fixture(name), { baseUrl, onlyMainContent }).markdown;
}

describe("main content of real pages", () => {
  const wikipedia = "https://en.wikipedia.org/wiki/Web_crawler";
  const github = "https://github.com/urdadx/buncrawl";

  test("Wikipedia starts at the article, without the language list or site chrome", async () => {
    const markdown = await markdownOf("wikipedia-web-crawler.html", wikipedia);
    expect(markdown.startsWith("# Web crawler\n")).toBe(true);
    for (const chrome of ["Jump to content", "49 languages", "Afrikaans", "Main menu", "[edit]"]) {
      expect(markdown).not.toContain(chrome);
    }
    // Section headings sit in wrappers next to an edit link and must survive Readability.
    for (const heading of ["## Overview", "## Crawling policy", "### Selection policy"]) {
      expect(markdown).toContain(heading);
    }
  });

  test("GitHub starts at the README, without the doctype, banners or repository navigation", async () => {
    const markdown = await markdownOf("github-repository.html", github);
    expect(markdown).not.toContain("DOCTYPE");
    expect(markdown.startsWith("# ")).toBe(true);
    for (const chrome of [
      "Skip to content",
      "You signed in with another tab",
      "Repository navigation",
      "You must be signed in",
      "View all files",
    ]) {
      expect(markdown).not.toContain(chrome);
    }
    expect(markdown).toContain("Give your AI agent structured internet data");
    expect(markdown).toContain("## Install");
    expect(markdown).toContain("buncrawl crawl example.com --limit 50 --out pages");
    // Heading permalinks lose their icon and would print as empty links.
    expect(markdown).not.toContain("[](");
  });

  test("--full-page output keeps the page chrome", async () => {
    const wiki = await markdownOf("wikipedia-web-crawler.html", wikipedia, false);
    expect(wiki).toContain("Jump to content");
    expect(wiki).toContain("Afrikaans");
    const repo = await markdownOf("github-repository.html", github, false);
    expect(repo).toContain("Repository navigation");
    expect(repo).not.toContain("DOCTYPE");
  });

  test("Tailwind's installation guide keeps every step and code line", async () => {
    const markdown = await markdownOf(
      "tailwind-installation.html",
      "https://tailwindcss.com/docs/installation",
    );
    for (const step of [
      "Create your project",
      "Install Tailwind CSS",
      "Configure the Vite plugin",
      "Import Tailwind CSS",
      "Start your build process",
      "Start using Tailwind in your HTML",
    ]) {
      expect(markdown).toContain(step);
    }
    expect(markdown).toContain("npm create vite@latest my-project\ncd my-project");
    expect(markdown).toContain("import { defineConfig } from 'vite'\nimport tailwindcss");
  });
});

describe("heading permalinks", () => {
  test("keeps headings whose text is the permalink, as on MDN", () => {
    const paragraph = `<p>${"Calls a function on every element of the array. ".repeat(8)}</p>`;
    const html = `<html><body><main><article><h1>Array.prototype.map()</h1>${paragraph}<h2 id="syntax" class="heading"><a class="heading-anchor" href="#syntax">Syntax</a></h2>${paragraph}<h2 id="examples"><a class="heading-anchor" href="#examples">Examples</a></h2>${paragraph}</article></main></body></html>`;
    const { markdown } = extractDocument(html, {
      baseUrl: "https://developer.mozilla.org/",
      onlyMainContent: true,
    });
    expect(markdown).toContain("Syntax");
    expect(markdown).toContain("Examples");
    expect(markdown).toMatch(/^## .*Syntax/m);
  });

  test("drops icon-only permalinks such as Sphinx's pilcrow", () => {
    const paragraph = `<p>${"The event loop runs asynchronous tasks and callbacks. ".repeat(8)}</p>`;
    const html = `<html><body><main><article><h1>asyncio</h1>${paragraph}<h2>Event loop<a class="headerlink" href="#event-loop" title="Link to this heading">¶</a></h2>${paragraph}</article></main></body></html>`;
    const { markdown } = extractDocument(html, {
      baseUrl: "https://docs.python.org/",
      onlyMainContent: true,
    });
    expect(markdown).toContain("## Event loop\n");
    expect(markdown).not.toContain("¶");
  });
});

describe("Markdown conversion edge cases", () => {
  test("drops a doctype that follows whitespace", () => {
    expect(htmlToMarkdown("\n  <!DOCTYPE html>\n<html><body><p>Text</p></body></html>")).toBe(
      "Text",
    );
  });

  test("breaks highlighted code into one line per .line element", () => {
    const html =
      '<pre><code><span class="line"><span>const a = 1;</span></span><span class="line"><span>const b = 2;</span></span></code></pre>';
    expect(htmlToMarkdown(html)).toBe("```\nconst a = 1;\nconst b = 2;\n```");
  });

  test("keeps newlines that highlighted code already has", () => {
    const html = '<pre><code><span class="line">a</span>\n<span class="line">b</span></code></pre>';
    expect(htmlToMarkdown(html)).toBe("```\na\nb\n```");
  });

  test("removes links with no text but keeps image links", () => {
    expect(htmlToMarkdown('<h2>Install</h2><a href="#install"></a><p>Run it.</p>')).toBe(
      "## Install\n\nRun it.",
    );
    expect(htmlToMarkdown('<a href="/home"><img src="/logo.png" alt="Logo"></a>')).toBe(
      "[![Logo](/logo.png)](/home)",
    );
  });
});
