import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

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
  return chosen.map((c, i) => {
    const t = c.timestamp;
    return {
      ...snapshotUrls(c),
      timestamp: t,
      original: c.original,
      captured_at: `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`,
      label: i === 0 ? "first" : i === chosen.length - 1 && chosen.length > 1 ? "last" : "year",
    };
  });
}

export class RateLimited extends Error {
  url: string;
  constructor(url: string) {
    super(`the Wayback Machine is rate limiting this connection (${url.slice(0, 90)})`);
    this.url = url;
  }
}

export class Fetcher {
  private last = 0;
  private cacheDir: string;
  private delayMs: number;
  constructor(cacheDir: string, delayMs = 6000) {
    this.cacheDir = cacheDir;
    this.delayMs = delayMs;
  }

  private async wait() {
    const gap = Date.now() - this.last;
    if (gap < this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs - gap));
    this.last = Date.now();
  }

  async get(url: string): Promise<{ status: number; contentType: string | null; body: Buffer }> {
    const key = createHash("sha1").update(url).digest("hex");
    const metaPath = join(this.cacheDir, `${key}.json`);
    const bodyPath = join(this.cacheDir, `${key}.bin`);
    try {
      const meta = JSON.parse(await readFile(metaPath, "utf8"));
      return { ...meta, body: await readFile(bodyPath) };
    } catch {}
    let attempt = 0;
    while (true) {
      await this.wait();
      try {
        const res = await fetch(url, { headers: { "user-agent": UA }, redirect: "follow", signal: AbortSignal.timeout(60_000) });
        if (res.status === 429 && attempt >= 4) throw new RateLimited(url);
        if ((res.status === 429 || res.status >= 500) && attempt < 5) {
          attempt++;
          const retryAfter = Number(res.headers.get("retry-after")) || 0;
          const backoff = Math.max(15000 * 2 ** attempt, retryAfter * 1000);
          console.warn(`  ${res.status} from archive for ${url.slice(0, 110)}, waiting ${backoff / 1000}s`);
          await new Promise((r) => setTimeout(r, backoff));
          continue;
        }
        const body = Buffer.from(await res.arrayBuffer());
        const out = { status: res.status, contentType: res.headers.get("content-type") };
        if ((res.status >= 200 && res.status < 400) || res.status === 404) {
          await mkdir(this.cacheDir, { recursive: true });
          await writeFile(metaPath, JSON.stringify(out));
          await writeFile(bodyPath, body);
        }
        return { ...out, body };
      } catch (err) {
        if (err instanceof RateLimited || attempt >= 4) throw err;
        attempt++;
        const backoff = 5000 * 2 ** attempt;
        console.warn(`  network error (${(err as Error).message}), retrying in ${backoff / 1000}s`);
        await new Promise((r) => setTimeout(r, backoff));
      }
    }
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
}
