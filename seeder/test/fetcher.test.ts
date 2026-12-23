import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer, type Server, type IncomingHttpHeaders } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Fetcher, httpGet } from "../src/wayback.ts";
import { gzipSync, deflateSync, brotliCompressSync } from "node:zlib";

let server: Server;
let base = "";
let dir = "";
const seen: IncomingHttpHeaders[] = [];
const hits: Record<string, number> = {};

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "atlal-fetcher-"));
  server = createServer((req, res) => {
    seen.push(req.headers);
    hits[req.url ?? ""] = (hits[req.url ?? ""] ?? 0) + 1;
    if (req.url?.startsWith("/broken")) {
      res.writeHead(503);
      return res.end("no");
    }
    if (req.url === "/flaky.gif") {
      res.writeHead(hits[req.url] === 1 ? 503 : 200, { "content-type": "image/gif" });
      return res.end("GIF");
    }
    if (req.url === "/busy.gif") {
      res.writeHead(429);
      return res.end("too many");
    }
    const packed: Record<string, [string, (b: Buffer) => Buffer]> = { "/gzip": ["gzip", gzipSync], "/deflate": ["deflate", deflateSync], "/br": ["br", brotliCompressSync] };
    if (req.url && packed[req.url]) {
      const [enc, pack] = packed[req.url];
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-encoding": enc });
      return res.end(pack(Buffer.from("<p>مضغوط</p>")));
    }
    if (req.url === "/drip") {
      res.writeHead(200, { "content-type": "text/plain" });
      const timer = setInterval(() => res.write("."), 50);
      res.on("close", () => clearInterval(timer));
      return;
    }
    if (req.url === "/moved") {
      res.writeHead(302, { location: "/page" });
      return res.end();
    }
    if (req.headers["sec-fetch-mode"]) {
      res.writeHead(429);
      return res.end("too many");
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end("<p>مرحبا</p>");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
});

afterAll(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});

const quick = { pageGapMs: 0, assetGapMs: 0, baseMs: 10, maxMs: 10, patienceMs: 50 };

describe("Fetcher", () => {
  it("sends no browser fetch metadata headers, which the archive answers with 429", async () => {
    const f = new Fetcher(dir, quick, "atlal-test/1");
    const r = await f.get(`${base}/page`);
    expect(r.status).toBe(200);
    const h = seen[seen.length - 1];
    expect(Object.keys(h).filter((k) => k.startsWith("sec-fetch"))).toEqual([]);
    expect(h["user-agent"]).toBe("atlal-test/1");
  });
  it("follows redirects and returns the final body", async () => {
    const f = new Fetcher(dir, quick, "atlal-test/1");
    const r = await f.get(`${base}/moved`);
    expect(r.status).toBe(200);
    expect(r.body.toString("utf8")).toBe("<p>مرحبا</p>");
    expect(r.contentType).toContain("text/html");
  });
  it("gives up on a response that never finishes, even if bytes keep arriving", async () => {
    const started = Date.now();
    await expect(httpGet(`${base}/drip`, "atlal-test/1", 300)).rejects.toThrow(/timed out/);
    expect(Date.now() - started).toBeLessThan(2000);
  });
  it("decodes compressed bodies even when it did not ask for compression", async () => {
    for (const path of ["/gzip", "/deflate", "/br"]) {
      const r = await httpGet(`${base}${path}`, "atlal-test/1");
      expect(r.body.toString("utf8")).toBe("<p>مضغوط</p>");
    }
  });
  it("gives up on a broken image after two tries without holding up other requests", async () => {
    const f = new Fetcher(dir, { ...quick, baseMs: 60_000, maxMs: 60_000, patienceMs: 600_000 }, "atlal-test/1");
    const started = Date.now();
    expect((await f.get(`${base}/broken.gif`, "asset")).status).toBe(503);
    expect(hits["/broken.gif"]).toBe(2);
    expect((await f.get(`${base}/page?after`)).status).toBe(200);
    expect(Date.now() - started).toBeLessThan(2000);
  });
  it("does not ask again for an image it already gave up on", async () => {
    const f = new Fetcher(dir, quick, "atlal-test/1");
    await f.get(`${base}/broken2.gif`, "asset");
    expect((await f.get(`${base}/broken2.gif`, "asset")).status).toBe(503);
    expect(hits["/broken2.gif"]).toBe(2);
  });
  it("recovers an image that fails once", async () => {
    const f = new Fetcher(dir, quick, "atlal-test/1");
    expect((await f.get(`${base}/flaky.gif`, "asset")).status).toBe(200);
  });
  it("rests once when many images in a row fail, since the archive itself may be down", async () => {
    const f = new Fetcher(dir, { ...quick, baseMs: 150 }, "atlal-test/1");
    const started = Date.now();
    for (let i = 0; i < 5; i++) await f.get(`${base}/broken-row-${i}.gif`, "asset");
    await f.get(`${base}/page?rested`);
    expect(Date.now() - started).toBeGreaterThanOrEqual(145);
  });
  it("still stops for too many requests, even on an image", async () => {
    const f = new Fetcher(dir, quick, "atlal-test/1");
    await expect(f.get(`${base}/busy.gif`, "asset")).rejects.toThrow(/rate limiting/);
  });
  it("treats refused connections as a block, not as a broken image", async () => {
    const f = new Fetcher(dir, quick, "atlal-test/1");
    await expect(f.get("http://127.0.0.1:1/logo.gif", "asset")).rejects.toThrow(/rate limiting/);
  });
  it("still waits patiently for a page", async () => {
    const f = new Fetcher(dir, quick, "atlal-test/1");
    expect((await f.get(`${base}/broken-page`)).status).toBe(503);
    expect(hits["/broken-page"]).toBeGreaterThan(2);
  });
});
