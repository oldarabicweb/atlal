import { createHash } from "node:crypto";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { gunzipSync, inflateSync, inflateRawSync, brotliDecompressSync } from "node:zlib";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PACE, Throttle, backoffMs, type Pace } from "./pace.ts";
import { SCOPE_END_YEAR } from "@atlal/shared";

export type Capture = { timestamp: string; original: string; year: number };
export type Snapshot = { url: string; raw: string; frame: string; captured_at: string; label: "first" | "last" | "year"; timestamp: string; original: string };

const UA = "atlal-seeder/0.1 (historical archive research)";

export function parseCdx(rows: string[][]): Capture[] {
  if (!Array.isArray(rows) || rows.length < 2) return [];
  const [head, ...data] = rows;
  const ti = head.indexOf("timestamp");
  const oi = head.indexOf("original");
  return data
    .filter((r) => /^\d{14}$/.test(r[ti]))
    .map((r) => ({ timestamp: r[ti], original: r[oi], year: Number(r[ti].slice(0, 4)) }));
}

export function snapshotUrls(c: Capture) {
  return {
    url: `https://web.archive.org/web/${c.timestamp}/${c.original}`,
    raw: `https://web.archive.org/web/${c.timestamp}id_/${c.original}`,
    frame: `https://web.archive.org/web/${c.timestamp}if_/${c.original}`,
  };
}

export function upTo(caps: Capture[], year: number): Capture[] {
  return caps.filter((c) => c.year <= year);
}

export function pickSnapshots(caps: Capture[], max: number): Snapshot[] {
  if (caps.length === 0) return [];
  const sorted = [...caps].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  let chosen = sorted;
  if (sorted.length > max) {
    const middle = sorted.slice(1, -1);
    const need = Math.max(0, max - 2);
    const step = middle.length / need;
    const picked = Array.from({ length: need }, (_, i) => middle[Math.floor(i * step)]);
    chosen = [sorted[0], ...picked, sorted[sorted.length - 1]];
  }
  return chosen.map((c, i) => snapshotOf(c, i === 0 ? "first" : i === chosen.length - 1 && chosen.length > 1 ? "last" : "year"));
}

function snapshotOf(c: Capture, label: Snapshot["label"]): Snapshot {
  const t = c.timestamp;
  return { ...snapshotUrls(c), timestamp: t, original: c.original, captured_at: `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`, label };
}

export function shotPlan(caps: Capture[], n: number): Snapshot[] {
  const alive = caps.filter((c) => c.year < SCOPE_END_YEAR).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  if (alive.length === 0 || n <= 0) return [];
  const k = Math.min(n, alive.length);
  const picked = new Set(k === 1 ? [0] : Array.from({ length: k }, (_, i) => Math.round((i * (alive.length - 1)) / (k - 1))));
  const rest = alive.filter((_, i) => !picked.has(i));
  const room = n * 2;
  const fallbacks = rest.length <= room ? rest : Array.from({ length: room }, (_, i) => rest[Math.floor(((i + 0.5) * rest.length) / room)]);
  return [...[...picked].map((i) => alive[i]), ...fallbacks].map((c) => snapshotOf(c, "year"));
}

type Raw = { status: number; contentType: string | null; retryAfter: number; body: Buffer };

export function unpack(body: Buffer, encoding: string | undefined): Buffer {
  const enc = (encoding ?? "").trim().toLowerCase();
  try {
    if (enc === "gzip" || enc === "x-gzip") return gunzipSync(body);
    if (enc === "br") return brotliDecompressSync(body);
    if (enc === "deflate") {
      try {
        return inflateSync(body);
      } catch {
        return inflateRawSync(body);
      }
    }
  } catch {}
  return body;
}

