import { env } from "cloudflare:workers";
import { sourceText, type EvidenceItem } from "./evidence-rules";

const db = () => env.DB;

export type Evidence = EvidenceItem & { id: number; entry_id: number; state: "pending" | "accepted" | "rejected"; created_at: string };
export type DossierTarget = { id: number; slug: string; name_ar: string; name_latin: string; wikidata_id: string; start_year: number | null; domains: string[] };

export async function dossierTargets(): Promise<DossierTarget[]> {
  const rows = (
    await db()
      .prepare(
        `SELECT e.id, e.slug, e.name_ar, e.name_latin, e.wikidata_id, e.start_year,
          (SELECT json_group_array(domain) FROM entry_urls u WHERE u.entry_id = e.id) AS domains_json
         FROM entries e WHERE e.state IN ('draft', 'published') ORDER BY e.id`
      )
      .all<Omit<DossierTarget, "domains"> & { domains_json: string }>()
  ).results;
  return rows.map(({ domains_json, ...r }) => ({ ...r, domains: (JSON.parse(domains_json) as string[]).filter(Boolean) }));
}

export async function addEvidence(entryId: number, items: EvidenceItem[]): Promise<number> {
  if (!items.length) return 0;
  const res = await db().batch(
    items.map((x) =>
      db()
        .prepare("INSERT OR IGNORE INTO evidence (entry_id, kind, quote, url, captured, year, lang) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(entryId, x.kind, x.quote, x.url, x.captured, x.year, x.lang)
    )
  );
  return res.reduce((n, r) => n + (r.meta.changes ?? 0), 0);
}

export async function evidenceSummary() {
  return (
    await db()
      .prepare(
        `SELECT e.id, e.slug, e.name_ar, e.name_latin, e.state,
          SUM(v.state = 'pending') AS pending, SUM(v.state = 'accepted') AS accepted, SUM(v.state = 'rejected') AS rejected
         FROM evidence v JOIN entries e ON e.id = v.entry_id
         GROUP BY e.id ORDER BY pending DESC, e.id`
      )
      .all<{ id: number; slug: string; name_ar: string; name_latin: string; state: string; pending: number; accepted: number; rejected: number }>()
  ).results;
}

export async function entryEvidence(entryId: number): Promise<Evidence[]> {
  return (
    await db()
      .prepare("SELECT * FROM evidence WHERE entry_id = ? ORDER BY CASE kind WHEN 'founding' THEN 0 WHEN 'copyright' THEN 1 WHEN 'about' THEN 2 WHEN 'wikipedia' THEN 3 ELSE 4 END, captured, id")
      .bind(entryId)
      .all<Evidence>()
  ).results;
}

export async function decideEvidence(id: number, state: "accepted" | "rejected" | "pending"): Promise<{ entry_id: number; slug: string; published: boolean } | null> {
  const ev = await db()
    .prepare("SELECT v.*, e.slug, e.state AS entry_state FROM evidence v JOIN entries e ON e.id = v.entry_id WHERE v.id = ?")
    .bind(id)
    .first<Evidence & { slug: string; entry_state: string }>();
  if (!ev) return null;
  const stmts = [db().prepare("UPDATE evidence SET state = ? WHERE id = ?").bind(state, id)];
  if (state === "accepted")
    stmts.push(
      db()
        .prepare("INSERT INTO sources (entry_id, text, url) SELECT ?1, ?2, ?3 WHERE NOT EXISTS (SELECT 1 FROM sources WHERE entry_id = ?1 AND url = ?3)")
        .bind(ev.entry_id, sourceText(ev), ev.url)
    );
  else if (ev.state === "accepted")
    stmts.push(
      db()
        .prepare(
          "DELETE FROM sources WHERE entry_id = ?1 AND url = ?2 AND NOT EXISTS (SELECT 1 FROM evidence WHERE entry_id = ?1 AND url = ?2 AND state = 'accepted' AND id <> ?3)"
        )
        .bind(ev.entry_id, ev.url, ev.id)
    );
  await db().batch(stmts);
  return { entry_id: ev.entry_id, slug: ev.slug, published: ev.entry_state === "published" };
}

export async function entryBrief(id: number) {
  return db()
    .prepare(
      `SELECT e.id, e.slug, e.name_ar, e.name_latin, e.state, e.start_year, e.start_approx,
        COALESCE(t.summary, '') AS summary, COALESCE(t.story_md, '') AS story_md
       FROM entries e LEFT JOIN entry_texts t ON t.entry_id = e.id AND t.lang = 'ar' WHERE e.id = ?`
    )
    .bind(id)
    .first<{ id: number; slug: string; name_ar: string; name_latin: string; state: string; start_year: number | null; start_approx: number; summary: string; story_md: string }>();
}
