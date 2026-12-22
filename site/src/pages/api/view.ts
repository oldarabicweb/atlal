import type { APIRoute } from "astro";
import { sameSite } from "../../lib/reactions";
import { addView } from "../../lib/reactions-store";

export const POST: APIRoute = async ({ request }) => {
  if (!sameSite(request.url, request.headers.get("origin"))) return new Response(null, { status: 403 });
  let slug = "";
  try {
    const body = (await request.json()) as { slug?: unknown };
    slug = typeof body.slug === "string" ? body.slug.slice(0, 200) : "";
  } catch {
    return new Response(null, { status: 400 });
  }
  const views = slug ? await addView(slug) : null;
  if (views === null) return new Response(null, { status: 404 });
  return new Response(JSON.stringify({ views }), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
};
