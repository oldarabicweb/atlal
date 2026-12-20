import { describe, expect, it } from "vitest";
import { Throttle, backoffMs, routeFor, PACE } from "../src/pace.ts";

describe("backoffMs", () => {
  it("doubles from the base and stops at the cap", () => {
    const p = { baseMs: 1000, maxMs: 5000 };
    expect(backoffMs(1, 0, p)).toBe(2000);
    expect(backoffMs(2, 0, p)).toBe(4000);
    expect(backoffMs(3, 0, p)).toBe(5000);
    expect(backoffMs(9, 0, p)).toBe(5000);
  });
  it("waits at least as long as the archive asks", () => {
    expect(backoffMs(1, 30, { baseMs: 1000, maxMs: 5000 })).toBe(30000);
  });
});

describe("Throttle", () => {
  it("runs one request at a time with the gap between them", async () => {
    const t = new Throttle();
    const starts: number[] = [];
    let running = 0;
    let most = 0;
    const job = async () => {
      running++;
      most = Math.max(most, running);
      starts.push(Date.now());
      await new Promise((r) => setTimeout(r, 5));
      running--;
    };
    await Promise.all([t.run(40, job), t.run(40, job), t.run(40, job)]);
    expect(most).toBe(1);
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(38);
    expect(starts[2] - starts[1]).toBeGreaterThanOrEqual(38);
  });
  it("holds every later request during a cooldown", async () => {
    const t = new Throttle();
    const t0 = Date.now();
    t.coolDown(80);
    let at = 0;
    await t.run(0, async () => {
      at = Date.now();
    });
    expect(at - t0).toBeGreaterThanOrEqual(78);
  });
  it("keeps going after a request fails", async () => {
    const t = new Throttle();
    await expect(t.run(0, async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    await expect(t.run(0, async () => 7)).resolves.toBe(7);
  });
});

describe("routeFor", () => {
  it("sends archive requests through the fetcher", () => {
    expect(routeFor("https://web.archive.org/web/2004im_/http://eglug.org/logo.gif")).toBe("archive");
  });
  it("lets inline data through", () => {
    expect(routeFor("data:image/png;base64,AAAA")).toBe("pass");
  });
  it("blocks live sites so old pages never mix with today's web", () => {
    expect(routeFor("http://eglug.org/logo.gif")).toBe("block");
    expect(routeFor("https://www.yahoo.com/")).toBe("block");
    expect(routeFor("https://web.archive.org.evil.example/x")).toBe("block");
  });
});

describe("PACE", () => {
  it("is slower and more patient in slow mode", () => {
    expect(PACE.slow.pageGapMs).toBeGreaterThan(PACE.normal.pageGapMs);
    expect(PACE.slow.assetGapMs).toBeGreaterThan(PACE.normal.assetGapMs);
    expect(PACE.slow.patienceMs).toBeGreaterThan(PACE.normal.patienceMs);
    expect(PACE.slow.maxMs).toBeGreaterThanOrEqual(PACE.normal.maxMs);
  });
});
