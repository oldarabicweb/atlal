import { handle } from "@astrojs/cloudflare/handler";
import { runExport } from "./lib/export";

export default {
  fetch: handle,
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runExport(env.DB, env.FILES));
  },
} satisfies ExportedHandler<Env>;
