#!/usr/bin/env node
import { parseArgs } from "node:util";
import { readFile, writeFile, mkdir, appendFile } from "node:fs/promises";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { domainOf, SCOPE_END_YEAR } from "@atlal/shared";
import { Fetcher, RateLimited, pickSnapshots, shotPlan, upTo, type Capture, type Snapshot } from "./wayback.ts";
import { decodeHtml, extract, cleanTitle, hasArabic, guessPlacement } from "./extract.ts";
import { betterName, checkSite, crawl, isNoise, judge, listLine, partOf, scoreOf, type Page, type Verdict } from "./discover.ts";
import { openBrowser, capture } from "./shots.ts";
import { PACE, type Pace } from "./pace.ts";
import { collectArchive, collectWikipedia, type Target, type Item } from "./collect.ts";
import { draftYears } from "./dossier.ts";
import { needsShots, takeShots, type Progress } from "./steps.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "out");
const STATE = join(OUT, "state.json");
const CANDIDATES = join(OUT, "candidates.tsv");
const LINKS = join(OUT, "links.json");
const RANKED = join(OUT, "ranked.json");
const dossierFile = (api: string) => join(OUT, `dossier-${new URL(api).host.replace(/[^a-z0-9.-]/gi, "_")}.json`);
const WIKI_UA = "atlal-dossier/0.1 (historical archive research; https://github.com/oldarabicweb/atlal)";
const WIKI_PACE: Pace = { pageGapMs: 1_500, assetGapMs: 1_500, baseMs: 15_000, maxMs: 120_000, patienceMs: 10 * 60_000 };

type Line = {
  domain: string;
  subsection?: string;
  type?: string;
  fields?: string[];
  countries?: string[];
  name_ar?: string;
  name_latin?: string;
};

type State = Record<string, Progress>;

const HELP = `أطلال seeder

Usage:
  pnpm seed run <list.txt> [options]     seed every domain in the list
  pnpm seed enrich [options]             add missing screenshots to unfinished drafts, such as
                                         those made with --no-pages or cut off by a crash
  pnpm seed dossier [options]            collect evidence for every entry (about pages,
                                         founding and copyright years, Wikipedia) and
                                         send it to the site for review
  pnpm seed discover [list.txt]          look for new sites in the archived home and links
                                         pages of every site already collected, or of the
                                         directories in the list (one address per line)
  pnpm seed rank [--max N]               check what was found (Arabic, before 2012, not
                                         parked) and put the best first
  pnpm seed candidates [--min N]         show ranked domains, or all found if none is ranked
  pnpm seed export-candidates <out.txt>  write them to a list file, ready for run

List format, one per line (only the domain is required):
  domain | subsection | type | fields,... | countries,... | الاسم العربي | Latin name
Lines starting with # are ignored.

Options:
  --api <url>        site URL (default https://atlal.saeed.cool or ATLAL_API)
  --token <token>    admin token (default ATLAL_TOKEN, or site/.prod.vars, or site/.dev.vars for localhost)
  --max-snapshots N  archive links per entry (default 10)
  --shots N          screenshots per entry (default 3, 0 to skip)
  --no-pages         skip downloading archived pages and screenshots (use when the
                     archive is rate limiting), then run enrich later
  --slow             much slower and more patient pacing for long runs (for example
                     overnight): longer gaps between requests, and when the archive
                     says "too many requests" it pauses up to 30 minutes at a time
                     and keeps trying for up to 3 hours before stopping
  --until YEAR       run and enrich: use only copies up to this year, for domains that
                     changed hands later
  --redo             process domains (or, for dossier, entries) already done again
  --pages N          discover: pages to read per site (default 12, or 40 for a list)
  --max N            rank: how many new domains to check this time (default 200)
  --only <x>         dossier: only the entry with this slug or domain
  --dry-run          look up and print, but create nothing
`;

function parseLine(raw: string): Line | null {
  const line = raw.trim();
  if (!line || line.startsWith("#")) return null;
  const [domain, subsection, type, fields, countries, name_ar, name_latin] = line.split("|").map((s) => s.trim());
  const list = (s?: string) => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : undefined);
  return {
    domain: domainOf(domain),
    subsection: subsection || undefined,
    type: type || undefined,
    fields: list(fields),
    countries: list(countries),
    name_ar: name_ar || undefined,
    name_latin: name_latin || undefined,
  };
}

