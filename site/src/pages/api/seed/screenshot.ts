import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { bearerOk } from "../../../lib/auth";
import { addScreenshot } from "../../../lib/db";
import { putFile } from "../../../lib/files";

export const POST: APIRoute = async ({ request, url }) => {
  if (!bearerOk(request)) return new Response("unauthorized", { status: 401 });
  const entryId = Number(url.searchParams.get("entry"));
  const entry = await env.DB.prepare("SELECT id FROM entries WHERE id = ? AND state <> 'removed'").bind(entryId).first();
  if (!entry) return new Response("entry not found", { status: 404 });
  const type = request.headers.get("content-type") ?? "";
  if (!/^image\/(webp|png|jpeg)$/.test(type)) return new Response("unsupported type", { status: 415 });
  const buf = await request.arrayBuffer();
  if (buf.byteLength > 2 * 1024 * 1024) return new Response("too large", { status: 413 });
  const ext = type.split("/")[1].replace("jpeg", "jpg");
  const key = `shots/${entryId}/${crypto.randomUUID()}.${ext}`;
  await putFile(key, buf, type);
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
