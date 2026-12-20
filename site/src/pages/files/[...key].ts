import type { APIRoute } from "astro";
import { getFile } from "../../lib/files";

export const GET: APIRoute = async ({ params, request }) => {
  const key = params.key ?? "";
  if (!key.startsWith("shots/")) return new Response("Not found", { status: 404 });
  const cache = (caches as unknown as { default: Cache }).default;
  const hit = await cache.match(request);
  if (hit) return hit;
  const obj = await getFile(key);
  if (!obj) return new Response("Not found", { status: 404 });
  const headers = new Headers({
    "content-type": obj.contentType,
    etag: `"${obj.etag}"`,
    "cache-control": "public, max-age=31536000, immutable",
  });
  if (request.headers.get("if-none-match") === `"${obj.etag}"`) return new Response(null, { status: 304, headers });
  const res = new Response(obj.body, { headers });
  await cache.put(request, res.clone()).catch(() => {});
  return res;
};
