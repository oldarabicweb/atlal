// @ts-check
import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import { cacheCloudflare } from "@astrojs/cloudflare/cache";

export default defineConfig({
  site: process.env.SITE_URL ?? "https://atlal.saeed.cool",
  output: "server",
  adapter: cloudflare({ imageService: "passthrough" }),
  cache: { provider: cacheCloudflare() },
  security: { checkOrigin: true },
});
