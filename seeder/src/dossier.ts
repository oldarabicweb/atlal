import { domainOf, SCOPE_END_YEAR } from "@atlal/shared";
import { decodeEntities } from "./extract.ts";
import type { Capture } from "./wayback.ts";

export type Claim = { kind: "founding" | "copyright"; year: number; quote: string };

const MIN_YEAR = 1980;
const LAST_YEAR = SCOPE_END_YEAR - 1;
const QUOTE_MAX = 300;
const ABOUT_MAX = 900;

export function westernDigits(s: string): string {
  return s.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

const BLOCK = /<\/?(p|div|br|td|th|tr|li|ul|ol|table|h[1-6]|center|blockquote|section|article|header|footer|hr|dd|dt|form)\b[^>]*>/gi;

export function pageText(html: string): string[] {
  const text = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<head[\s\S]*?<\/head>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(BLOCK, "\n")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(text)
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

const COPYRIGHT = /©|\(c\)|copyright|(?:جميع\s+)?(?:ال)?حقوق(?:\s+(?:النشر|الطبع|الموقع))?\s+محفوظة/i;
const looseAlef = (w: string) => w.replace(/[اأإآ]/g, "[اأإآ]");
const FOUNDING_AR = ["تأسس", "تأسست", "تأسيس", "أسس", "أسست", "انطلق", "انطلقت", "انطلاق", "انطلاقة", "افتتح", "افتتاح"].map(looseAlef);
const FOUNDING = new RegExp(
  `(${[...FOUNDING_AR, "بدأ", "بدأت", "منذ", "founded", "established", "launched", "started", "since", "began", "est\\."].join("|")})[^\\n]{0,40}?\\b((?:19|20)\\d\\d)\\b`,
  "i"
);

const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December";
const FOUNDING_VERBS = [...FOUNDING_AR, "founded", "established", "launched"];
const FOUNDING_WIDE = new RegExp(
  `(${FOUNDING_VERBS.join("|")})[^\\n]{0,100}?(?:\\b(?:in|on)\\s+(?:(?:${MONTHS})\\s+)?|${looseAlef("عام")}\\s+|${looseAlef("العام")}\\s+|سنة\\s+)((?:19|20)\\d\\d)\\b`,
  "i"
);

function trimQuote(sentence: string, at: number): string {
  const s = sentence.replace(/[.!?؟؛،,\s]+$/u, "").trim();
  if (s.length <= QUOTE_MAX) return s;
  const from = Math.max(0, at - 100);
  return s.slice(from, from + QUOTE_MAX).trim();
}

function plausible(year: number, captureYear: number): boolean {
  return year >= MIN_YEAR && year <= Math.min(captureYear, LAST_YEAR);
}

export function findClaims(lines: string[], captureYear: number): Claim[] {
  const out: Claim[] = [];
  const seen = new Set<string>();
  const push = (c: Claim) => {
    const key = `${c.kind}|${c.year}|${c.quote}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(c);
    }
  };
  for (const raw of lines) {
    for (const sentence of westernDigits(raw).split(/(?<=[.!?؟؛])\s+/u)) {
      const c = COPYRIGHT.exec(sentence);
      if (c) {
        const after = sentence.slice(c.index, c.index + c[0].length + 40);
        const y = after.match(/\b((?:19|20)\d\d)\b/);
        if (y && plausible(Number(y[1]), captureYear)) push({ kind: "copyright", year: Number(y[1]), quote: trimQuote(sentence, c.index) });
      }
      const f = FOUNDING.exec(sentence) ?? FOUNDING_WIDE.exec(sentence);
      if (f && plausible(Number(f[2]), captureYear)) push({ kind: "founding", year: Number(f[2]), quote: trimQuote(sentence, f.index) });
    }
  }
  return out;
}

const STRONG = /(^|[-_./?=&])(about(-?us|_us)?|who-?we-?are|whoweare|nabza|nabtha)([-_.?&]|$)|من[-_ ]نحن|نبذة|عن[-_ ]الموقع|عن[-_ ]المنتدى|تعريف/i;
const WEAK = /(^|[-_./?=&])(history|intro|profile)([-_.?&]|$)/i;
const SEARCH = /(^|\/)search(\.\w+)?(\/|\?|$)|[?&](keywords|query|search|s)=/i;
const NOT_PAGE = /\.(gif|jpe?g|png|bmp|ico|css|js|swf|pdf|zip|rar|exe)(\?|$)/i;

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function lastPart(original: string): string {
  const rest = original.replace(/^https?:\/\/[^/]+/i, "");
  const [path, query = ""] = rest.split("?", 2);
  const seg = path.split("/").filter(Boolean).pop() ?? "";
  return safeDecode(`${seg}?${query}`);
}

export function aboutCandidates(caps: Capture[], max = 3): Capture[] {
  const strong = new Map<string, Capture>();
  const weak = new Map<string, Capture>();
  for (const c of caps) {
    if (c.year > LAST_YEAR) continue;
    const part = lastPart(c.original);
    if (NOT_PAGE.test(part) || SEARCH.test(safeDecode(c.original.replace(/^https?:\/\/[^/]+/i, "")))) continue;
    const bucket = STRONG.test(part) ? strong : WEAK.test(part.split("?", 1)[0]) ? weak : null;
    if (!bucket) continue;
    const key = c.original.toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/:80(?=\/|$)/, "").replace(/\/$/, "");
    const prev = bucket.get(key);
    if (!prev || c.timestamp < prev.timestamp) bucket.set(key, c);
  }
  const pick = strong.size ? strong : weak;
  return [...pick.values()].sort((a, b) => a.timestamp.localeCompare(b.timestamp)).slice(0, strong.size ? max : Math.min(max, 2));
}

export function aboutQuote(lines: string[]): string {
  const picked: string[] = [];
  let size = 0;
  for (const line of lines) {
    const letters = line.match(/\p{L}/gu)?.length ?? 0;
    const separators = line.match(/[|·•»«]/g)?.length ?? 0;
    if (letters < 40 || separators > 1) continue;
    const add = (picked.length ? 1 : 0) + line.length;
    if (size + add > ABOUT_MAX) break;
    picked.push(line);
    size += add;
  }
  return picked.join("\n");
}

export function sitelinksOf(json: unknown, qid: string): { ar?: string; en?: string } {
  const entities = (json as { entities?: Record<string, { sitelinks?: Record<string, { title?: string }> }> })?.entities;
  if (!entities) return {};
  const ent = entities[qid] ?? Object.values(entities)[0];
  const out: { ar?: string; en?: string } = {};
  const ar = ent?.sitelinks?.arwiki?.title;
  const en = ent?.sitelinks?.enwiki?.title;
  if (ar) out.ar = ar;
  if (en) out.en = en;
  return out;
}

const WIKI_HOSTS = /(^|\.)(wikipedia|wikimedia|wikidata|mediawiki|wikimediafoundation|wikiquote|wikisource)\.org$/;

export function cleanReferences(links: string[], max = 12): string[] {
  const out: string[] = [];
  for (const raw of links) {
    const url = raw.startsWith("//") ? `https:${raw}` : raw;
    if (!/^https?:\/\//i.test(url)) continue;
    const host = domainOf(url);
    if (!host || WIKI_HOSTS.test(host)) continue;
    if (host === "web.archive.org" && !/\/web\/\d{4,14}[a-z_]*\//.test(url)) continue;
    if (!out.includes(url)) out.push(url);
    if (out.length >= max) break;
  }
  return out;
}

export function draftYears(caps: Capture[]): { start_year: number | null; end_year: null; status: "unknown" } {
  const years = caps.map((c) => c.year).filter((y) => Number.isInteger(y));
  return { start_year: years.length ? Math.min(...years) : null, end_year: null, status: "unknown" };
}
