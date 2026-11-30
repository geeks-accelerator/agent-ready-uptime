import { createHash } from "node:crypto";
import { Parser } from "htmlparser2";

/** Elements whose text a reader never sees. */
const SKIP = new Set(["script", "style", "noscript", "template", "svg", "head"]);
/** Google honours `data-nosnippet` only on these. */
const NOSNIPPET_TAGS = new Set(["span", "div", "section"]);
/** The most HTML read for text (a page's text is near its top; the rest costs time). */
const MAX_HTML = 2 * 1024 * 1024;

/**
 * A page's visible text, split into what Google may quote and what `data-nosnippet` keeps out.
 * Whitespace is collapsed; scripts, styles and inline SVG are left out. Linear, one parse.
 */
export function visibleText(html: string): { shown: string; hidden: string } {
  const shown: string[] = [];
  const hidden: string[] = [];
  // One entry per open element: does it start a skipped or a nosnippet part?
  const stack: Array<{ skip: boolean; hide: boolean }> = [];
  let skipDepth = 0;
  let hideDepth = 0;
  const parser = new Parser(
    {
      onopentag(name, attrs) {
        const skip = SKIP.has(name);
        const hide = NOSNIPPET_TAGS.has(name) && "data-nosnippet" in attrs;
        stack.push({ skip, hide });
        if (skip) skipDepth++;
        if (hide) hideDepth++;
      },
      onclosetag() {
        const top = stack.pop();
        if (top?.skip) skipDepth--;
        if (top?.hide) hideDepth--;
      },
      ontext(text) {
        if (skipDepth > 0) return;
        (hideDepth > 0 ? hidden : shown).push(text);
      },
    },
    { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true },
  );
  parser.write(html.length > MAX_HTML ? html.slice(0, MAX_HTML) : html);
  parser.end();
  const tidy = (parts: string[]) => parts.join(" ").replace(/\s+/g, " ").trim();
  return { shown: tidy(shown), hidden: tidy(hidden) };
}

/** The share of a page's text inside `data-nosnippet` (span, div, section): 0 when there's none. */
export function hiddenShare(html: string): number {
  if (!html.includes("data-nosnippet")) return 0;
  const { shown, hidden } = visibleText(html);
  const total = shown.length + hidden.length;
  return total === 0 ? 0 : Math.round((hidden.length / total) * 1000) / 1000;
}

/**
 * Dates and times as pages print them ("2026-11-30", "Nov 30, 2026", "30 November 2026", "12:04 pm",
 * "3 hours ago", "© 2026"), so a "last updated" stamp, a clock or a copyright year isn't a change.
 * Bounded patterns only: no nested repetition.
 */
const DATE_LIKE = [
  /\b\d{4}-\d{2}-\d{2}(?:[t ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:z|[+-]\d{2}:?\d{2})?)?\b/gi,
  /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g,
  /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]{0,6}\.? \d{1,2}(?:st|nd|rd|th)?,? \d{4}\b/gi,
  /\b\d{1,2}(?:st|nd|rd|th)? (?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]{0,6}\.?,? \d{4}\b/gi,
  /\b(?:mon|tue|wed|thu|fri|sat|sun)[a-z]{0,6},? /gi,
  /\b\d{1,2}:\d{2}(?::\d{2})?(?: ?[ap]\.?m\.?)?\b/gi,
  /\b\d{1,3} (?:second|minute|hour|day|week|month|year)s? ago\b/gi,
  /(?:©|&copy;|\(c\)|copyright) ?\d{4}(?: ?[-–] ?\d{4})?/gi,
];

/**
 * A fingerprint of what a page says: a 16-character sha256 prefix of its quotable text, whitespace
 * collapsed, case folded, dates and times taken out. The same page with a new date stamp hashes the
 * same; a changed sentence doesn't. Only the hash is ever kept, never the text.
 */
export function contentHash(html: string): string {
  let text = visibleText(html).shown.toLowerCase();
  for (const re of DATE_LIKE) text = text.replace(re, " ");
  return createHash("sha256").update(text.replace(/\s+/g, " ").trim()).digest("hex").slice(0, 16);
}
