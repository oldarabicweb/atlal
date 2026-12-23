import { existsSync } from "node:fs";
import sharp from "sharp";
import type { Browser } from "playwright-core";
import { routeFor } from "./pace.ts";
import { RateLimited, type Fetcher } from "./wayback.ts";
import { looksParked } from "./extract.ts";

const MAX_ASSETS = 120;

const CANDIDATES = [process.env.CHROMIUM_PATH, "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"];

export async function openBrowser(): Promise<Browser> {
  const { chromium } = await import("playwright-core");
  const executablePath = CANDIDATES.find((p) => p && existsSync(p));
  if (!executablePath) throw new Error("No Chromium found. Set CHROMIUM_PATH.");
  return chromium.launch({ executablePath, headless: true, handleSIGTERM: false, handleSIGINT: false, handleSIGHUP: false, args: ["--disable-gpu", "--mute-audio"] });
}

export async function capture(browser: Browser, url: string, fetcher: Fetcher): Promise<{ webp: Buffer; width: number; height: number } | null> {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, javaScriptEnabled: true, locale: "ar", serviceWorkers: "block" });
  const page = await ctx.newPage();
  let limited: RateLimited | null = null;
  let assets = 0;
  await ctx.route("**/*", async (route) => {
    const req = route.request();
    const how = routeFor(req.url());
    if (how === "pass") return route.continue();
    if (how === "block" || limited || req.method() !== "GET") return route.abort();
    const main = req.isNavigationRequest();
    if (!main && ++assets > MAX_ASSETS) return route.abort();
    try {
      const r = await fetcher.get(req.url(), main ? "page" : "asset");
      await route.fulfill({ status: r.status, contentType: r.contentType ?? undefined, body: r.body });
    } catch (err) {
      if (err instanceof RateLimited) limited = err;
      await route.abort().catch(() => undefined);
    }
  });
  try {
    await page.goto(url, { waitUntil: "load", timeout: fetcher.loadTimeoutMs }).catch(() => null);
    if (limited) throw limited;
    await page.waitForTimeout(2500);
    const text = await page.evaluate(() => `${document.title} ${document.body?.innerText ?? ""}`).catch(() => "");
    if (looksParked(text)) {
      console.warn("  skipped a parked, placeholder or error page");
      return null;
    }
    const png = await page.screenshot({ type: "png", fullPage: false });
    const img = sharp(png).resize({ width: 1024, withoutEnlargement: true }).webp({ quality: 74 });
    const { data, info } = await img.toBuffer({ resolveWithObject: true });
    const stats = await sharp(data).stats();
    if (stats.channels.every((c) => c.stdev < 2)) return null;
    return { webp: data, width: info.width, height: info.height };
  } catch (err) {
    if (err instanceof RateLimited || !browser.isConnected()) throw err;
    console.warn(`  screenshot failed: ${(err as Error).message}`);
    return null;
  } finally {
    await ctx.close().catch(() => undefined);
  }
}