async function loadState(): Promise<State> {
  try {
    return JSON.parse(await readFile(STATE, "utf8"));
  } catch {
    return {};
  }
}

async function saveState(s: State) {
  await mkdir(OUT, { recursive: true });
  await writeFile(STATE, JSON.stringify(s, null, 2));
}

async function readToken(explicit: string | undefined, apiBase: string): Promise<string> {
  if (explicit) return explicit;
  if (process.env.ATLAL_TOKEN) return process.env.ATLAL_TOKEN;
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(apiBase);
  const vars = join(ROOT, "..", "site", local ? ".dev.vars" : ".prod.vars");
  if (existsSync(vars)) {
    const m = (await readFile(vars, "utf8")).match(/^ADMIN_TOKEN=(.+)$/m);
    if (m) return m[1].trim();
  }
  throw new Error("No admin token. Pass --token or set ATLAL_TOKEN.");
}

async function api(base: string, token: string, path: string, init: RequestInit) {
  const res = await fetch(`${base}${path}`, { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${token}` } });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {}
  return { status: res.status, body: body as Record<string, unknown> };
}

async function recordCandidates(from: string, domains: string[], known: Set<string>) {
  const fresh = domains.filter((d) => !known.has(d));
  if (fresh.length === 0) return;
  await mkdir(OUT, { recursive: true });
  await appendFile(CANDIDATES, fresh.map((d) => `${d}\t${from}\n`).join(""));
}

async function run(listPath: string, opts: { api: string; token: string; maxSnapshots: number; shots: number; redo: boolean; dryRun: boolean; pages: boolean; pace: Pace; until: number }) {
  const lines = (await readFile(listPath, "utf8")).split(/\r?\n/).map(parseLine).filter((l): l is Line => !!l);
  const state = await loadState();
  const fetcher = new Fetcher(join(ROOT, ".cache"), opts.pace);
  const known = new Set([...Object.keys(state), ...lines.map((l) => l.domain)]);
  const keeper = new BrowserKeeper();
  const summary: Record<string, number> = {};
  const bump = (k: string) => (summary[k] = (summary[k] ?? 0) + 1);

  try {
    for (const [i, line] of lines.entries()) {
      const tag = `[${i + 1}/${lines.length}] ${line.domain}`;
      const before = state[line.domain];
      const unfinished = !opts.redo && !opts.dryRun && opts.pages && opts.shots > 0 && needsShots(before);
      if (before && !opts.redo && !unfinished) {
        console.log(`${tag}: already done (${state[line.domain].result})`);
        bump("skipped");
        continue;
      }
      try {
        if (unfinished) {
          console.log(`${tag}: draft exists, finishing its screenshots`);
          const n = await finishDraft(line.domain, before, keeper, fetcher, opts, known, () => saveState(state));
          console.log(`  ${n} screenshots added: ${opts.api}/admin/e/${before.id}`);
          bump("finished");
          continue;
        }
        if (!opts.dryRun) {
          const ex = await api(opts.api, opts.token, `/api/seed/exists?domain=${encodeURIComponent(line.domain)}`, {});
          if (ex.status === 401) throw new Error("token rejected by the site");
          if (ex.body.exists) {
            console.log(`${tag}: already in the archive (${ex.body.slug})`);
            state[line.domain] = { at: new Date().toISOString(), result: "exists", id: ex.body.id as number, slug: ex.body.slug as string };
            bump("exists");
            continue;
          }
        }

        const caps = upTo(await fetcher.captures(line.domain), opts.until);
        if (caps.length === 0) {
          console.log(`${tag}: no captures in the Wayback Machine`);
          state[line.domain] = { at: new Date().toISOString(), result: "no-captures" };
          bump("no captures");
          continue;
        }
        const first = caps[0].year;
        const last = caps[caps.length - 1].year;
        if (first >= SCOPE_END_YEAR) {
          console.log(`${tag}: first captured ${first}, out of scope`);
          state[line.domain] = { at: new Date().toISOString(), result: "out-of-scope", first, last };
          bump("out of scope");
          continue;
        }

        const snaps = pickSnapshots(caps, opts.maxSnapshots);
        const rep = snaps[Math.min(snaps.length - 1, Math.floor(snaps.length / 3))];
        const raw = opts.pages ? await fetcher.get(rep.raw) : null;
        const decoded = raw?.status === 200 ? decodeHtml(raw.body, raw.contentType) : { html: "", charset: "unknown" };
        if (raw && raw.status !== 200) console.warn(`  snapshot returned ${raw.status}, continuing without page details`);
        const info = extract(decoded.html, line.domain, decoded.charset);
        const charset = decoded.charset;
        const title = cleanTitle(info.title);
        const guess = guessPlacement(info.platforms);
        const name_ar = line.name_ar ?? (hasArabic(title) ? title : "");
        const payload = {
          name_ar: name_ar || line.name_latin || title || line.domain,
          name_latin: line.name_latin ?? (!hasArabic(title) && title ? title : ""),
          urls: [`http://${line.domain}`],
          ...draftYears(caps),
          subsection: line.subsection ?? guess?.subsection,
          type: line.type ?? guess?.type,
          fields: line.fields,
          countries: line.countries,
          platforms: info.platforms,
          summary: info.description.slice(0, 400),
          archive: snaps.map(({ url, captured_at, label }) => ({ url, captured_at, label })),
          sources: [{ text: "Wayback Machine", url: `https://web.archive.org/web/*/${line.domain}` }],
          needs_arabic: !name_ar,
        };
        console.log(
          opts.pages
            ? `${tag}: ${first} to ${last}, ${caps.length} years captured, ${charset}, title "${title || "?"}", platforms [${info.platforms.join(", ")}], ${info.outbound.length} outbound links`
            : `${tag}: ${first} to ${last}, ${caps.length} years captured (page not downloaded)`
        );
        await recordCandidates(line.domain, info.outbound, known);
        info.outbound.forEach((d) => known.add(d));

        if (opts.dryRun) {
          bump("dry run");
          continue;
        }
        const created = await api(opts.api, opts.token, "/api/seed/entry", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (created.status !== 200 || !created.body.id) throw new Error(`site refused the entry: ${created.status} ${JSON.stringify(created.body)}`);
        const id = created.body.id as number;

        const entry = { at: new Date().toISOString(), result: "created", id, slug: created.body.slug as string, first, last, pages: false } as Progress & { id: number };
        if (opts.pages) entry.shots = [];
        state[line.domain] = entry;
        await saveState(state);
        console.log(`  draft created: ${opts.api}/admin/e/${id}`);
        if (opts.pages && opts.shots > 0) await uploadShots(keeper, fetcher, opts, entry, caps, () => saveState(state));
        bump("created");
      } catch (err) {
        if (err instanceof RateLimited) {
          console.error(`\n${tag}: stopped. ${err.message}.`);
          console.error("Progress is saved. Run the same command again later and it continues from this site.");
          bump("stopped by rate limit");
          break;
        }
        console.error(`${tag}: failed: ${(err as Error).message}`);
        bump("failed");
      } finally {
        await saveState(state);
      }
    }
  } finally {
    await keeper.close();
  }
  console.log("\nSummary:", Object.entries(summary).map(([k, v]) => `${k} ${v}`).join(", ") || "nothing to do");
}

