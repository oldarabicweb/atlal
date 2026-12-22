import iconv from "iconv-lite";
import { domainOf } from "@atlal/shared";

const CHARSET_ALIASES: Record<string, string> = {
  "windows-1256": "windows-1256",
  "cp1256": "windows-1256",
  "x-cp1256": "windows-1256",
  "arabic": "iso-8859-6",
  "iso-8859-6": "iso-8859-6",
  "iso_8859-6": "iso-8859-6",
  "iso8859-6": "iso-8859-6",
  "asmo-708": "iso-8859-6",
  "utf-8": "utf-8",
  "utf8": "utf-8",
  "iso-8859-1": "windows-1252",
  "latin1": "windows-1252",
  "windows-1252": "windows-1252",
};

export function detectCharset(buf: Buffer, contentType: string | null): string {
  const fromHeader = contentType?.match(/charset=["']?([\w-]+)/i)?.[1]?.toLowerCase();
  const head = buf.subarray(0, 4096).toString("latin1");
  const fromMeta =
    head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1]?.toLowerCase() ??
    head.match(/<meta[^>]+content=["'][^"']*charset=([\w-]+)/i)?.[1]?.toLowerCase();
  for (const c of [fromMeta, fromHeader]) {
    const known = c ? CHARSET_ALIASES[c] : undefined;
    if (known && known !== "utf-8" && hasUtf8Multibyte(buf) && looksUtf8(buf)) return "utf-8";
    if (known === "windows-1252" && looksArabicBytes(buf)) return "windows-1256";
    if (known) return known;
  }
  if (looksUtf8(buf)) return "utf-8";
  return "windows-1256";
}

function looksArabicBytes(buf: Buffer): boolean {
  const text = buf.subarray(0, 65536).toString("latin1");
  const high = text.match(/[\xC0-\xFF]/g)?.length ?? 0;
  const inRuns = (text.match(/[\xC0-\xFF]{3,}/g) ?? []).reduce((n, r) => n + r.length, 0);
  return high >= 6 && inRuns / high >= 0.6;
}

function hasUtf8Multibyte(buf: Buffer): boolean {
  return /[\xC2-\xF4][\x80-\xBF]/.test(buf.subarray(0, 65536).toString("latin1"));
}

function looksUtf8(buf: Buffer): boolean {
  let head = buf.subarray(0, 65536);
  if (buf.length > head.length) {
    let cut = head.length;
    while (cut > head.length - 4 && (head[cut - 1] & 0xc0) === 0x80) cut--;
    if (cut > 0 && head[cut - 1] >= 0xc0) cut--;
    head = head.subarray(0, cut);
  }
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(head);
    return true;
  } catch {
    return false;
  }
}

export function decodeHtml(buf: Buffer, contentType: string | null): { html: string; charset: string } {
  const charset = detectCharset(buf, contentType);
  return { html: iconv.decode(buf, charset), charset };
}

const PARKED = /coming soon|domain (name )?(is |may be )?(for sale|parked|expired|available)|buy this domain|namebright|sedoparking|sedo\.com|parkingcrew|hugedomains|godaddy\.com\/domains|under construction|page cannot be found|file or directory not found|404 not found|account (has been )?suspended|default web ?page|tes?t page for|تحت (الإنشاء|الانشاء|التطوير|الصيانة)|النطاق للبيع|الصفحة غير موجودة/i;

export function looksParked(text: string): boolean {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length < 1500 && PARKED.test(t);
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", raquo: "»", laquo: "«" };

export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&(\w+);/g, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

const clean = (s: string | undefined) => decodeEntities((s ?? "").replace(/\s+/g, " ").trim());

export const PLATFORM_HINTS: [string, RegExp][] = [
  ["vbulletin", /vbulletin|vb_|showthread\.php|forumdisplay\.php/i],
  ["phpbb", /phpbb|viewtopic\.php\?|viewforum\.php/i],
  ["ipb", /invision power board|invisionboard|ipb_|index\.php\?showtopic=/i],
  ["mybb", /mybb/i],
  ["smf", /simple machines|smf_|index\.php\?topic=/i],
  ["drupal", /drupal|\/misc\/drupal\.(js|css)|\/node\/\d+/i],
  ["joomla", /joomla|option=com_/i],
  ["wordpress", /wp-content|wordpress/i],
  ["blogger", /blogger\.com|blogspot\.com/i],
  ["maktoob-blogs", /maktoobblog\.com/i],
  ["geocities", /geocities/i],
  ["flash", /\.swf["'?]/i],
];

export type Extracted = {
  charset: string;
  title: string;
  description: string;
  keywords: string;
  arabicRatio: number;
  platforms: string[];
  outbound: string[];
};

export function extract(html: string, ownDomain: string, charset = "utf-8"): Extracted {
  const title = clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
  const meta = (name: string) =>
    clean(
      html.match(new RegExp(`<meta[^>]+name=["']${name}["'][^>]*content=["']([^"']*)`, "i"))?.[1] ??
        html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*name=["']${name}["']`, "i"))?.[1]
    );
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const arabic = text.match(/[\u0600-\u06FF]/g)?.length ?? 0;
  const platforms = PLATFORM_HINTS.filter(([, re]) => re.test(html)).map(([slug]) => slug);
  const own = domainOf(ownDomain);
  const outbound = new Set<string>();
  for (const m of html.matchAll(/href\s*=\s*["']?(https?:\/\/[^"'\s>]+)/gi)) {
    let url = m[1];
    const wb = url.match(/web\.archive\.org\/web\/\d+[a-z_]*\/(.+)$/i);
    if (wb) url = wb[1].startsWith("http") ? wb[1] : `http://${wb[1]}`;
    const d = domainOf(url);
    if (!d || d === own || d.endsWith(`.${own}`) || d.includes("archive.org") || !d.includes(".")) continue;
    outbound.add(d);
  }
  return {
    charset,
    title,
    description: meta("description"),
    keywords: meta("keywords"),
    arabicRatio: letters ? arabic / letters : 0,
    platforms,
    outbound: [...outbound],
  };
}

export function cleanTitle(title: string): string {
  return title
    .replace(/\s*[-|:]\s*(powered by )?(vbulletin|phpbb|invision|mybb|smf)[^-|]*$/i, "")
    .replace(/^(welcome to|مرحبا بكم في|مرحبا بك في)\s*/i, "")
    .trim();
}

export function hasArabic(s: string): boolean {
  return /[\u0600-\u06FF]/.test(s);
}

export function guessPlacement(platforms: string[]): { subsection: string; type: string } | null {
  if (platforms.some((p) => ["vbulletin", "phpbb", "ipb", "mybb", "smf"].includes(p))) return { subsection: "forums", type: "forum" };
  if (platforms.some((p) => ["blogger", "maktoob-blogs", "wordpress"].includes(p))) return { subsection: "blogs", type: "blog" };
  return null;
}
