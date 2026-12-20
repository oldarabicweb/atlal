import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { domainOf, SCOPE_END_YEAR } from "@atlal/shared";
import { bearerOk } from "../../../lib/auth";
import { saveEntry, createSubmission, findEntryByDomain } from "../../../lib/db";

type SeedEntry = {
  name_ar?: string;
  name_latin?: string;
  urls: string[];
  start_year?: number | null;
  end_year?: number | null;
  status?: string;
  subsection?: string;
  type?: string;
  fields?: string[];
  countries?: string[];
  platforms?: string[];
  summary?: string;
  story_md?: string;
  archive?: { url: string; captured_at: string; label: string }[];
  sources?: { text: string; url: string }[];
  needs_arabic?: boolean;
};

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

export const POST: APIRoute = async ({ request }) => {
  if (!bearerOk(request)) return json({ error: "unauthorized" }, 401);
  const body = (await request.json()) as SeedEntry;
  if (!Array.isArray(body.urls) || body.urls.length === 0) return json({ error: "urls required" }, 400);
  if (body.start_year && body.start_year >= SCOPE_END_YEAR) return json({ error: "out of scope", start_year: body.start_year }, 422);

  const domain = domainOf(body.urls[0]);
  const existing = await findEntryByDomain(domain);
  if (existing) return json({ exists: true, id: existing.id, slug: existing.slug, state: existing.state });

  const slugs = [
    ...(body.type ? [["type", body.type]] : []),
    ...(body.fields ?? []).map((s) => ["field", s]),
    ...(body.countries ?? []).map((s) => ["country", s]),
    ...(body.platforms ?? []).map((s) => ["platform", s]),
  ];
  const termRows = slugs.length
    ? (
        await env.DB.prepare(`SELECT id, kind, slug FROM terms WHERE ${slugs.map(() => "(kind = ? AND slug = ?)").join(" OR ")}`)
          .bind(...slugs.flat())
          .all<{ id: number; kind: string; slug: string }>()
      ).results
    : [];
  const typeId = termRows.find((t) => t.kind === "type")?.id ?? null;
  const sub = body.subsection
    ? await env.DB.prepare("SELECT id FROM subsections WHERE slug = ?").bind(body.subsection).first<{ id: number }>()
    : null;

  const { id, slug } = await saveEntry(
    {
      name_ar: body.name_ar?.trim() || domain,
      name_latin: body.name_latin ?? "",
      slug: body.name_latin || domain.replace(/\./g, "-"),
      subsection_id: sub?.id ?? null,
      type_id: typeId,
      start_year: body.start_year ?? null,
      start_approx: true,
      end_year: body.end_year ?? null,
      end_approx: true,
      status: body.status ?? "archived",
      summary: body.summary ?? "",
      story_md: body.story_md ?? "",
      term_ids: termRows.filter((t) => t.kind !== "type").map((t) => t.id),
      urls: body.urls,
      archive: body.archive ?? [],
      sources: body.sources ?? [],
    },
    { origin: "seeded" }
  );
  await createSubmission("entry", id, "seeded", { domain });
  if (body.needs_arabic) await env.DB.prepare("UPDATE submissions SET needs_arabic = 1 WHERE entry_id = ?").bind(id).run();
  return json({ created: true, id, slug });
};