type ShotOpts = { api: string; token: string; shots: number };

class BrowserKeeper {
  private browser: Awaited<ReturnType<typeof openBrowser>> | null = null;
  async get() {
    if (!this.browser?.isConnected()) this.browser = await openBrowser();
    return this.browser;
  }
  async close() {
    await this.browser?.close().catch(() => undefined);
  }
}

async function shootWithRestart(keeper: BrowserKeeper, url: string, fetcher: Fetcher) {
  const browser = await keeper.get();
  try {
    return await capture(browser, url, fetcher);
  } catch (err) {
    if (err instanceof RateLimited || browser.isConnected()) throw err;
    console.warn("  the browser closed unexpectedly, opening it again");
    return await capture(await keeper.get(), url, fetcher);
  }
}

async function uploadShots(keeper: BrowserKeeper, fetcher: Fetcher, opts: ShotOpts, entry: Progress & { id: number }, caps: Capture[], save: () => Promise<void>) {
  const shoot = async (s: Snapshot) => {
    const shot = await shootWithRestart(keeper, s.frame, fetcher);
    if (!shot) return false;
    const q = new URLSearchParams({ entry: String(entry.id), year: s.captured_at.slice(0, 4), source: s.url, w: String(shot.width), h: String(shot.height) });
    const up = await api(opts.api, opts.token, `/api/seed/screenshot?${q}`, { method: "POST", headers: { "content-type": "image/webp" }, body: new Uint8Array(shot.webp) });
    if (up.status === 200) return true;
    if (up.status === 401 || up.status === 404 || up.status >= 500) throw new Error(`screenshot upload failed: ${up.status}`);
    console.warn(`  screenshot upload failed: ${up.status}`);
    return false;
  };
  return takeShots(shotPlan(caps, opts.shots), opts.shots, entry, shoot, save);
}

