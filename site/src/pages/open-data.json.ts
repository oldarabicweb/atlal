import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { EXPORT_KEY } from "../lib/export";

export const GET: APIRoute = async () => {
  const obj = await env.FILES.get(EXPORT_KEY);
  if (!obj) return new Response("Not found", { status: 404 });
  return new Response(obj.body, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": 'attachment; filename="atlal-open-data.json"',
      "cache-control": "public, max-age=3600",
    },
  });
};
