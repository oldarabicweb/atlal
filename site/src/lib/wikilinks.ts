import { normalizeArabic } from "@atlal/shared";

export type WikiTarget = { slug: string; name: string; years: string; summary: string };
export type WikiContext = {
  resolve: (key: string) => WikiTarget | null;
  href: (slug: string) => string;
  missing: (title: string) => string;
  missingTitle: string;
  self?: string;
};
export type Mention = { slug: string; text: string; sure?: boolean };
export type Linkable = { slug: string; names: string[] };

export const WIKILINK = /\[\[([^[\]\n|]*)(?:\|([^[\]\n]*))?\]\]/g;

export function linkKey(s: string): string {
  return normalizeArabic(s ?? "");
}

const CODE = /```[\s\S]*?(?:```|$)|`[^`\n]*`/g;
const HIDDEN = /```[\s\S]*?(?:```|$)|`[^`\n]*`|\[\[[^[\]\n]*\]\]|\[[^\]\n]*\]\([^)\n]*\)|https?:\/\/\S+|www\.\S+/g;
const blank = (m: string) => "\0".repeat(m.length);

export function linkKeys(md: string): string[] {
  const out: string[] = [];
  for (const m of (md ?? "").replace(CODE, blank).matchAll(WIKILINK)) {
    const key = linkKey(m[1]);
    if (key && !out.includes(key)) out.push(key);
  }
  return out;
}

const MARKS = "[\\u064B-\\u065F\\u0670\\u0640]*";
const VARIANTS: Record<string, string> = {
  "ا": "اأإآٱ", "أ": "اأإآٱ", "إ": "اأإآٱ", "آ": "اأإآٱ", "ٱ": "اأإآٱ",
  "ه": "هة", "ة": "هة",
  "ي": "يىئی", "ى": "يىئی", "ئ": "يىئی", "ی": "يىئی",
  "و": "وؤ", "ؤ": "وؤ",
  "ك": "كک", "ک": "كک",
};
const escRe = (c: string) => c.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

function namePattern(name: string): string {
  const chars = [...name.normalize("NFC").replace(/[\u064B-\u065F\u0670\u0640]/g, "").trim()];
  return chars.map((c) => (/\s/.test(c) ? "\\s+" : VARIANTS[c] ? `[${VARIANTS[c]}]` : escRe(c))).join(MARKS);
}

const distinctive = (name: string) => !/\p{Script=Arabic}/u.test(name) || name.trim().split(/\s+/).length > 1;
const letters = (s: string) => (s.match(/[\p{L}\p{N}]/gu) ?? []).length;

function firstMatch(text: string, pattern: string): { start: number; text: string } | null {
  const re = new RegExp(`(?<![\\p{L}\\p{N}\\0])(?:[وفبلك])?(${pattern})(?![\\p{L}\\p{N}\\u064B-\\u065F])`, "iud");
  const m = re.exec(text);
  if (!m?.indices?.[1]) return null;
  const [s, e] = m.indices[1];
  return { start: s, text: text.slice(s, e) };
}

export function findMentions(md: string, entries: Linkable[], self = ""): Mention[] {
  const src = md ?? "";
  const hidden = src.replace(HIDDEN, blank);
  const linked = new Set(linkKeys(src));
  const found: (Mention & { at: number })[] = [];
  for (const e of entries) {
    if (e.slug === self) continue;
    const keys = [e.slug, ...e.names].map(linkKey).filter(Boolean);
    if (keys.some((k) => linked.has(k))) continue;
    let best: { start: number; text: string; sure: boolean } | null = null;
    for (const name of e.names) {
      if (!name || letters(name) < 4) continue;
      const m = firstMatch(hidden, namePattern(name));
      if (m && (!best || m.start < best.start)) best = { start: m.start, text: src.slice(m.start, m.start + m.text.length), sure: distinctive(name) };
    }
    if (best) found.push({ slug: e.slug, text: best.text, sure: best.sure, at: best.start });
  }
  return found.sort((a, b) => a.at - b.at).map(({ slug, text, sure }) => ({ slug, text, sure }));
}

export function linkMentions(md: string, mentions: Mention[]): string {
  let out = md ?? "";
  for (const m of mentions) {
    const hit = firstMatch(out.replace(HIDDEN, blank), escRe(m.text).replace(/\s+/g, "\\s+"));
    if (!hit) continue;
    out = `${out.slice(0, hit.start)}[[${m.slug}|${out.slice(hit.start, hit.start + hit.text.length)}]]${out.slice(hit.start + hit.text.length)}`;
  }
  return out;
}

export const OTHER_NAMES_MAX = 12;

export function parseOtherNames(text: string, main: string[]): string[] {
  const seen = new Set(main.map(linkKey).filter(Boolean));
  const out: string[] = [];
  for (const raw of (text ?? "").split(/[\r\n,،]+/)) {
    const name = raw.replace(/\s+/g, " ").trim();
    const key = linkKey(name);
    if (name.length < 2 || name.length > 120 || !key || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length === OTHER_NAMES_MAX) break;
  }
  return out;
}

export type Named = { slug: string; name_ar: string; name_latin: string; name_en?: string | null; other_names?: string | null };

export function entryNames(e: Named): string[] {
  return [e.slug, e.name_ar, e.name_latin, e.name_en ?? "", ...(e.other_names ?? "").split("\n")].map((s) => s.trim()).filter(Boolean);
}