async function finishDraft(domain: string, entry: Progress & { id: number }, keeper: BrowserKeeper, fetcher: Fetcher, opts: ShotOpts & { maxSnapshots: number; until: number }, known: Set<string>, save: () => Promise<void>) {
  const caps = upTo(await fetcher.captures(domain), opts.until);
  const snaps = pickSnapshots(caps, opts.maxSnapshots);
  if (snaps.length > 0 && !entry.shots) {
    const rep = snaps[Math.min(snaps.length - 1, Math.floor(snaps.length / 3))];
    const raw = await fetcher.get(rep.raw);
    if (raw.status === 200) {
      const decoded = decodeHtml(raw.body, raw.contentType);
      const info = extract(decoded.html, domain, decoded.charset);
      await recordCandidates(domain, info.outbound, known);
      info.outbound.forEach((d) => known.add(d));
    }
  }
  const n = await uploadShots(keeper, fetcher, opts, entry, caps, save);
  entry.at = new Date().toISOString();
  return n;
}

async function enrich(opts: { api: string; token: string; maxSnapshots: number; shots: number; pace: Pace; until: number }) {
  const state = await loadState();
  const todo = Object.entries(state).filter(([, v]) => needsShots(v));
  if (todo.length === 0) return console.log("Nothing to enrich.");
  const fetcher = new Fetcher(join(ROOT, ".cache"), opts.pace);
  const known = new Set(Object.keys(state));
  const keeper = new BrowserKeeper();
  try {
    for (const [i, [domain, entry]] of todo.entries()) {
      const tag = `[${i + 1}/${todo.length}] ${domain}`;
      if (!needsShots(entry)) continue;
      try {
        const n = await finishDraft(domain, entry, keeper, fetcher, opts, known, () => saveState(state));
        console.log(`${tag}: ${n} screenshots added`);
      } catch (err) {
        if (err instanceof RateLimited) {
          console.error(`\n${tag}: stopped. ${err.message}. Run enrich again later.`);
          break;
        }
        console.error(`${tag}: failed: ${(err as Error).message}`);
      } finally {
        await saveState(state);
      }
    }
  } finally {
    await keeper.close();
  }
}

