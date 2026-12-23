export type Pace = { pageGapMs: number; assetGapMs: number; baseMs: number; maxMs: number; patienceMs: number };

export const PACE: Record<"normal" | "slow" | "discover", Pace> = {
  normal: { pageGapMs: 6_000, assetGapMs: 1_000, baseMs: 15_000, maxMs: 240_000, patienceMs: 8 * 60_000 },
  slow: { pageGapMs: 20_000, assetGapMs: 4_000, baseMs: 60_000, maxMs: 30 * 60_000, patienceMs: 3 * 60 * 60_000 },
  discover: { pageGapMs: 8_000, assetGapMs: 2_000, baseMs: 15_000, maxMs: 120_000, patienceMs: 3 * 60_000 },
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function backoffMs(attempt: number, retryAfterSec: number, p: Pick<Pace, "baseMs" | "maxMs">): number {
  const doubled = Math.min(p.baseMs * 2 ** attempt, p.maxMs);
  return Math.max(doubled, retryAfterSec * 1000);
}

export class Throttle {
  private chain: Promise<unknown> = Promise.resolve();
  private last = 0;
  private until = 0;

  coolDown(ms: number) {
    this.until = Math.max(this.until, Date.now() + ms);
  }

  run<T>(gapMs: number, job: () => Promise<T>): Promise<T> {
    const go = async () => {
      while (true) {
        const wait = Math.max(this.last + gapMs, this.until) - Date.now();
        if (wait <= 0) break;
        await sleep(wait);
      }
      this.last = Date.now();
      return job();
    };
    const p = this.chain.then(go, go);
    this.chain = p.catch(() => undefined);
    return p;
  }
}

export function routeFor(url: string): "archive" | "pass" | "block" {
  if (/^(data|blob):/i.test(url)) return "pass";
  try {
    const u = new URL(url);
    return u.hostname === "web.archive.org" && /^https?:$/.test(u.protocol) ? "archive" : "block";
  } catch {
    return "block";
  }
}
