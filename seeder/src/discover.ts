import { domainOf, SCOPE_END_YEAR } from "@atlal/shared";
import { pageText } from "./dossier.ts";
import { cleanTitle, decodeEntities, extract, guessPlacement, hasArabic, looksParked } from "./extract.ts";
import type { Capture } from "./wayback.ts";

export type Link = { url: string; text: string };
export type Page = { url: string; timestamp: string };
export type Check = { first: number | null; years: number; arabic: number; title: string; parked: boolean };

function unwrap(raw: string, base: string): string | null {
  let href = raw.trim();
  const archived = href.match(/^(?:https?:\/\/web\.archive\.org)?\/web\/\d+[a-z_]*\/(.+)$/i);
  if (archived) href = /^https?:/i.test(archived[1]) ? archived[1] : `http://${archived[1]}`;
  try {
    let u = new URL(href, base);
    for (const v of u.searchParams.values()) {
      if (/^https?:\/\/[^/]+\.[^/]+/i.test(v)) {
        u = new URL(v);
        break;
      }
    }
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) return null;
    if (u.port === "80") u.port = "";
    u.hash = "";
    return u.toString().replace(/^(https?:\/\/[^/]+):80(?=\/|$)/, "$1");
  } catch {
    return null;
  }
}

export function linksOf(html: string, base: string): Link[] {
  const out: Link[] = [];
  for (const m of html.matchAll(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = decodeEntities(m[1] ?? m[2] ?? m[3] ?? "");
    if (!href || href.startsWith("#") || /^(javascript|mailto|ftp|news|irc):/i.test(href.trim())) continue;
    const url = unwrap(href, base);
    if (!url) continue;
    const words = decodeEntities(m[4].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    const alt = decodeEntities(m[4].match(/\balt\s*=\s*["']([^"']+)/i)?.[1] ?? "").trim();
    out.push({ url, text: (words || alt).slice(0, 120) });
  }
  return out;
}

const inside = (host: string, own: string) => host === own || host.endsWith(`.${own}`);
const pathOf = (url: string) => url.replace(/^https?:\/\/[^/]+/i, "");
const PAGE_WORDS = /(^|[\/_.?=&-])(web_?)?(links?\d*|sites?|arbsites|friends|dalil|daleel|dir|directory|related|personalsites|blogroll|resources)([\/_.?=&-]|$)/i;
const TEXT_WORDS = /دليل\s*(ال)?مواقع|مواقع\s*(صديقة|عربية|إسلامية|اسلامية|أخرى|اخرى|شخصية|مفيدة|متخصصة|مختارة)|(أفضل|افضل|نخبة|عيون|فهرس)\s*(ال)?(مواقع|مدونات)|(روابط|وصلات)|links|web directory/i;
const NOT_LINKS = /linkto|links?toyou|tell|recommend|mailto|addlink|add_url|\/ads?\/|\.(gif|jpe?g|png|bmp|ico|css|js|swf|pdf|zip|rar|exe|xml|rss)(\?|$)/i;

export function linkPages(links: Link[], own: string, from?: string): string[] {
  const out = new Set<string>();
  const script = from && /\?/.test(from) ? from.split("?")[0] : null;
  for (const { url, text } of links) {
    if (!inside(domainOf(url), own) || url === from) continue;
    const path = pathOf(url);
    if (NOT_LINKS.test(path)) continue;
    if (PAGE_WORDS.test(path) || TEXT_WORDS.test(text) || (script && url.split("?")[0] === script)) out.add(url);
  }
  return [...out];
}

const GLOBAL = [
  "google.com", "googleapis.com", "gstatic.com", "googlesyndication.com", "doubleclick.net", "yahoo.com", "msn.com", "live.com", "hotmail.com", "bing.com", "altavista.com", "lycos.com", "excite.com", "microsoft.com",
  "netscape.com", "mozilla.org", "mozilla.com", "adobe.com", "macromedia.com", "apple.com", "real.com", "winamp.com", "winzip.com", "download.com", "tucows.com", "cnet.com", "zdnet.com", "amazon.com", "ebay.com", "paypal.com",
  "facebook.com", "twitter.com", "youtube.com", "flickr.com", "linkedin.com", "instagram.com", "vimeo.com", "digg.com", "delicious.com", "del.icio.us", "technorati.com", "stumbleupon.com", "reddit.com", "tumblr.com", "issuu.com", "disqus.com", "feedburner.com", "addthis.com", "sharethis.com", "gravatar.com", "photobucket.com", "imageshack.us",
  "w3.org", "wikipedia.org", "wikimedia.org", "wikimapia.org", "archive.org", "creativecommons.org", "gnu.org", "fsf.org", "sourceforge.net", "github.com", "php.net", "mysql.com", "apache.org", "drupal.org", "joomla.org", "wordpress.org", "phpnuke.org", "postnuke.com", "dokuwiki.org", "phpbb.com", "vbulletin.com", "invisionboard.com", "invisionpower.com", "simplemachines.org", "unicode.org", "linux.com", "linux.org", "debian.org", "ubuntu.com", "redhat.com", "kde.org", "gnome.org",
  "statcounter.com", "sitemeter.com", "extreme-dm.com", "hitbox.com", "webstats4u.com", "nedstat.com", "nedstatbasic.net", "histats.com", "feedjit.com", "alexa.com", "linkexchange.com", "bfast.com", "tabnet.com", "clickbank.net", "topsitelists.com", "cnn.com", "nytimes.com", "washingtonpost.com", "reuters.com", "symantec.com", "mcafee.com", "bitdefender.com", "trendmicro.com",
];
const HOSTS = new Set(["blogspot.com", "blogger.com", "wordpress.com", "blogspirit.com", "livejournal.com", "typepad.com", "geocities.com", "tripod.com", "angelfire.com", "go.to", "8m.com", "8k.com", "maktoobblog.com", "katib.org", "jeeran.com", "khayma.com", "spaces.live.com"]);
const HOSTED = [...HOSTS].filter((h) => h !== "spaces.live.com");

export function isNoise(domain: string): boolean {
  if (!/^[a-z0-9.-]+\.[a-z][a-z0-9-]+$/i.test(domain)) return true;
  if (HOSTS.has(domain) && !["maktoobblog.com", "katib.org", "jeeran.com", "khayma.com"].includes(domain)) return true;
  if (/^(ads?\d*|adserver|banners?|stats?|counter|images?|img|static|cdn|mail|webmail|ldap)\./.test(domain)) return true;
  return GLOBAL.some((g) => inside(domain, g));
}

export function partOf(domain: string, known: Iterable<string>): boolean {
  if (HOSTED.some((h) => domain.endsWith(`.${h}`))) return false;
  for (const k of known) if (domain !== k && inside(domain, k)) return true;
  return false;
}

const nameWorth = (s: string) => (hasArabic(s) ? 2 : /\p{L}{3}/u.test(s) && !/^(https?:|www\.)/i.test(s) ? 1 : 0);

export function betterName(a: string, b: string): string {
  return nameWorth(b) > nameWorth(a) ? b : a;
}

export function outside(links: Link[], own: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const { url, text } of links) {
    const d = domainOf(url);
    if (inside(d, own) || isNoise(d)) continue;
    out.set(d, betterName(out.get(d) ?? "", text));
  }
  return out;
}

export async function crawl(own: string, start: Page[], read: (p: Page) => Promise<string | null>, max: number): Promise<{ found: Map<string, string>; pages: number }> {
  const queue = [...start];
  const keyOf = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  const seen = new Set(start.map((p) => keyOf(p.url)));
  const found = new Map<string, string>();
  const homes = start.length;
  let turn = 0;
  let pages = 0;
  while (queue.length > 0 && turn < max) {
    const p = queue.shift()!;
    const html = await read(p);
    turn++;
    if (!html) continue;
    pages++;
    const links = linksOf(html, p.url);
    for (const [d, name] of outside(links, own)) found.set(d, betterName(found.get(d) ?? "", name));
    for (const url of linkPages(links, own, turn > homes ? p.url : undefined)) {
      const key = keyOf(url);
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push({ url, timestamp: p.timestamp });
    }
  }
  return { found, pages };
}

export type Verdict = "keep" | "no captures" | "too new" | "parked" | "not Arabic";

export function judge(c: Check): Verdict {
  if (!c.first) return "no captures";
  if (c.first >= SCOPE_END_YEAR) return "too new";
  if (c.parked) return "parked";
  return c.arabic >= 0.25 || hasArabic(c.title) ? "keep" : "not Arabic";
}

const ARABIC_PATH = /[/_.=-](ar|arb|ara|arabic|arabi|php_arabic)([/_.&-]|$)/i;
const BARE_ADDRESS = /^https?:\/\/\d+(\.\d+){3}[:/]/;

export function arabicDoor(html: string, base: string, own: string): string | null {
  const mine = (url: string) => (inside(domainOf(url), own) || BARE_ADDRESS.test(url)) && !/\.(gif|jpe?g|png|css|js|swf|ico)(\?|$)/i.test(url);
  const links = linksOf(html, base).filter((l) => mine(l.url));
  const named = links.find((l) => /\barabic\b|عربي/i.test(l.text)) ?? links.find((l) => ARABIC_PATH.test(pathOf(l.url)));
  if (named) return named.url;
  const written = (html.match(/https?:\/\/[^\s"'<>()]+/gi) ?? []).find((u) => URL.canParse(u) && mine(u) && ARABIC_PATH.test(pathOf(u)));
  return written ?? null;
}

export function frames(html: string, base: string, own: string): string[] {
  const found = [...html.matchAll(/<i?frame\b[^>]*>/gi)].flatMap(([tag]) => {
    const src = tag.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const url = src && unwrap(decodeEntities(src[1] ?? src[2] ?? src[3] ?? ""), base);
    return url && url !== base && inside(domainOf(url), own) ? [{ url, side: /menu|nav|top|head|left|right|content|index|banner/i.test(tag) }] : [];
  });
  return [...new Set(found.sort((a, b) => Number(a.side) - Number(b.side)).map((f) => f.url))];
}

export function forward(html: string, base: string): string | null {
  const meta = (html.match(/<meta\b[^>]*>/gi) ?? []).find((tag) => /http-equiv\s*=\s*["']?refresh/i.test(tag));
  const target =
    meta?.match(/url\s*=\s*["']?([^"'>\s]+)/i)?.[1] ??
    html.match(/\blocation(?:\.href)?\s*=\s*["']([^"']+)["']/i)?.[1] ??
    html.match(/\b(?:location\.replace|window\.navigate)\(\s*["']([^"']+)["']/i)?.[1];
  const url = target ? unwrap(decodeEntities(target), base) : null;
  return url && url !== unwrap(base, base) ? url : null;
}

export async function checkSite(own: string, caps: Capture[], read: (p: Page) => Promise<string | null>): Promise<Check & { platforms: string[] }> {
  const spots = [...new Set([0.5, 0.25, 0.75].map((part) => Math.floor(caps.length * part)))].map((i) => caps[i]);
  let best: (Check & { platforms: string[] }) | null = null;
  const weigh = (html: string) => {
    const info = extract(html, own);
    const seen = {
      first: caps[0].year,
      years: caps.length,
      arabic: info.arabicRatio,
      title: cleanTitle(info.title),
      parked: looksParked(`${info.title} ${pageText(html).join(" ")}`),
      platforms: info.platforms,
    };
    best ??= seen;
    return judge(seen) === "keep" ? seen : null;
  };
  const behind = (html: string, url: string) => {
    const doors = [forward(html, url), arabicDoor(html, url, own)].filter((u) => u !== null);
    return [...new Set([...doors, ...frames(html, url, own)])];
  };
  for (const cap of spots) {
    const html = await read({ url: cap.original, timestamp: cap.timestamp });
    if (html === null) continue;
    const good = weigh(html);
    if (good) return good;
    const next = behind(html, cap.original);
    for (let step = 0; step < 3 && next.length > 0; step++) {
      const url = next.shift() as string;
      const beyond = await read({ url, timestamp: cap.timestamp });
      if (beyond === null) continue;
      const better = weigh(beyond);
      if (better) return better;
      next.push(...behind(beyond, url).filter((u) => u !== cap.original && !next.includes(u)));
    }
  }
  if (!best) throw new Error("none of its archived pages could be read");
  return best;
}

export function scoreOf(x: { sources: number; first: number; years: number }): number {
  return x.sources * 5 + Math.min(x.years, 14) + Math.max(0, SCOPE_END_YEAR - x.first);
}

export function listLine(domain: string, x: { title: string; platforms: string[]; name?: string }): string {
  const place = guessPlacement(x.platforms);
  const plain = (s: string) => cleanTitle(s).replace(/[|\s]+/g, " ").trim().slice(0, 80);
  const title = plain(x.title);
  const name = plain(x.name ?? "");
  const ar = [title, name].find(hasArabic) ?? "";
  const latin = ar ? "" : title;
  return `${domain} | ${place?.subsection ?? ""} | ${place?.type ?? ""} | | | ${ar} | ${latin}`.replace(/ {2,}/g, " ").trim();
}