async function dossier(opts: { api: string; token: string; pace: Pace; only?: string; redo: boolean }) {
  const res = await api(opts.api, opts.token, "/api/seed/dossier", {});
  if (res.status !== 200) throw new Error(`Could not list entries (status ${res.status}).`);
  let targets = res.body as unknown as Target[];
  if (opts.only) targets = targets.filter((t) => t.slug === opts.only || t.domains.includes(domainOf(opts.only!)));
  const DOSSIER = dossierFile(opts.api);
  const done: Record<string, { at: string; found: number; added: number }> = existsSync(DOSSIER) ? JSON.parse(await readFile(DOSSIER, "utf8")) : {};
  const todo = targets.filter((t) => opts.redo || opts.only || !done[t.slug]);
  if (todo.length === 0) return console.log("Nothing to collect.");
  const archive = new Fetcher(join(ROOT, ".cache"), opts.pace);
  const wiki = new Fetcher(join(ROOT, ".cache"), WIKI_PACE, WIKI_UA);
  for (const [i, t] of todo.entries()) {
    const tag = `[${i + 1}/${todo.length}] ${t.slug}`;
    try {
      const items: Item[] = [];
      let incomplete = false;
      for (const d of t.domains.slice(0, 2)) {
        const got = await collectArchive(d, archive);
        items.push(...got.items);
        incomplete ||= got.incomplete;
      }
      if (t.wikidata_id) items.push(...(await collectWikipedia(t.wikidata_id, wiki)));
      let added = 0;
      let refused = 0;
      for (let k = 0; k < items.length || k === 0; k += 50) {
        const batch = items.slice(k, k + 50);
        const sent = await api(opts.api, opts.token, "/api/seed/evidence", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ entry_id: t.id, items: batch }),
        });
        if (sent.status !== 200) throw new Error(`the site refused the evidence (status ${sent.status})`);
        added += Number(sent.body.added ?? 0);
        refused += batch.length - Number(sent.body.received ?? 0);
      }
      if (refused) console.warn(`  the site dropped ${refused} malformed items`);
      if (incomplete) delete done[t.slug];
      else done[t.slug] = { at: new Date().toISOString(), found: items.length, added };
      const years = items.filter((x) => x.year).map((x) => x.year as number);
      const earliest = years.length ? Math.min(...years) : null;
      const hint = earliest ? `, earliest year mentioned ${earliest}${t.start_year ? ` (ours ${t.start_year})` : ""}` : "";
      const kinds = ["about", "founding", "copyright", "wikipedia", "reference"].map((k) => `${items.filter((x) => x.kind === k).length} ${k}`).join(", ");
      console.log(`${tag}: ${items.length} found (${kinds}), ${added} new${hint}${incomplete ? ". The archive failed on some pages, so this entry will be tried again on the next run" : ""}`);
    } catch (err) {
      if (err instanceof RateLimited) {
        console.error(`\n${tag}: stopped. ${err.message}. Run dossier again later.`);
        break;
      }
      console.error(`${tag}: failed: ${(err as Error).message}`);
    } finally {
      await mkdir(OUT, { recursive: true });
      await writeFile(DOSSIER, JSON.stringify(done, null, 2));
    }
  }
}

type LinkStore = { sources: Record<string, { at: string; pages: number; found: number }>; found: Record<string, { from: string[]; name: string }> };
type Ranked = Record<string, { at: string; verdict: Verdict; first: number | null; years: number; title: string; platforms: string[] }>;
type Candidate = { domain: string; from: string[]; name: string; title: string; platforms: string[]; first?: number; score?: number };

async function readJson<T>(path: string, empty: T): Promise<T> {
  return existsSync(path) ? JSON.parse(await readFile(path, "utf8")) : empty;
}

async function writeJson(path: string, data: unknown) {
  await mkdir(OUT, { recursive: true });
  await writeFile(path, JSON.stringify(data, null, 2));
}

async function discover(opts: { list?: string; pages: number; redo: boolean; pace: Pace }) {
  const starts = opts.list
    ? (await readFile(opts.list, "utf8")).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
    : Object.entries(await loadState()).filter(([, v]) => v.id).map(([d]) => d);
  const store = await readJson<LinkStore>(LINKS, { sources: {}, found: {} });
  const todo = starts.filter((s) => opts.redo || !store.sources[s]);
  if (todo.length === 0) return console.log("Nothing to read.");
  const fetcher = new Fetcher(join(ROOT, ".cache"), opts.pace);
  for (const [i, start] of todo.entries()) {
    const tag = `[${i + 1}/${todo.length}] ${start}`;
    const own = domainOf(start);
    try {
      const caps = (await fetcher.captures(start)).filter((c) => c.year < SCOPE_END_YEAR);
      const homes: Page[] = pickSnapshots(caps, 4).map((s) => ({ url: s.original, timestamp: s.timestamp }));
      let broken = 0;
      const read = async (p: Page) => {
        try {
          const r = await fetcher.get(`https://web.archive.org/web/${p.timestamp}id_/${p.url}`);
          if (r.status >= 500) broken++;
          return r.status === 200 ? decodeHtml(r.body, r.contentType).html : null;
        } catch (err) {
          if (err instanceof RateLimited) throw err;
          broken++;
          return null;
        }
      };
      const { found, pages } = await crawl(own, homes, read, opts.pages);
      let fresh = 0;
      for (const [d, name] of found) {
        const hit = (store.found[d] ??= { from: [], name: "" });
        if (hit.from.length === 0) fresh++;
        if (!hit.from.includes(own)) hit.from.push(own);
        hit.name = betterName(hit.name, name);
      }
      if (pages > 0 || broken === 0) store.sources[start] = { at: new Date().toISOString(), pages, found: found.size };
      console.log(`${tag}: ${pages} pages read, ${found.size} sites linked, ${fresh} new${broken ? `, ${broken} pages failed` : ""}`);
    } catch (err) {
      if (err instanceof RateLimited) {
        console.error(`\n${tag}: stopped. ${err.message}. Run discover again later.`);
        break;
      }
      console.error(`${tag}: failed: ${(err as Error).message}`);
    } finally {
      await writeJson(LINKS, store);
    }
  }
  console.log(`\n${Object.keys(store.found).length} sites found in total`);
}

