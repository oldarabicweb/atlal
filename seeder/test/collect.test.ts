import { describe, expect, it } from "vitest";
import { collectArchive } from "../src/collect.ts";
import type { Fetcher } from "../src/wayback.ts";

const page = (body: string, status = 200) => ({ status, contentType: "text/html; charset=utf-8", retryAfter: 0, body: Buffer.from(body) });
const home = { timestamp: "20050101000000", original: "http://a.com/", year: 2005 };

function fake(opts: { about?: () => Promise<unknown[]>; status?: number }): Fetcher {
  return {
    aboutCaptures: opts.about ?? (async () => []),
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
  it("is incomplete when the about page lookup fails", async () => {
    const r = await collectArchive("a.com", fake({ about: async () => { throw new Error("CDX lookup failed with 503"); } }));
    expect(r.incomplete).toBe(true);
    expect(r.items.map((x) => x.year)).toEqual([2001]);
  });
  it("is incomplete when an archived page answers with a server error", async () => {
    expect((await collectArchive("a.com", fake({ status: 503 }))).incomplete).toBe(true);
  });
  it("treats a missing page as an answer, not a failure", async () => {
    expect((await collectArchive("a.com", fake({ status: 404 }))).incomplete).toBe(false);
  });
});