export function httpGet(url: string, ua: string, timeoutMs = 60_000, redirects = 5): Promise<Raw> {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(deadline);
      fn();
    };
    const u = new URL(url);
    const send = u.protocol === "http:" ? httpRequest : httpsRequest;
    const req = send(u, { method: "GET", headers: { "user-agent": ua, accept: "*/*" }, timeout: timeoutMs }, (res) => {
      const status = res.statusCode ?? 0;
      const location = res.headers.location;
      if (status >= 300 && status < 400 && location && redirects > 0) {
        res.resume();
        finish(() => resolve(httpGet(new URL(location, u).toString(), ua, timeoutMs, redirects - 1)));
        return;
      }
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () =>
        finish(() => resolve({ status, contentType: res.headers["content-type"] ?? null, retryAfter: Number(res.headers["retry-after"]) || 0, body: unpack(Buffer.concat(chunks), res.headers["content-encoding"] as string | undefined) }))
      );
      res.on("error", (err) => finish(() => reject(err)));
      res.on("close", () => finish(() => reject(new Error("connection closed before the response finished"))));
    });
    const deadline = setTimeout(() => {
      const err = new Error(`timed out after ${timeoutMs / 1000}s`);
      finish(() => reject(err));
      req.destroy(err);
    }, timeoutMs);
    req.on("timeout", () => req.destroy(new Error(`timed out after ${timeoutMs / 1000}s`)));
    req.on("error", (err) => finish(() => reject(err)));
    req.end();
  });
}

const ABOUT_PREFIXES = ["about", "who", "nabza", "nabtha", "من-نحن", "من_نحن", "نبذة", "عن-الموقع", "عن-المنتدى"];

export class RateLimited extends Error {
  url: string;
  constructor(url: string) {
    super(`the Wayback Machine is rate limiting this connection (${url.slice(0, 90)})`);
    this.url = url;
  }
}

const ASSET_TRIES = 2;
const ASSET_ROW = 5;

export type Fetched = { status: number; contentType: string | null; body: Buffer };

export class Fetcher {
  private cacheDir: string;
  private pace: Pace;
  private throttle = new Throttle();
  private ua: string;
  private gaveUp = new Map<string, Fetched>();
  private failedRow = 0;
  constructor(cacheDir: string, pace: Pace = PACE.normal, ua: string = UA) {
    this.cacheDir = cacheDir;
    this.pace = pace;
    this.ua = ua;
  }

  get loadTimeoutMs() {
    return this.pace.patienceMs;
  }