async function gathered(): Promise<Map<string, { from: Set<string>; name: string }>> {
  const all = new Map<string, { from: Set<string>; name: string }>();
  const add = (d: string, from: string[], name: string) => {
    const hit = all.get(d) ?? { from: new Set<string>(), name: "" };
    from.forEach((f) => hit.from.add(f));
    hit.name = betterName(hit.name, name);
    all.set(d, hit);
  };
  if (existsSync(CANDIDATES)) {
    for (const row of (await readFile(CANDIDATES, "utf8")).split("\n")) {
      const [d, from] = row.split("\t");
      if (d && from) add(d, [from], "");
    }
  }
  const store = await readJson<LinkStore>(LINKS, { sources: {}, found: {} });
  for (const [d, x] of Object.entries(store.found)) add(d, x.from, x.name);
  const known = Object.keys(await loadState());
  for (const d of [...all.keys()]) if (known.includes(d) || isNoise(d) || partOf(d, known)) all.delete(d);
  return all;
}

async function rank(opts: { max: number; pace: Pace }) {
  const all = await gathered();
  const ranked = await readJson<Ranked>(RANKED, {});
  const waiting = [...all.entries()].filter(([d]) => !ranked[d]).sort((a, b) => b[1].from.size - a[1].from.size || Number(hasArabic(b[1].name)) - Number(hasArabic(a[1].name)) || a[0].localeCompare(b[0]));
  const todo = waiting.slice(0, opts.max);
  console.log(`${all.size} sites found, ${waiting.length} not checked yet, checking ${todo.length}`);
  const fetcher = new Fetcher(join(ROOT, ".cache"), opts.pace);
  for (const [i, [d]] of todo.entries()) {
    const tag = `[${i + 1}/${todo.length}] ${d}`;
    try {
      const every = await fetcher.captures(d);
      const caps = every.filter((c) => c.year < SCOPE_END_YEAR);
      const read = async (p: Page) => {
        const r = await fetcher.get(`https://web.archive.org/web/${p.timestamp}id_/${p.url}`);
        return r.status === 200 ? decodeHtml(r.body, r.contentType).html : null;
      };
      const check =
        caps.length > 0
          ? await checkSite(d, caps, read)
          : { first: every[0]?.year ?? null, years: 0, arabic: 0, title: "", parked: false, platforms: [] };
      const verdict = judge(check);
      ranked[d] = { at: new Date().toISOString(), verdict, first: check.first, years: check.years, title: check.title, platforms: check.platforms };
      console.log(`${tag}: ${verdict}${verdict === "keep" ? `, from ${check.first}, ${check.title}` : ""}`);
    } catch (err) {
      if (err instanceof RateLimited) {
        console.error(`\n${tag}: stopped. ${err.message}. Run rank again later.`);
        break;
      }
      console.error(`${tag}: failed, will be tried again next time: ${(err as Error).message}`);
    } finally {
      await writeJson(RANKED, ranked);
    }
  }
  const tally: Record<string, number> = {};
  for (const r of Object.values(ranked)) tally[r.verdict] = (tally[r.verdict] ?? 0) + 1;
  console.log("\nSo far:", Object.entries(tally).map(([k, v]) => `${k} ${v}`).join(", "));
}

async function candidates(min: number): Promise<Candidate[]> {
  const all = [...(await gathered()).entries()].filter(([, x]) => x.from.size >= min);
  const ranked = await readJson<Ranked>(RANKED, {});
  const base = ([domain, x]: (typeof all)[number]) => ({ domain, from: [...x.from], name: x.name });
  if (!all.some(([d]) => ranked[d])) {
    return all.map((e) => ({ ...base(e), title: "", platforms: [] })).sort((a, b) => b.from.length - a.from.length || a.domain.localeCompare(b.domain));
  }
  return all
    .filter(([d]) => ranked[d]?.verdict === "keep")
    .map((e) => {
      const r = ranked[e[0]];
      const first = r.first as number;
      return { ...base(e), title: r.title, platforms: r.platforms, first, score: scoreOf({ sources: e[1].from.size, first, years: r.years }) };
    })
    .sort((a, b) => b.score - a.score || a.domain.localeCompare(b.domain));
}

