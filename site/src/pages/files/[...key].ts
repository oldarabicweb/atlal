import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getFile } from "../../lib/files";
import { canReview } from "../../lib/auth";
import { avatarKeyOwner } from "../../lib/images";

export const GET: APIRoute = async ({ params, request, locals }) => {
  const key = params.key ?? "";
  let isPublic = false;
  if (key.startsWith("avatars/")) {
    const owner = avatarKeyOwner(key);
    const row = owner ? await env.DB.prepare("SELECT 1 AS ok FROM users WHERE id = ? AND avatar_key = ?").bind(owner, key).first<{ ok: number }>() : null;
    if (!row) return new Response("Not found", { status: 404 });
    isPublic = true;
  } else if (key.startsWith("shots/")) {
    const row = await env.DB.prepare("SELECT state FROM screenshots WHERE r2_key = ?").bind(key).first<{ state: string }>();
    if (!row) return new Response("Not found", { status: 404 });
    isPublic = row.state === "accepted";
  } else return new Response("Not found", { status: 404 });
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
