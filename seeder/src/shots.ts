import { existsSync } from "node:fs";
import sharp from "sharp";
import type { Browser } from "playwright-core";

const CANDIDATES = [process.env.CHROMIUM_PATH, "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"];

export async function openBrowser(): Promise<Browser> {
  const { chromium } = await import("playwright-core");
  const executablePath = CANDIDATES.find((p) => p && existsSync(p));
  if (!executablePath) throw new Error("No Chromium found. Set CHROMIUM_PATH.");
  return chromium.launch({ executablePath, headless: true, args: ["--disable-gpu", "--mute-audio"] });
}

export async function capture(browser: Browser, url: string): Promise<{ webp: Buffer; width: number; height: number } | null> {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, javaScriptEnabled: true, locale: "ar" });
  const page = await ctx.newPage();
  try {
    await page.goto(url, { waitUntil: "load", timeout: 60_000 }).catch(() => null);
    await page.waitForTimeout(2500);
    const png = await page.screenshot({ type: "png", fullPage: false });
    const img = sharp(png).resize({ width: 1024, withoutEnlargement: true }).webp({ quality: 74 });
    const { data, info } = await img.toBuffer({ resolveWithObject: true });
    const stats = await sharp(data).stats();
    if (stats.channels.every((c) => c.stdev < 2)) return null;
    return { webp: data, width: info.width, height: info.height };
  } catch (err) {
    console.warn(`  screenshot failed: ${(err as Error).message}`);
    return null;
  } finally {
    await ctx.close();
  }
}
