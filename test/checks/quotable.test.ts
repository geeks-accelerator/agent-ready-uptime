import { describe, expect, it } from "vitest";
import { combineSnippet, headerSnippet, metaKeyLabel, metaKeys, pageMeta, parseHead, unquotableWhy } from "../../src/checks/html/head.js";
import { contentHash, hiddenShare, visibleText } from "../../src/checks/html/text.js";
import { sitemapDates } from "../../src/checks/sitemap/parse.js";

const page = (head: string, body = "<p>Hello world, this is the page's own text about polls.</p>") => `<html><head><title>T</title>${head}</head><body>${body}</body></html>`;
const meta = (html: string, header?: string | string[]) => pageMeta(html, parseHead(html), header);

describe("snippet controls (Google's robots meta spec)", () => {
  it("can't be quoted with nosnippet, none or max-snippet:0, and says where it came from", () => {
    expect(meta(page('<meta name="robots" content="nosnippet">'))).toMatchObject({ quotable: false, snippetFrom: "meta" });
    expect(meta(page('<meta name="robots" content="none">')).quotable).toBe(false);
    expect(meta(page('<meta name="googlebot" content="max-snippet:0">'))).toMatchObject({ quotable: false, snippetFrom: "googlebot" });
    expect(meta(page(""), "noindex, nosnippet")).toMatchObject({ quotable: false, snippetFrom: "header" });
    expect(meta(page(""), "googlebot: nosnippet")).toMatchObject({ quotable: false, snippetFrom: "header" });
    expect(unquotableWhy(meta(page(""), "nosnippet"))).toBe("nosnippet in the X-Robots-Tag header");
  });

  it("keeps a max-snippet limit as a number and never calls it ineligible; the stricter rule wins", () => {
    expect(meta(page('<meta name="robots" content="max-snippet:20">'))).toMatchObject({ quotable: true, snippetLimit: 20 });
    expect(meta(page('<meta name="robots" content="max-snippet:-1">'))).toMatchObject({ quotable: true, snippetLimit: -1 });
    expect(meta(page('<meta name="robots" content="max-snippet:160">'), "max-snippet: 50")).toMatchObject({ quotable: true, snippetLimit: 50, snippetFrom: "header" });
    expect(meta(page('<meta name="robots" content="max-snippet:50, nosnippet">')).quotable).toBe(false);
    expect(combineSnippet({ nosnippet: false, maxSnippet: -1, from: "meta" }, { nosnippet: false, maxSnippet: 80, from: "header" }).maxSnippet).toBe(80);
    expect(meta(page("")).snippetLimit).toBeNull();
  });

  it("ignores another bot's header scope", () => {
    expect(headerSnippet("bingbot: nosnippet").nosnippet).toBe(false);
    expect(headerSnippet(["otherbot: nosnippet", "max-snippet:30"]).maxSnippet).toBe(30);
  });

  it("counts data-nosnippet only on span, div and section, as a share of the text", () => {
    const most = page("", '<div data-nosnippet><p>A long hidden paragraph that is most of the page and stays out of snippets entirely.</p></div><p>Short.</p>');
    expect(hiddenShare(most)).toBeGreaterThan(0.5);
    expect(meta(most)).toMatchObject({ quotable: false, snippetFrom: null });
    expect(unquotableWhy(meta(most))).toMatch(/^data-nosnippet over \d+% of its text$/);
    const footer = page("", '<p>The main text of the page, which is long enough to be most of it by far.</p><footer><span data-nosnippet>© Us</span></footer>');
    expect(meta(footer).quotable).toBe(true);
    expect(hiddenShare(page("", "<p data-nosnippet>Paragraphs don't count for Google.</p>"))).toBe(0);
  });

  it("names quotable as a page tag, so losing it reads like a lost tag", () => {
    expect(metaKeys(meta(page("")))).toContain("quotable");
    expect(metaKeys(meta(page('<meta name="robots" content="nosnippet">')))).not.toContain("quotable");
    expect(metaKeyLabel("quotable")).toBe("permission to quote it in search and AI answers");
  });
});

describe("a page's content fingerprint", () => {
  it("is the same with a new date stamp, a clock or a copyright year, and changes with the text", () => {
    const a = page("", "<p>Poll results for the economy.</p><p>Updated Nov 29, 2026 at 10:04 am</p><footer>© 2025</footer>");
    const b = page("", "<p>Poll results for the economy.</p><p>Updated November 30, 2026 at 11:15 am</p><footer>© 2026</footer>");
    const c = page("", "<p>Poll results for the housing market.</p><p>Updated Nov 30, 2026</p>");
    expect(contentHash(a)).toBe(contentHash(b));
    expect(contentHash(a)).not.toBe(contentHash(c));
    expect(contentHash(a)).toMatch(/^[0-9a-f]{16}$/);
  });

  it("leaves out scripts, styles and data-nosnippet parts", () => {
    const base = page("", "<p>Same text.</p>");
    expect(contentHash(page("<style>p{}</style>", "<p>Same text.</p><script>var t = Date.now()</script><span data-nosnippet>ad 123</span>"))).toBe(contentHash(base));
    expect(visibleText(page("", "<p>One</p><svg><text>chart</text></svg>")).shown).toBe("One");
  });
});

describe("sitemap dates", () => {
  const now = Date.parse("2026-11-30T12:00:00Z");
  const entries = (n: number, lastmod: (i: number) => string | null) => Array.from({ length: n }, (_, i) => ({ lastmod: lastmod(i) }));
  it("finds dates stamped on every page at build time, and dates in the future", () => {
    expect(sitemapDates(entries(40, () => "2026-11-29T08:00:00Z"), now)).toMatchObject({ dated: 40, stamped: { day: "2026-11-29", share: 1 }, future: 0 });
    expect(sitemapDates(entries(40, (i) => (i < 38 ? "2026-11-30" : "2026-10-01")), now).stamped?.share).toBe(0.95);
    expect(sitemapDates(entries(30, (i) => (i < 3 ? "2027-03-01" : `2026-10-${String((i % 28) + 1).padStart(2, "0")}`)), now)).toMatchObject({ stamped: null, future: 3 });
  });

  it("calls nothing stamped on a real sitemap, an old shared date, or a small one", () => {
    expect(sitemapDates(entries(40, (i) => `2026-${String((i % 11) + 1).padStart(2, "0")}-15`), now).stamped).toBeNull();
    expect(sitemapDates(entries(40, () => "2026-06-01"), now).stamped).toBeNull();
    expect(sitemapDates(entries(10, () => "2026-11-30"), now).stamped).toBeNull();
    expect(sitemapDates(entries(40, () => null), now)).toMatchObject({ dated: 0, stamped: null });
  });
});
