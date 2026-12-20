import type { APIRoute } from "astro";
import { domainOf } from "@atlal/shared";
import { bearerOk } from "../../../lib/auth";
import { findEntryByDomain } from "../../../lib/db";

export const GET: APIRoute = async ({ request, url }) => {
  if (!bearerOk(request)) return new Response("unauthorized", { status: 401 });
  const domain = domainOf(url.searchParams.get("domain") ?? "");
  const hit = await findEntryByDomain(domain);
  return new Response(JSON.stringify(hit ? { exists: true, ...hit } : { exists: false }), { headers: { "content-type": "application/json" } });
};
