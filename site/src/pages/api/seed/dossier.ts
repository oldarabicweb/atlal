import type { APIRoute } from "astro";
import { bearerOk } from "../../../lib/auth";
import { dossierTargets } from "../../../lib/evidence";

export const GET: APIRoute = async ({ request }) => {
  if (!bearerOk(request)) return new Response("unauthorized", { status: 401 });
  return new Response(JSON.stringify(await dossierTargets()), { headers: { "content-type": "application/json" } });
};