  async get(url: string, kind: "page" | "asset" = "page"): Promise<Fetched> {
    const key = createHash("sha1").update(url).digest("hex");
    const metaPath = join(this.cacheDir, `${key}.json`);
    const bodyPath = join(this.cacheDir, `${key}.bin`);
    try {
      const meta = JSON.parse(await readFile(metaPath, "utf8"));
      return { ...meta, body: await readFile(bodyPath) };
    } catch {}
    const lost = this.gaveUp.get(url);
    if (lost) return lost;
    const started = Date.now();
    const gap = kind === "page" ? this.pace.pageGapMs : this.pace.assetGapMs;
    let attempt = 0;
    let netErrors = 0;
    while (true) {
      let res: Raw;
      try {
        res = await this.throttle.run(gap, () => httpGet(url, this.ua));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ECONNREFUSED") {
          const ms = backoffMs(++attempt, 0, this.pace);
          if (Date.now() - started + ms > this.pace.patienceMs) throw new RateLimited(url);
          console.warn(`  the archive refuses connections, pausing all requests for ${Math.round(ms / 1000)}s`);
          this.throttle.coolDown(ms);
          continue;
        }
        if (kind === "asset") {
          if (++netErrors < ASSET_TRIES) continue;
          return this.giveUp(url, { status: 504, contentType: null, body: Buffer.alloc(0) });
        }
        if (++netErrors > 4) throw err;
        const ms = 5000 * 2 ** netErrors;
        console.warn(`  network error (${(err as Error).message}), retrying in ${ms / 1000}s`);
        await new Promise((r) => setTimeout(r, ms));
        continue;
      }
      if (kind === "asset" && res.status >= 500) {
        if (++attempt < ASSET_TRIES) continue;
        return this.giveUp(url, { status: res.status, contentType: res.contentType, body: res.body });
      }
      if (res.status === 429 || res.status >= 500) {
        attempt++;
        const ms = backoffMs(attempt, res.retryAfter, this.pace);
        if (Date.now() - started + ms > this.pace.patienceMs) {
          if (res.status === 429) throw new RateLimited(url);
          return { status: res.status, contentType: res.contentType, body: res.body };
        }
        console.warn(`  ${res.status} from archive for ${url.slice(0, 110)}, pausing all requests for ${Math.round(ms / 1000)}s`);
        this.throttle.coolDown(ms);
        continue;
      }
      this.failedRow = 0;
      const out = { status: res.status, contentType: res.contentType };
      if ((res.status >= 200 && res.status < 400) || res.status === 404) {
        await mkdir(this.cacheDir, { recursive: true });
        await writeFile(metaPath, JSON.stringify(out));
        await writeFile(bodyPath, res.body);
      }
      return { ...out, body: res.body };
    }
  }

  private giveUp(url: string, res: Fetched): Fetched {
    console.warn(`  skipped a broken image or file (${res.status}): ${url.slice(0, 110)}`);
    this.gaveUp.set(url, res);
    if (++this.failedRow >= ASSET_ROW) {
      this.failedRow = 0;
      console.warn(`  ${ASSET_ROW} files failed in a row, resting for ${Math.round(this.pace.baseMs / 1000)}s`);
      this.throttle.coolDown(this.pace.baseMs);
    }
    return res;
  }

  async captures(domain: string): Promise<Capture[]> {
    const q = new URLSearchParams({
      url: domain,
      output: "json",
      fl: "timestamp,original",
      filter: "statuscode:200",
      collapse: "timestamp:4",
      limit: "200",
    });
    q.append("filter", "mimetype:text/html");
    const r = await this.get(`https://web.archive.org/cdx/search/cdx?${q}`);
    if (r.status !== 200) throw new Error(`CDX lookup failed with ${r.status}`);
    const text = r.body.toString("utf8").trim();
    if (!text) return [];
    return parseCdx(JSON.parse(text));
  }

  async aboutGuesses(domain: string): Promise<Capture[]> {
    const found = new Map<string, Capture>();
    for (const path of ABOUT_PREFIXES) {
      const q = new URLSearchParams({ url: `${domain}/${path}*`, output: "json", fl: "timestamp,original", collapse: "urlkey", to: "2011", limit: "50" });
      q.append("filter", "statuscode:200");
      q.append("filter", "mimetype:text/html");
      const r = await this.get(`https://web.archive.org/cdx/search/cdx?${q}`);
      if (r.status !== 200) throw new Error(`about address lookup failed with ${r.status}`);
      const text = r.body.toString("utf8").trim();
      for (const c of text ? parseCdx(JSON.parse(text)) : []) if (!found.has(c.original)) found.set(c.original, c);
    }
    return [...found.values()];
  }

  async aboutCaptures(domain: string): Promise<Capture[]> {
    const q = new URLSearchParams({
      url: `${domain}/*`,
      output: "json",
      fl: "timestamp,original",
      collapse: "urlkey",
      to: "2011",
      limit: "300",
    });
    q.append("filter", "statuscode:200");
    q.append("filter", "mimetype:text/html");
    const sep = "(-|_|%20|\\+)";
    const arabic = [`%D9%85%D9%86${sep}%D9%86%D8%AD%D9%86`, "%D9%86%D8%A8%D8%B0%D8%A9", `%D8%B9%D9%86${sep}%D8%A7%D9%84%D9%85%D9%88%D9%82%D8%B9`, `%D8%B9%D9%86${sep}%D8%A7%D9%84%D9%85%D9%86%D8%AA%D8%AF%D9%89`, "%D8%AA%D8%B9%D8%B1%D9%8A%D9%81"];
    q.append("filter", `original:(?i).*(about|who-?we|whoweare|history|intro|profile|nabza|nabtha|${arabic.join("|")}).*`);
    const r = await this.get(`https://web.archive.org/cdx/search/cdx?${q}`);
    if (r.status !== 200) throw new Error(`about page lookup failed with ${r.status}`);
    const text = r.body.toString("utf8").trim();
    if (!text) return [];
    return parseCdx(JSON.parse(text));
  }
}
