import { describe, expect, it } from "vitest";
import { collectArchive } from "../src/collect.ts";
import { Fetcher } from "../src/wayback.ts";

const page = (body: string, status = 200) => ({ status, contentType: "text/html; charset=utf-8", retryAfter: 0, body: Buffer.from(body) });
const home = { timestamp: "20050101000000", original: "http://a.com/", year: 2005 };

function fake(opts: { about?: () => Promise<unknown[]>; guesses?: () => Promise<unknown[]>; status?: number }): Fetcher {
  return {
    aboutCaptures: opts.about ?? (async () => []),
    aboutGuesses: opts.guesses ?? (async () => []),
    captures: async () => [home],
    get: async () => page("<p>Copyright © 2001-2005 A</p>", opts.status ?? 200),
  } as unknown as Fetcher;
}

describe("collectArchive", () => {
  it("is complete when every lookup answered", async () => {
    const r = await collectArchive("a.com", fake({}));
    expect(r.incomplete).toBe(false);
    expect(r.items.map((x) => x.year)).toEqual([2001]);
  });
  it("is incomplete when an archived page answers with a server error", async () => {
    expect((await collectArchive("a.com", fake({ status: 503 }))).incomplete).toBe(true);
  });
  it("treats a missing page as an answer, not a failure", async () => {
    expect((await collectArchive("a.com", fake({ status: 404 }))).incomplete).toBe(false);
  });
});

const aboutCap = { timestamp: "20040601000000", original: "http://a.com/about.htm", year: 2004 };
const failing = async () => {
  throw new Error("timed out after 60s");
};

describe("collectArchive when the whole site search fails", () => {
  it("falls back to the direct about lookups and counts as complete", async () => {
    const r = await collectArchive("a.com", fake({ about: failing, guesses: async () => [aboutCap] }));
    expect(r.incomplete).toBe(false);
    expect(r.items.some((x) => x.url.includes("20040601000000") && x.url.endsWith("a.com/about.htm"))).toBe(true);
  });
  it("is incomplete when the direct lookups fail too, and keeps what the home pages gave", async () => {
    const r = await collectArchive("a.com", fake({ about: failing, guesses: failing }));
    expect(r.incomplete).toBe(true);
    expect(r.items.map((x) => x.year)).toEqual([2001]);
  });
  it("does not run the direct lookups when the whole site search worked", async () => {
    let asked = false;
    await collectArchive("a.com", fake({ guesses: async () => ((asked = true), []) }));
    expect(asked).toBe(false);
  });
});

class Recorder extends Fetcher {
  urls: string[] = [];
  answer: (url: string) => { status: number; rows: string[][] };
  constructor(answer: (url: string) => { status: number; rows: string[][] }) {
    super("/nonexistent", { pageGapMs: 0, assetGapMs: 0, baseMs: 0, maxMs: 0, patienceMs: 0 });
    this.answer = answer;
  }
  override async get(url: string) {
    this.urls.push(url);
    const { status, rows } = this.answer(url);
    return { status, contentType: "application/json", body: Buffer.from(JSON.stringify([["timestamp", "original"], ...rows])) };
  }
}

describe("aboutGuesses", () => {
  it("asks for a few narrow address prefixes and merges what they find", async () => {
    const f = new Recorder((url) =>
      url.includes("%2Fabout") ? { status: 200, rows: [["20040601000000", "http://a.com/about.htm"]] } : { status: 200, rows: [] }
    );
    const caps = await f.aboutGuesses("a.com");
    expect(caps.map((c) => c.original)).toEqual(["http://a.com/about.htm"]);
    const prefixes = f.urls.map((u) => new URL(u).searchParams.get("url"));
    expect(prefixes).toContain("a.com/about*");
    expect(prefixes).toContain("a.com/من-نحن*");
    expect(f.urls.every((u) => new URL(u).searchParams.get("to") === "2011")).toBe(true);
    expect(prefixes.length).toBeLessThanOrEqual(10);
  });
  it("fails when a lookup fails, so the entry is tried again later", async () => {
    const f = new Recorder((url) => (url.includes("%2Fwho") ? { status: 503, rows: [] } : { status: 200, rows: [] }));
    await expect(f.aboutGuesses("a.com")).rejects.toThrow(/503/);
  });
});
