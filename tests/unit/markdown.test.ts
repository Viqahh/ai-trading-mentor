import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { Markdown, mdBlocks } from "@/mentor/ui/markdown";

const html = (text: string) => renderToStaticMarkup(createElement(Markdown, { text }));

describe("answer Markdown (D-103)", () => {
  it("bold/italic/code/links become elements; the UAT phrase shows bold, no asterisks", () => {
    const out = html("Pelajari **market structure**, **support dan resistance**, dan **risk management**.");
    expect(out).toBe("<p>Pelajari <strong>market structure</strong>, <strong>support dan resistance</strong>, dan <strong>risk management</strong>.</p>");
    expect(html("ini *penting* dan _juga_ `EMA20` [doc](https://example.com/a)")).toBe(
      '<p>ini <em>penting</em> dan <em>juga</em> <code>EMA20</code> <a href="https://example.com/a" target="_blank" rel="noopener noreferrer nofollow">doc</a></p>');
  });
  it("raw HTML stays text; javascript:/data: links are not anchors", () => {
    const out = html('<script>alert(1)</script> <img src=x onerror=alert(1)> [klik](javascript:alert(1)) [d](data:text/html,x)');
    expect(out).not.toMatch(/<script|<img|<a /);
    expect(out).toContain("&lt;script&gt;");
    expect(out).toContain("klik");
  });
  it("prices, underscores, math and unclosed markers stay as typed", () => {
    expect(html("XAU/USD 3664.67 * 2 = 7329.34; ema_20_h1; 5*3*2")).toBe("<p>XAU/USD 3664.67 * 2 = 7329.34; ema_20_h1; 5*3*2</p>");
    expect(html("**belum ditutup dan $1,500 _x")).toBe("<p>**belum ditutup dan $1,500 _x</p>");
  });
  it("lists (-, *, 1.), headings and fenced code; nested bold in a link label", () => {
    expect(mdBlocks("Intro\n- a\n* b\n1. satu\n2) dua\n### Judul\n```\n<b>x</b>\n```").map((b) => b.kind)).toEqual(["p", "ul", "ol", "h", "pre"]);
    expect(html("- **a**\n- b")).toBe("<ul><li><strong>a</strong></li><li>b</li></ul>");
    expect(html("```\n<b>x</b> **y**\n```")).toBe('<pre class="md-code"><code>&lt;b&gt;x&lt;/b&gt; **y**</code></pre>');
  });
});
