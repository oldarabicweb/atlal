import { env } from "cloudflare:workers";
import { checkEntry, type CheckInput, type Finding } from "./checks";
import type { WikidataFacts } from "./wikidata";
import { findMentions } from "./wikilinks";
import { linkables } from "./links-store";

const db = () => env.DB;

export type CheckRow = {
  id: number;
  slug: string;
  name_ar: string;
  name_latin: string;
  state: string;
  wikidata_id: string;
  label: string;
  findings: Finding[];
};

type Raw = Omit<CheckInput, "domains" | "sources" | "facts" | "evidence" | "mentions"> & {
  id: number;
  slug: string;
  name_ar: string;
  name_latin: string;
  state: string;
  domains_json: string;
  sources_json: string;
  evidence_json: string;
  f_inception: number | null;
  f_dissolved: number | null;
  f_websites: string | null;
  f_label: string | null;
};

export async function loadChecks(): Promise<CheckRow[]> {
  const rows = (
    await db()
      .prepare(
        `SELECT e.id, e.slug, e.name_ar, e.name_latin, e.state, e.wikidata_id,
          e.start_year, e.start_approx, e.end_year, e.end_approx, e.still_active, e.status,
          COALESCE(t.summary, '') AS summary, COALESCE(t.story_md, '') AS story_md,
          (SELECT COUNT(*) FROM screenshots s WHERE s.entry_id = e.id) AS screenshots,
          (SELECT CAST(substr(MIN(captured_at), 1, 4) AS INTEGER) FROM archive_links a WHERE a.entry_id = e.id) AS first_capture_year,
          (SELECT CAST(substr(MAX(captured_at), 1, 4) AS INTEGER) FROM archive_links a WHERE a.entry_id = e.id) AS last_capture_year,
          (SELECT json_group_array(domain) FROM entry_urls u WHERE u.entry_id = e.id) AS domains_json,
          (SELECT json_group_array(json_object('text', s.text, 'url', s.url)) FROM sources s WHERE s.entry_id = e.id) AS sources_json,
          (SELECT json_group_array(json_object('state', v.state, 'year', v.year)) FROM evidence v WHERE v.entry_id = e.id) AS evidence_json,
          f.inception AS f_inception, f.dissolved AS f_dissolved, f.websites AS f_websites,
          COALESCE(NULLIF(f.label_ar, ''), f.label_en) AS f_label
         FROM entries e
         LEFT JOIN entry_texts t ON t.entry_id = e.id AND t.lang = 'ar'
         LEFT JOIN wikidata_facts f ON f.entry_id = e.id AND f.qid = e.wikidata_id
         WHERE e.state IN ('draft', 'published')
         ORDER BY e.id`
      )
      .all<Raw>()
  ).results;
  const all = await linkables();
  return rows.map((r) => {
    const facts = r.f_websites === null ? null : { inception: r.f_inception, dissolved: r.f_dissolved, websites: JSON.parse(r.f_websites) as string[] };
    return {
      id: r.id,
      slug: r.slug,
      name_ar: r.name_ar,
      name_latin: r.name_latin,
      state: r.state,
      wikidata_id: r.wikidata_id,
      label: r.f_label ?? "",
      findings: checkEntry({ ...r, domains: JSON.parse(r.domains_json), sources: JSON.parse(r.sources_json), evidence: JSON.parse(r.evidence_json), facts, mentions: findMentions(r.story_md, all, r.slug).filter((m) => m.sure).length }),
    };
  });
}

export async function linkedEntries() {
  return (await db().prepare("SELECT id, wikidata_id FROM entries WHERE wikidata_id <> '' AND state IN ('draft', 'published')").all<{ id: number; wikidata_id: string }>()).results;
}

export async function setWikidata(entryId: number, qid: string) {
  await db().batch([
    db().prepare("UPDATE entries SET wikidata_id = ? WHERE id = ?").bind(qid, entryId),
    db().prepare("DELETE FROM wikidata_facts WHERE entry_id = ?").bind(entryId),
  ]);
}

export async function saveFacts(entryId: number, f: WikidataFacts) {
  await db()
    .prepare(
      `INSERT INTO wikidata_facts (entry_id, qid, label_ar, label_en, inception, dissolved, websites, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT (entry_id) DO UPDATE SET qid = excluded.qid, label_ar = excluded.label_ar, label_en = excluded.label_en, inception = excluded.inception,
         dissolved = excluded.dissolved, websites = excluded.websites, fetched_at = excluded.fetched_at`
    )
    .bind(entryId, f.qid, f.label_ar, f.label_en, f.inception, f.dissolved, JSON.stringify(f.websites))
    .run();
  await db().prepare("UPDATE entries SET wikidata_id = ? WHERE id = ? AND wikidata_id <> ?").bind(f.qid, entryId, f.qid).run();
}