function apiBaseOf(explicit?: string) {
  return (explicit ?? process.env.ATLAL_API ?? "https://atlal.saeed.cool").replace(/\/$/, "");
}

function onlyOne() {
  const lock = join(OUT, "running.pid");
  mkdirSync(OUT, { recursive: true });
  if (existsSync(lock)) {
    const pid = Number(readFileSync(lock, "utf8"));
    let alive = false;
    try {
      process.kill(pid, 0);
      alive = pid !== process.pid;
    } catch {}
    if (alive) throw new Error(`Another collector job is running (process ${pid}). The archive blocks connections that ask for too much, so wait for it to finish.`);
  }
  writeFileSync(lock, String(process.pid));
  process.on("exit", () => rmSync(lock, { force: true }));
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      api: { type: "string" },
      token: { type: "string" },
      "max-snapshots": { type: "string" },
      shots: { type: "string" },
      redo: { type: "boolean" },
      "dry-run": { type: "boolean" },
      "no-pages": { type: "boolean" },
      slow: { type: "boolean" },
      min: { type: "string" },
      only: { type: "string" },
      pages: { type: "string" },
      max: { type: "string" },
      until: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  const [cmd, arg] = positionals;
  if (values.help || !cmd) return console.log(HELP);
  if (["run", "enrich", "dossier", "discover", "rank"].includes(cmd)) onlyOne();
  const until = Number(values.until ?? 9999);
  if (!Number.isInteger(until)) throw new Error("--until needs a year, such as 2011");
  if (cmd === "run") {
    if (!arg) return console.log(HELP);
    const dryRun = !!values["dry-run"];
    const apiBase = apiBaseOf(values.api);
    await run(arg, {
      api: apiBase,
      token: dryRun ? "" : await readToken(values.token, apiBase),
      maxSnapshots: Number(values["max-snapshots"] ?? 10),
      shots: Number(values.shots ?? 3),
      redo: !!values.redo,
      dryRun,
      pages: !values["no-pages"],
      pace: values.slow ? PACE.slow : PACE.normal,
      until,
    });
  } else if (cmd === "enrich") {
    const apiBase = apiBaseOf(values.api);
    await enrich({
      api: apiBase,
      token: await readToken(values.token, apiBase),
      maxSnapshots: Number(values["max-snapshots"] ?? 10),
      shots: Number(values.shots ?? 3),
      pace: values.slow ? PACE.slow : PACE.normal,
      until,
    });
  } else if (cmd === "dossier") {
    const apiBase = apiBaseOf(values.api);
    await dossier({
      api: apiBase,
      token: await readToken(values.token, apiBase),
      pace: values.slow ? PACE.slow : PACE.normal,
      only: values.only,
      redo: !!values.redo,
    });
  } else if (cmd === "discover") {
    await discover({ list: arg, pages: Number(values.pages ?? (arg ? 40 : 12)), redo: !!values.redo, pace: values.slow ? PACE.slow : PACE.discover });
  } else if (cmd === "rank") {
    await rank({ max: Number(values.max ?? 200), pace: values.slow ? PACE.slow : PACE.discover });
  } else if (cmd === "candidates") {
    const rows = await candidates(Number(values.min ?? 1));
    for (const r of rows) console.log(`${r.domain}\t${r.score ?? ""}\t${r.first ?? ""}\t${r.name}\t${r.from.slice(0, 5).join(", ")}`);
    console.log(`\n${rows.length} candidates`);
  } else if (cmd === "export-candidates") {
    if (!arg) return console.log(HELP);
    const rows = await candidates(Number(values.min ?? 1));
    await writeFile(arg, rows.map((r) => `# ${r.first ? `first seen ${r.first}, ` : ""}linked from ${r.from.slice(0, 3).join(", ")}\n${listLine(r.domain, r)}`).join("\n") + "\n");
    console.log(`Wrote ${rows.length} candidates to ${arg}`);
  } else {
    console.log(HELP);
  }
}

main().catch((err) => {
  console.error((err as Error).message ?? err);
  process.exit(1);
});
