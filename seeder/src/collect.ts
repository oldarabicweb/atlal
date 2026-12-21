import { SCOPE_END_YEAR } from "@atlal/shared";
import { type Fetcher, pickSnapshots, snapshotUrls, type Capture, RateLimited } from "./wayback.ts";
import { decodeHtml, hasArabic } from "./extract.ts";
import { pageText, findClaims, aboutCandidates, aboutQuote, sitelinksOf, cleanReferences } from "./dossier.ts";

export type Target = { id: number; slug: string; name_ar: string; name_latin: string; wikidata_id: string; start_year: number | null; domains: string[] };
export type Item = { kind: "about" | "founding" | "copyright" | "wikipedia" | "reference"; quote: string; url: string; captured: string; year: number | null; lang: string };

const dateOf = (ts: string) => `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;
const langOf = (s: string) => (hasArabic(s) ? "ar" : "en");

type Pages = { incomplete: boolean };

async function readLines(archive: Fetcher, raw: string, run: Pages): Promise<string[] | null> {
  const r = await archive.get(raw);
  if (r.status === 0 || r.status === 429 || r.status >= 500) run.incomplete = true;
  if (r.status !== 200) return null;
  return pageText(decodeHtml(r.body, r.contentType).html);
}

async function orNothing<T>(run: Pages, work: () => Promise<T[]>): Promise<T[]> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof RateLimited) throw err;
    run.incomplete = true;
    return [];
  }
}

function claimItems(lines: string[], year: number, url: string, captured: string): Item[] {
  return findClaims(lines, year).map((c) => ({ ...c, url, captured, lang: langOf(c.quote) }));
}

export async function collectArchive(domain: string, archive: Fetcher): Promise<{ items: Item[]; incomplete: boolean }> {
  const run: Pages = { incomplete: false };
  const items: Item[] = [];
  const about = await orNothing(run, () =>
    archive.aboutCaptures(domain).catch((err) => {
      if (err instanceof RateLimited) throw err;
      return archive.aboutGuesses(domain);
    })
  );
  for (const c of aboutCandidates(about)) {
    const { raw, url } = snapshotUrls(c);
    const lines = await readLines(archive, raw, run);
    if (!lines) continue;
    const captured = dateOf(c.timestamp);
    const quote = aboutQuote(lines);
    if (quote) items.push({ kind: "about", quote, url, captured, year: null, lang: langOf(quote) });
    items.push(...claimItems(lines, c.year, url, captured));
  }
  const caps = await orNothing(run, () => archive.captures(domain));
  const homes = pickSnapshots(
    caps.filter((c: Capture) => c.year < SCOPE_END_YEAR),
    5
  );
  for (const s of homes) {
    const lines = await readLines(archive, s.raw, run);
    if (lines) items.push(...claimItems(lines, Number(s.timestamp.slice(0, 4)), s.url, s.captured_at));
  }
  return { items: firstOfEach(items), incomplete: run.incomplete };
}

function firstOfEach(items: Item[]): Item[] {
  const seen = new Set<string>();
  return items.filter((x) => {
    const key = x.kind === "about" ? `about|${x.quote}` : `${x.kind}|${x.year}|${x.quote}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function json(body: Buffer): unknown {
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    return null;
  }
}

export async function collectWikipedia(qid: string, wiki: Fetcher): Promise<Item[]> {
  const ent = await wiki.get(`https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`);
  if (ent.status !== 200) return [];
  const items: Item[] = [];
  for (const [lang, title] of Object.entries(sitelinksOf(json(ent.body), qid))) {
    const t = encodeURIComponent(title.replace(/ /g, "_"));
    const page = `https://${lang}.wikipedia.org/wiki/${t}`;
    const sum = await wiki.get(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${t}`);
    const extract = sum.status === 200 ? String((json(sum.body) as { extract?: string } | null)?.extract ?? "").trim() : "";
    if (extract) items.push({ kind: "wikipedia", quote: extract, url: page, captured: "", year: null, lang });
    const ext = await wiki.get(`https://${lang}.wikipedia.org/w/api.php?action=parse&page=${t}&prop=externallinks&format=json&formatversion=2&redirects=1`);
    const links = ext.status === 200 ? ((json(ext.body) as { parse?: { externallinks?: string[] } } | null)?.parse?.externallinks ?? []) : [];
    for (const url of cleanReferences(links)) items.push({ kind: "reference", quote: "", url, captured: "", year: null, lang });
  }
  return items;
}
