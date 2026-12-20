import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { bearerOk } from "../../lib/auth";
import { runExport } from "../../lib/export";

export const POST: APIRoute = async ({ request }) => {
  if (!bearerOk(request)) return new Response("unauthorized", { status: 401 });
  const r = await runExport(env.DB, env.FILES);
  return new Response(JSON.stringify(r), { headers: { "content-type": "application/json" } });
};
