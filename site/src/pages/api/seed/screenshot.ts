import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { bearerOk } from "../../../lib/auth";
import { addScreenshot } from "../../../lib/db";
import { storeShot } from "../../../lib/files";

export const POST: APIRoute = async ({ request, url }) => {
  if (!bearerOk(request)) return new Response("unauthorized", { status: 401 });
  const entryId = Number(url.searchParams.get("entry"));
  const entry = await env.DB.prepare("SELECT id FROM entries WHERE id = ? AND state <> 'removed'").bind(entryId).first();
  if (!entry) return new Response("entry not found", { status: 404 });
  const stored = await storeShot(entryId, await request.arrayBuffer());
  if ("error" in stored) return new Response(stored.error === "size" ? "too large" : "unsupported type", { status: stored.error === "size" ? 413 : 415 });
  const key = stored.key;
  const year = Number(url.searchParams.get("year"));
  await addScreenshot(entryId, {
    r2_key: key,
    caption: url.searchParams.get("caption") ?? "",
    year: year >= 1980 && year <= 2030 ? year : null,
    source_url: url.searchParams.get("source") ?? "",
    width: Number(url.searchParams.get("w")) || undefined,
    height: Number(url.searchParams.get("h")) || undefined,
  });
  return new Response(JSON.stringify({ key }), { headers: { "content-type": "application/json" } });
};
