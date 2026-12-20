import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { bearerOk } from "../../../lib/auth";
import { addEvidence } from "../../../lib/evidence";
import { cleanEvidence } from "../../../lib/evidence-rules";

export const POST: APIRoute = async ({ request }) => {
  if (!bearerOk(request)) return new Response("unauthorized", { status: 401 });
  const body = (await request.json().catch(() => null)) as { entry_id?: unknown; items?: unknown } | null;
  const entryId = Number(body?.entry_id);
  if (!Number.isInteger(entryId) || entryId <= 0) return new Response("bad entry_id", { status: 400 });
  const exists = await env.DB.prepare("SELECT 1 FROM entries WHERE id = ?").bind(entryId).first();
  if (!exists) return new Response("no such entry", { status: 404 });
  const items = cleanEvidence(body?.items);
  const added = await addEvidence(entryId, items);
  return new Response(JSON.stringify({ received: items.length, added }), { headers: { "content-type": "application/json" } });
};
