import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getFile } from "../../lib/files";
import { canReview } from "../../lib/auth";

export const GET: APIRoute = async ({ params, request, locals }) => {
  const key = params.key ?? "";
  if (!key.startsWith("shots/")) return new Response("Not found", { status: 404 });
  const row = await env.DB.prepare("SELECT state FROM screenshots WHERE r2_key = ?").bind(key).first<{ state: string }>();
  if (!row) return new Response("Not found", { status: 404 });
  const isPublic = row.state === "accepted";
  if (!isPublic && !canReview(locals.user)) return new Response("Not found", { status: 404 });

  const cache = (caches as unknown as { default: Cache }).default;
  if (isPublic) {
    const hit = await cache.match(request);
    if (hit) return hit;
  }
  const obj = await getFile(key);
  if (!obj) return new Response("Not found", { status: 404 });
  const headers = new Headers({
    "content-type": obj.contentType,
    etag: `"${obj.etag}"`,
    "cache-control": isPublic ? "public, max-age=86400" : "private, no-store",
  });
  if (request.headers.get("if-none-match") === `"${obj.etag}"`) return new Response(null, { status: 304, headers });
  const res = new Response(obj.body, { headers });
  if (isPublic) await cache.put(request, res.clone()).catch(() => {});
  return res;
};
