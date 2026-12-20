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

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "atlal-fetcher-"));
  server = createServer((req, res) => {
    seen.push(req.headers);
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
});
