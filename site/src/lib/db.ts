import { env } from "cloudflare:workers";
import { syncLinks, forgetLinkIndex } from "./links-store";
import type { Lang } from "./lang";
import { normalizeArabic, searchTokens, domainOf, slugify } from "@atlal/shared";
import { deleteFile } from "./files";
import { isLatinName } from "./translation";

export type Term = { id: number; kind: string; slug: string; name_ar: string; name_en: string };
export type Subsection = {
  id: number;
  section_id: number;
  slug: string;
  name_ar: string;
  name_en: string;
  description_ar: string;
  description_en: string;
  icon: string;
  color: string;
  count: number;
  latest_name: string | null;
  latest_latin: string | null;
  latest_en: string | null;
  latest_slug: string | null;
  latest_at: string | null;
};
export type Section = { id: number; slug: string; name_ar: string; name_en: string; subsections: Subsection[] };

export type EntryRow = {
  id: number;
  slug: string;
  subsection_id: number | null;
  type_id: number | null;
  name_ar: string;
  name_latin: string;
  other_names: string;
  start_year: number | null;
  start_approx: number;
  end_year: number | null;
  end_approx: number;
  still_active: number;
  status: string;
  state: string;
  origin: string;
  rev: number;
  views: number;
  created_at: string;
  updated_at: string;
  published_at: string | null;
};

export type EntryDisplay = { lang: string; name: string; name_lang: string; summary: string; story_md: string; translated: boolean; stale: boolean };

export type EntryFull = EntryRow & {
  summary: string;
  story_md: string;
  display: EntryDisplay;
  type: Term | null;
  subsection: { slug: string; name_ar: string; name_en: string; section_slug: string; section_name: string; section_name_en: string } | null;
  terms: Term[];
  urls: { id: number; url: string; domain: string }[];
  archive: { id: number; url: string; captured_at: string; label: string }[];
  screenshots: { id: number; r2_key: string; caption: string; year: number | null; source_url: string }[];
  relations: { kind: string; slug: string; name_ar: string; name_latin: string; name_en: string | null; direction: "out" | "in" }[];
  sources: { id: number; text: string; url: string }[];
  memories: { id: number; author_name: string; body: string; created_at: string }[];
  languages: { lang: string; stale: boolean }[];
};

export type EntryInput = {
  name_ar: string;
  name_latin?: string;
  other_names?: string[];
  slug?: string;
  subsection_id?: number | null;
  type_id?: number | null;
  start_year?: number | null;
  start_approx?: boolean;
  end_year?: number | null;
  end_approx?: boolean;
  still_active?: boolean;
  status?: string;
  summary?: string;
  story_md?: string;
  term_ids?: number[];
  urls?: string[];
  archive?: { url: string; captured_at: string; label: string }[];
  sources?: { text: string; url: string }[];
  relations?: { slug: string; kind: string }[];
};

export type ListFilters = {
  subsection?: number;
  type?: string;
  field?: string;
  country?: string;
  platform?: string;
  status?: string;
  from?: number;
  to?: number;
  sort?: "name" | "year" | "recent";
  match?: string | null;
  lang?: Lang;
  limit?: number;
  offset?: number;
};

export type ListItem = {
  id: number;
  slug: string;
  name_ar: string;
  name_latin: string;
  start_year: number | null;
  start_approx: number;
  end_year: number | null;
  end_approx: number;
  still_active: number;
  status: string;
  type_name: string | null;
  type_name_en: string | null;
  countries_json: string;
  platforms_json: string;
  shots: number;
  memories: number;
  summary: string;
  display_name: string;
  name_lang: string;
  display_summary: string;
  summary_lang: string;
};

const db = () => env.DB;

export async function getTerms(kind?: string): Promise<Term[]> {
  const q = kind
    ? db().prepare("SELECT id, kind, slug, name_ar, name_en FROM terms WHERE kind = ? ORDER BY sort, name_ar").bind(kind)
    : db().prepare("SELECT id, kind, slug, name_ar, name_en FROM terms ORDER BY kind, sort, name_ar");
  return (await q.all<Term>()).results;
}

export async function getTermsWithCounts(kind: string) {
  return (
    await db()
      .prepare(
        `SELECT t.id, t.slug, t.name_ar, t.name_en, COUNT(e.id) AS count
         FROM terms t
         LEFT JOIN (
           SELECT et.term_id AS tid, e.id FROM entry_terms et JOIN entries e ON e.id = et.entry_id AND e.state = 'published'
           UNION ALL
           SELECT e.type_id AS tid, e.id FROM entries e WHERE e.state = 'published'
         ) e ON e.tid = t.id
         WHERE t.kind = ?
         GROUP BY t.id ORDER BY t.sort, t.name_ar`
      )
      .bind(kind)
      .all<{ id: number; slug: string; name_ar: string; name_en: string; count: number }>()
  ).results;
}

export async function getTerm(kind: string, slug: string) {
  return db().prepare("SELECT id, kind, slug, name_ar, name_en FROM terms WHERE kind = ? AND slug = ?").bind(kind, slug).first<Term>();
}

export async function getSections(): Promise<Section[]> {
  const [secs, subs] = await db().batch([
    db().prepare("SELECT id, slug, name_ar, name_en FROM sections ORDER BY sort"),
    db().prepare(
      `SELECT s.id, s.section_id, s.slug, s.name_ar, s.name_en, s.description_ar, s.description_en, s.icon, s.color,
        (SELECT COUNT(*) FROM entries e WHERE e.subsection_id = s.id AND e.state = 'published') AS count,
        l.name_ar AS latest_name, l.name_latin AS latest_latin, (SELECT x.name FROM entry_texts x WHERE x.entry_id = l.id AND x.lang = 'en') AS latest_en, l.slug AS latest_slug, l.published_at AS latest_at
       FROM subsections s
       LEFT JOIN entries l ON l.id = (
         SELECT id FROM entries e WHERE e.subsection_id = s.id AND e.state = 'published' ORDER BY e.published_at DESC LIMIT 1
       )
       ORDER BY s.sort`
    ),
  ]);
  const subsections = subs.results as Subsection[];
  return (secs.results as Omit<Section, "subsections">[]).map((s) => ({
    ...s,
    subsections: subsections.filter((x) => x.section_id === s.id),
  }));
}

export async function getSubsections() {
  return (
    await db()
      .prepare("SELECT s.id, s.slug, s.name_ar, s.name_en, c.name_ar AS section_name, c.name_en AS section_name_en FROM subsections s JOIN sections c ON c.id = s.section_id ORDER BY c.sort, s.sort")
      .all<{ id: number; slug: string; name_ar: string; name_en: string; section_name: string; section_name_en: string }>()
  ).results;
}

export async function getSubsection(slug: string) {
  return db()
    .prepare(
      `SELECT s.id, s.slug, s.name_ar, s.name_en, s.description_ar, s.description_en, s.icon, s.color, c.slug AS section_slug, c.name_ar AS section_name, c.name_en AS section_name_en
       FROM subsections s JOIN sections c ON c.id = s.section_id WHERE s.slug = ?`
    )
    .bind(slug)
    .first<{ id: number; slug: string; name_ar: string; name_en: string; description_ar: string; description_en: string; icon: string; color: string; section_slug: string; section_name: string; section_name_en: string }>();
}

export async function getStats() {
  const r = await db()
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM entries WHERE state = 'published') AS entries,
        (SELECT COUNT(*) FROM screenshots s JOIN entries e ON e.id = s.entry_id WHERE e.state = 'published' AND s.state = 'accepted') AS screenshots,
        (SELECT COUNT(*) FROM memories m JOIN entries e ON e.id = m.entry_id WHERE e.state = 'published' AND m.state = 'accepted') AS memories,
        (SELECT COUNT(*) FROM entry_texts t JOIN entries e ON e.id = t.entry_id WHERE e.state = 'published' AND t.lang <> 'ar') AS translations,
        (SELECT COUNT(DISTINCT lang) FROM entry_texts) AS languages,
        (SELECT COUNT(*) FROM submissions WHERE state = 'pending') AS pending,
        (SELECT MIN(start_year) FROM entries WHERE state = 'published') AS first_year`
    )
    .first<{ entries: number; screenshots: number; memories: number; translations: number; languages: number; pending: number; first_year: number | null }>();
  return r!;
}

const listSelect = (lang: Lang) => `
  SELECT e.id, e.slug, e.name_ar, e.name_latin, e.start_year, e.start_approx, e.end_year, e.end_approx, e.still_active, e.status,
    ty.name_ar AS type_name, ty.name_en AS type_name_en,
    (SELECT json_group_array(json_array(t.name_ar, t.name_en)) FROM entry_terms et JOIN terms t ON t.id = et.term_id WHERE et.entry_id = e.id AND t.kind = 'country') AS countries_json,
    (SELECT json_group_array(json_array(t.name_ar, t.name_en)) FROM entry_terms et JOIN terms t ON t.id = et.term_id WHERE et.entry_id = e.id AND t.kind = 'platform') AS platforms_json,
    (SELECT COUNT(*) FROM screenshots s WHERE s.entry_id = e.id AND s.state = 'accepted') AS shots,
    (SELECT COUNT(*) FROM memories m WHERE m.entry_id = e.id AND m.state = 'accepted') AS memories,
    COALESCE((SELECT summary FROM entry_texts x WHERE x.entry_id = e.id AND x.lang = 'ar'), '') AS summary,
    COALESCE((SELECT NULLIF(x.name, '') FROM entry_texts x WHERE x.entry_id = e.id AND x.lang = '${lang}'), ${lang === "ar" ? "e.name_ar" : "NULLIF(e.name_latin, ''), e.name_ar"}) AS display_name,
    CASE WHEN EXISTS (SELECT 1 FROM entry_texts x WHERE x.entry_id = e.id AND x.lang = '${lang}' AND x.name <> '') THEN '${lang}' WHEN '${lang}' <> 'ar' AND e.name_latin <> '' THEN '' ELSE 'ar' END AS name_lang,
    COALESCE((SELECT NULLIF(x.summary, '') FROM entry_texts x WHERE x.entry_id = e.id AND x.lang = '${lang}'), (SELECT summary FROM entry_texts x WHERE x.entry_id = e.id AND x.lang = 'ar'), '') AS display_summary,
    CASE WHEN EXISTS (SELECT 1 FROM entry_texts x WHERE x.entry_id = e.id AND x.lang = '${lang}' AND x.summary <> '') THEN '${lang}' ELSE 'ar' END AS summary_lang
  FROM entries e LEFT JOIN terms ty ON ty.id = e.type_id`;

export async function listEntries(f: ListFilters): Promise<{ items: ListItem[]; total: number }> {
  const where: string[] = ["e.state = 'published'"];
  const params: unknown[] = [];
  if (f.subsection) {
    where.push("e.subsection_id = ?");
    params.push(f.subsection);
  }
  if (f.type) {
    where.push("ty.slug = ?");
    params.push(f.type);
  }
  for (const kind of ["field", "country", "platform"] as const) {
    const v = f[kind];
    if (v) {
      where.push(`EXISTS (SELECT 1 FROM entry_terms et JOIN terms t ON t.id = et.term_id WHERE et.entry_id = e.id AND t.kind = '${kind}' AND t.slug = ?)`);
      params.push(v);
    }
  }
  if (f.status) {
    where.push("e.status = ?");
    params.push(f.status);
  }
  if (f.from) {
    where.push(
      "COALESCE(e.end_year, CASE WHEN e.still_active = 1 THEN 9999 END, (SELECT CAST(substr(MAX(a.captured_at), 1, 4) AS INTEGER) FROM archive_links a WHERE a.entry_id = e.id), e.start_year) >= ?"
    );
    params.push(f.from);
  }
  if (f.to) {
    where.push("e.start_year <= ?");
    params.push(f.to);
  }
  if (f.match !== undefined) {
    if (!f.match) return { items: [], total: 0 };
    where.push("e.id IN (SELECT entry_id FROM entry_search WHERE entry_search MATCH ?)");
    params.push(f.match);
  }
  const order =
    f.sort === "year" ? "e.start_year IS NULL, e.start_year, e.name_ar" : f.sort === "recent" ? "e.published_at DESC" : "e.name_ar";
  const whereSql = where.join(" AND ");
  const limit = f.limit ?? 50;
  const offset = f.offset ?? 0;
  const [rows, count] = await db().batch([
    db().prepare(`${listSelect(f.lang === "en" ? "en" : "ar")} WHERE ${whereSql} ORDER BY ${order} LIMIT ? OFFSET ?`).bind(...params, limit, offset),
    db().prepare(`SELECT COUNT(*) AS n FROM entries e LEFT JOIN terms ty ON ty.id = e.type_id WHERE ${whereSql}`).bind(...params),
  ]);
  return { items: rows.results as ListItem[], total: (count.results[0] as { n: number }).n };
}

export async function latestEntries(n = 8, lang: Lang = "ar") {
  return (await listEntries({ sort: "recent", limit: n, lang })).items;
}

export async function timelineCounts() {
  return (
    await db()
      .prepare("SELECT start_year AS year, COUNT(*) AS count FROM entries WHERE state = 'published' AND start_year IS NOT NULL GROUP BY start_year ORDER BY start_year")
      .all<{ year: number; count: number }>()
  ).results;
}

export function searchMatch(q: string): string | null {
  const tokens = searchTokens(q)
    .map((t) => t.replace(/"/g, ""))
    .filter(Boolean)
    .slice(0, 8);
  return tokens.length ? tokens.map((t) => `"${t}"*`).join(" AND ") : null;
}

export async function getEntry(by: { slug?: string; id?: number }, opts: { includeDraft?: boolean; lang?: Lang } = {}): Promise<EntryFull | null> {
  const e = by.slug
    ? await db().prepare("SELECT * FROM entries WHERE slug = ?").bind(by.slug).first<EntryRow>()
    : await db().prepare("SELECT * FROM entries WHERE id = ?").bind(by.id).first<EntryRow>();
  if (!e) return null;
  if (e.state === "removed") return null;
  if (e.state !== "published" && !opts.includeDraft) return null;
  const id = e.id;
  const [text, type, sub, terms, urls, archive, shots, relOut, relIn, sources, memories, langs] = await db().batch([
    db().prepare("SELECT summary, story_md FROM entry_texts WHERE entry_id = ? AND lang = 'ar'").bind(id),
    db().prepare("SELECT id, kind, slug, name_ar, name_en FROM terms WHERE id = ?").bind(e.type_id),
    db().prepare(
      "SELECT s.slug, s.name_ar, s.name_en, c.slug AS section_slug, c.name_ar AS section_name, c.name_en AS section_name_en FROM subsections s JOIN sections c ON c.id = s.section_id WHERE s.id = ?"
    ).bind(e.subsection_id),
    db().prepare("SELECT t.id, t.kind, t.slug, t.name_ar, t.name_en FROM entry_terms et JOIN terms t ON t.id = et.term_id WHERE et.entry_id = ? ORDER BY t.kind, t.sort").bind(id),
    db().prepare("SELECT id, url, domain FROM entry_urls WHERE entry_id = ? ORDER BY id").bind(id),
    db().prepare("SELECT id, url, captured_at, label FROM archive_links WHERE entry_id = ? ORDER BY captured_at").bind(id),
    db().prepare("SELECT id, r2_key, caption, year, source_url FROM screenshots WHERE entry_id = ? AND state = 'accepted' ORDER BY sort, year, id").bind(id),
    db().prepare(
      "SELECT r.kind, e.slug, e.name_ar, e.name_latin, (SELECT x.name FROM entry_texts x WHERE x.entry_id = e.id AND x.lang = 'en') AS name_en FROM relations r JOIN entries e ON e.id = r.to_entry WHERE r.from_entry = ? AND e.state = 'published'"
    ).bind(id),
    db().prepare(
      "SELECT r.kind, e.slug, e.name_ar, e.name_latin, (SELECT x.name FROM entry_texts x WHERE x.entry_id = e.id AND x.lang = 'en') AS name_en FROM relations r JOIN entries e ON e.id = r.from_entry WHERE r.to_entry = ? AND e.state = 'published'"
    ).bind(id),
    db().prepare("SELECT id, text, url FROM sources WHERE entry_id = ? ORDER BY id").bind(id),
    db().prepare("SELECT id, author_name, body, created_at FROM memories WHERE entry_id = ? AND state = 'accepted' ORDER BY created_at").bind(id),
    db().prepare("SELECT lang, name, summary, story_md, source_rev FROM entry_texts WHERE entry_id = ? ORDER BY lang = 'ar' DESC, lang").bind(id),
  ]);
  const t = (text.results[0] as { summary: string; story_md: string } | undefined) ?? { summary: "", story_md: "" };
  const texts = langs.results as { lang: string; name: string; summary: string; story_md: string; source_rev: number }[];
  const want = opts.lang ?? "ar";
  const other = want === "ar" ? undefined : texts.find((x) => x.lang === want && x.name);
  const display: EntryDisplay = other
    ? { lang: want, name: other.name, name_lang: want, summary: other.summary, story_md: other.story_md, translated: true, stale: other.source_rev < e.rev }
    : {
        lang: "ar",
        name: want === "ar" ? e.name_ar : e.name_latin || e.name_ar,
        name_lang: want === "ar" || !e.name_latin ? "ar" : "",
        summary: t.summary,
        story_md: t.story_md,
        translated: want === "ar",
        stale: false,
      };
  return {
    ...e,
    summary: t.summary,
    story_md: t.story_md,
    display,
    type: (type.results[0] as Term) ?? null,
    subsection: (sub.results[0] as EntryFull["subsection"]) ?? null,
    terms: terms.results as Term[],
    urls: urls.results as EntryFull["urls"],
    archive: archive.results as EntryFull["archive"],
    screenshots: shots.results as EntryFull["screenshots"],
    relations: [
      ...(relOut.results as Omit<EntryFull["relations"][number], "direction">[]).map((r) => ({ ...r, direction: "out" as const })),
      ...(relIn.results as Omit<EntryFull["relations"][number], "direction">[]).map((r) => ({ ...r, direction: "in" as const })),
    ],
    sources: sources.results as EntryFull["sources"],
    memories: memories.results as EntryFull["memories"],
    languages: texts.map((l) => ({
      lang: l.lang,
      stale: l.lang !== "ar" && l.source_rev < e.rev,
    })),
  };
}

async function uniqueSlug(base: string, exceptId?: number): Promise<string> {
  const root = base || "entry";
  let slug = root;
  for (let i = 2; i < 1000; i++) {
    const hit = await db().prepare("SELECT id FROM entries WHERE slug = ?").bind(slug).first<{ id: number }>();
    if (!hit || hit.id === exceptId) return slug;
    slug = `${root}-${i}`;
  }
  return `${root}-${Date.now()}`;
}

function clean<T>(v: T | undefined | null, fallback: T): T {
  return v === undefined || v === null ? fallback : v;
}

export async function saveEntry(input: EntryInput, opts: { id?: number; userId?: number | null; origin?: string; summary?: string } = {}) {
  const now = new Date().toISOString().replace("T", " ").slice(0, 19);
  const base = slugify(input.slug || input.name_latin || "") || slugify(input.name_ar);
  let id = opts.id;
  const slug = await uniqueSlug(base, id);
  const vals = [
    slug,
    clean(input.subsection_id, null),
    clean(input.type_id, null),
    input.name_ar.trim(),
    clean(input.name_latin, "").trim(),
    clean(input.start_year, null),
    input.start_approx ? 1 : 0,
    clean(input.end_year, null),
    input.end_approx ? 1 : 0,
    input.still_active ? 1 : 0,
    clean(input.status, "unknown"),
  ];
  if (id) {
    await db()
      .prepare(
        `UPDATE entries SET slug=?, subsection_id=?, type_id=?, name_ar=?, name_latin=?, start_year=?, start_approx=?, end_year=?, end_approx=?, still_active=?, status=?, updated_at=?, other_names=COALESCE(?, other_names) WHERE id=?`
      )
      .bind(...vals, now, input.other_names ? input.other_names.join("\n") : null, id)
      .run();
  } else {
    const r = await db()
      .prepare(
        `INSERT INTO entries (slug, subsection_id, type_id, name_ar, name_latin, start_year, start_approx, end_year, end_approx, still_active, status, origin, other_names)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`
      )
      .bind(...vals, opts.origin ?? "admin", (input.other_names ?? []).join("\n"))
      .first<{ id: number }>();
    id = r!.id;
  }
  const stmts: D1PreparedStatement[] = [
    db()
      .prepare(
        `INSERT INTO entry_texts (entry_id, lang, name, summary, story_md, source_rev, updated_at) VALUES (?, 'ar', ?, ?, ?, 0, ?)
         ON CONFLICT(entry_id, lang) DO UPDATE SET name=excluded.name, summary=excluded.summary, story_md=excluded.story_md, updated_at=excluded.updated_at`
      )
      .bind(id, input.name_ar.trim(), clean(input.summary, "").trim(), clean(input.story_md, "").trim(), now),
  ];
  if (input.term_ids) {
    stmts.push(db().prepare("DELETE FROM entry_terms WHERE entry_id = ?").bind(id));
    for (const tid of new Set(input.term_ids)) stmts.push(db().prepare("INSERT INTO entry_terms (entry_id, term_id) VALUES (?, ?)").bind(id, tid));
  }
  if (input.urls) {
    stmts.push(db().prepare("DELETE FROM entry_urls WHERE entry_id = ?").bind(id));
    for (const u of new Set(input.urls.map((x) => x.trim()).filter(Boolean)))
      stmts.push(db().prepare("INSERT INTO entry_urls (entry_id, url, domain) VALUES (?, ?, ?)").bind(id, u, domainOf(u)));
  }
  if (input.archive) {
    stmts.push(db().prepare("DELETE FROM archive_links WHERE entry_id = ?").bind(id));
    for (const a of input.archive)
      stmts.push(db().prepare("INSERT INTO archive_links (entry_id, url, captured_at, label) VALUES (?, ?, ?, ?)").bind(id, a.url, a.captured_at, a.label));
  }
  if (input.sources) {
    stmts.push(db().prepare("DELETE FROM sources WHERE entry_id = ?").bind(id));
    for (const s of input.sources.filter((x) => x.text || x.url))
      stmts.push(db().prepare("INSERT INTO sources (entry_id, text, url) VALUES (?, ?, ?)").bind(id, s.text, s.url));
  }
  if (input.relations) {
    stmts.push(db().prepare("DELETE FROM relations WHERE from_entry = ?").bind(id));
    for (const r of input.relations)
      stmts.push(
        db()
          .prepare("INSERT OR IGNORE INTO relations (from_entry, to_entry, kind) SELECT ?, id, ? FROM entries WHERE slug = ? AND id <> ?")
          .bind(id, r.kind, r.slug, id)
      );
  }
  await db().batch(stmts);
  return { id: id!, slug };
}

export async function reindexEntry(id: number) {
  const e = await getEntry({ id }, { includeDraft: true });
  await db().prepare("DELETE FROM entry_search WHERE entry_id = ?").bind(id).run();
  forgetLinkIndex();
  if (!e || e.state !== "published") {
    await syncLinks("entry", id, []);
    return;
  }
  const extra = await db().prepare("SELECT name, summary, story_md FROM entry_texts WHERE entry_id = ? AND lang <> 'ar'").bind(id).all<{ name: string; summary: string; story_md: string }>();
  await syncLinks("entry", id, [e.story_md, ...extra.results.map((x) => x.story_md)]);
  const parts = [
    e.name_ar,
    e.name_latin,
    e.other_names,
    e.slug.replace(/-/g, " "),
    ...e.urls.map((u) => `${u.domain} ${u.domain.split(".")[0]}`),
    e.type?.name_ar ?? "",
    e.type?.name_en ?? "",
    ...e.terms.map((t) => `${t.name_ar} ${t.name_en}`),
    e.summary,
    e.story_md,
    ...extra.results.flatMap((x) => [x.name, x.summary, x.story_md]),
  ];
  await db().prepare("INSERT INTO entry_search (entry_id, body) VALUES (?, ?)").bind(id, normalizeArabic(parts.join(" "))).run();
}

export async function writeRevision(id: number, userId: number | null, summary: string) {
  const e = await getEntry({ id }, { includeDraft: true });
  if (!e) return;
  const rev = e.rev + 1;
  const { memories: _m, display: _d, ...snapshot } = e;
  await db().batch([
    db().prepare("INSERT INTO revisions (entry_id, rev, user_id, summary, snapshot_json) VALUES (?, ?, ?, ?, ?)").bind(id, rev, userId, summary, JSON.stringify({ ...snapshot, rev })),
    db().prepare("UPDATE entries SET rev = ? WHERE id = ?").bind(rev, id),
    db().prepare("UPDATE entry_texts SET source_rev = ? WHERE entry_id = ? AND lang = 'ar'").bind(rev, id),
  ]);
}

export async function publishEntry(id: number, userId: number | null, summary = "نشر المدخل") {
  await db()
    .prepare("UPDATE entries SET state = 'published', published_at = COALESCE(published_at, datetime('now')), updated_at = datetime('now') WHERE id = ?")
    .bind(id)
    .run();
  await db()
    .prepare("UPDATE submissions SET state = 'accepted', reviewer_id = ?, reviewed_at = datetime('now') WHERE entry_id = ? AND kind = 'entry' AND state = 'pending'")
    .bind(userId, id)
    .run();
  await writeRevision(id, userId, summary);
  const row = await db()
    .prepare("SELECT e.name_ar, e.rev, t.summary, t.story_md FROM entries e LEFT JOIN entry_texts t ON t.entry_id = e.id AND t.lang = 'ar' WHERE e.id = ?")
    .bind(id)
    .first<{ name_ar: string; rev: number; summary: string | null; story_md: string | null }>();
  if (row && isLatinName(row.name_ar))
    await db()
      .prepare("INSERT OR IGNORE INTO entry_texts (entry_id, lang, name, summary, story_md, source_rev) VALUES (?, 'en', ?, ?, ?, ?)")
      .bind(id, row.name_ar, row.summary ?? "", row.story_md ?? "", row.rev)
      .run();
  await reindexEntry(id);
}

export async function getEntryText(id: number, lang: string) {
  return db()
    .prepare("SELECT name, summary, story_md, source_rev FROM entry_texts WHERE entry_id = ? AND lang = ?")
    .bind(id, lang)
    .first<{ name: string; summary: string; story_md: string; source_rev: number }>();
}

export async function unpublishEntry(id: number, userId: number) {
  const e = await db().prepare("SELECT state FROM entries WHERE id = ?").bind(id).first<{ state: string }>();
  if (e?.state !== "published") return false;
  await db().prepare("UPDATE entries SET state = 'draft', published_at = NULL, updated_at = datetime('now') WHERE id = ?").bind(id).run();
  const sub = await db().prepare("SELECT id FROM submissions WHERE entry_id = ? AND kind = 'entry' ORDER BY id DESC LIMIT 1").bind(id).first<{ id: number }>();
  if (sub) await db().prepare("UPDATE submissions SET state = 'pending', reviewer_id = NULL, reviewed_at = NULL, note = '' WHERE id = ?").bind(sub.id).run();
  else await createSubmission("entry", id, "admin", {}, userId);
  await writeRevision(id, userId, "إعادة إلى المسودة");
  await reindexEntry(id);
  return true;
}

export async function rejectSubmission(submissionId: number, userId: number | null, note: string) {
  const s = await db().prepare("SELECT id, kind, entry_id FROM submissions WHERE id = ?").bind(submissionId).first<{ id: number; kind: string; entry_id: number | null }>();
  if (!s) return;
  await db().prepare("UPDATE submissions SET state = 'rejected', reviewer_id = ?, note = ?, reviewed_at = datetime('now') WHERE id = ?").bind(userId, note, submissionId).run();
  if (s.kind === "entry" && s.entry_id) {
    const e = await db().prepare("SELECT state FROM entries WHERE id = ?").bind(s.entry_id).first<{ state: string }>();
    if (e?.state === "draft") {
      await db()
        .prepare("UPDATE submissions SET entry_id = NULL, payload_json = json_set(payload_json, '$.name', (SELECT name_ar FROM entries WHERE id = ?)) WHERE entry_id = ?")
        .bind(s.entry_id, s.entry_id)
        .run();
      await purgeEntry(s.entry_id, note || "رفض المسودة", { deleteRow: true });
    }
  }
}

export type QueueItem = {
  id: number;
  kind: string;
  origin: string;
  needs_arabic: number;
  created_at: string;
  entry_id: number | null;
  entry_slug: string | null;
  entry_state: string | null;
  name_ar: string | null;
  name_latin: string | null;
  start_year: number | null;
  end_year: number | null;
  url: string | null;
  shots: number;
  payload_json: string;
  user_name: string | null;
  user_login: string | null;
  memory_body: string | null;
  shot_key: string | null;
  shot_caption: string | null;
  ar_summary: string | null;
  ar_story: string | null;
};

export async function listQueue(): Promise<QueueItem[]> {
  return (
    await db()
      .prepare(
        `SELECT s.id, s.kind, s.origin, s.needs_arabic, s.created_at, s.entry_id, s.payload_json,
          e.slug AS entry_slug, e.state AS entry_state, e.name_ar, e.name_latin, e.start_year, e.end_year,
          u.name AS user_name, u.github_login AS user_login,
          (SELECT url FROM entry_urls x WHERE x.entry_id = e.id ORDER BY id LIMIT 1) AS url,
          (SELECT COUNT(*) FROM screenshots x WHERE x.entry_id = e.id) AS shots,
          CASE WHEN s.kind = 'memory' THEN (SELECT body FROM memories m WHERE m.id = s.target_id) END AS memory_body,
          CASE WHEN s.kind = 'screenshot' THEN (SELECT r2_key FROM screenshots x WHERE x.id = s.target_id) END AS shot_key,
          CASE WHEN s.kind = 'screenshot' THEN (SELECT caption FROM screenshots x WHERE x.id = s.target_id) END AS shot_caption,
          CASE WHEN s.kind = 'translation' THEN (SELECT summary FROM entry_texts x WHERE x.entry_id = s.entry_id AND x.lang = 'ar') END AS ar_summary,
          CASE WHEN s.kind = 'translation' THEN (SELECT story_md FROM entry_texts x WHERE x.entry_id = s.entry_id AND x.lang = 'ar') END AS ar_story
         FROM submissions s LEFT JOIN entries e ON e.id = s.entry_id LEFT JOIN users u ON u.id = s.user_id
         WHERE s.state = 'pending' ORDER BY s.created_at, s.id LIMIT 300`
      )
      .all<QueueItem>()
  ).results;
}

export async function createSubmission(kind: string, entryId: number | null, origin: string, payload: unknown, userId: number | null = null) {
  await db()
    .prepare("INSERT INTO submissions (kind, entry_id, origin, payload_json, user_id) VALUES (?, ?, ?, ?, ?)")
    .bind(kind, entryId, origin, JSON.stringify(payload ?? {}), userId)
    .run();
}

export async function findEntryByDomain(domain: string) {
  return db()
    .prepare("SELECT e.id, e.slug, e.state FROM entry_urls u JOIN entries e ON e.id = u.entry_id WHERE u.domain = ? AND e.state <> 'removed' LIMIT 1")
    .bind(domain)
    .first<{ id: number; slug: string; state: string }>();
}

export async function addScreenshot(entryId: number, s: { r2_key: string; caption?: string; year?: number | null; source_url?: string; width?: number; height?: number }, userId: number | null = null) {
  await db()
    .prepare("INSERT INTO screenshots (entry_id, r2_key, caption, year, source_url, width, height, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(entryId, s.r2_key, s.caption ?? "", s.year ?? null, s.source_url ?? "", s.width ?? null, s.height ?? null, userId)
    .run();
}

export async function updateScreenshots(entryId: number, items: { id: number; caption: string; year: number | null; remove: boolean }[]) {
  const stmts: D1PreparedStatement[] = [];
  for (const it of items) {
    if (it.remove) {
      const row = await db().prepare("SELECT r2_key FROM screenshots WHERE id = ? AND entry_id = ?").bind(it.id, entryId).first<{ r2_key: string }>();
      if (row) await deleteFile(row.r2_key);
      stmts.push(db().prepare("DELETE FROM screenshots WHERE id = ? AND entry_id = ?").bind(it.id, entryId));
    } else {
      stmts.push(db().prepare("UPDATE screenshots SET caption = ?, year = ? WHERE id = ? AND entry_id = ?").bind(it.caption, it.year, it.id, entryId));
    }
  }
  if (stmts.length) await db().batch(stmts);
}

export async function purgeEntry(id: number, note: string, opts: { deleteRow?: boolean } = {}) {
  const shots = await db().prepare("SELECT r2_key FROM screenshots WHERE entry_id = ?").bind(id).all<{ r2_key: string }>();
  for (const s of shots.results) await deleteFile(s.r2_key);
  if (opts.deleteRow) {
    await db().batch([
      db().prepare("DELETE FROM entry_search WHERE entry_id = ?").bind(id),
      db().prepare("DELETE FROM links WHERE src_kind = 'entry' AND src_id = ?").bind(id),
      db().prepare("DELETE FROM submissions WHERE entry_id = ?").bind(id),
      db().prepare("DELETE FROM entries WHERE id = ?").bind(id),
    ]);
    return;
  }
  await db().batch([
    db().prepare("DELETE FROM entry_search WHERE entry_id = ?").bind(id),
    db().prepare("DELETE FROM links WHERE src_kind = 'entry' AND src_id = ?").bind(id),
    db().prepare("DELETE FROM screenshots WHERE entry_id = ?").bind(id),
    db().prepare("DELETE FROM memories WHERE entry_id = ?").bind(id),
    db().prepare("DELETE FROM entry_texts WHERE entry_id = ?").bind(id),
    db().prepare("DELETE FROM entry_urls WHERE entry_id = ?").bind(id),
    db().prepare("DELETE FROM archive_links WHERE entry_id = ?").bind(id),
    db().prepare("DELETE FROM sources WHERE entry_id = ?").bind(id),
    db().prepare("DELETE FROM evidence WHERE entry_id = ?").bind(id),
    db().prepare("DELETE FROM relations WHERE from_entry = ? OR to_entry = ?").bind(id, id),
    db().prepare("UPDATE revisions SET snapshot_json = '{}', removal_note = ? WHERE entry_id = ?").bind(note, id),
    db().prepare("UPDATE submissions SET payload_json = '{}', note = ? WHERE entry_id = ?").bind(note, id),
    db().prepare("UPDATE entries SET state = 'removed', name_ar = '', name_latin = '', updated_at = datetime('now') WHERE id = ?").bind(id),
  ]);
}

export async function redactText(id: number, needle: string, note: string) {
  if (!needle) return 0;
  const mask = "[محذوف]";
  const stmts = [
    db().prepare("UPDATE entry_texts SET name = REPLACE(name, ?1, ?2), summary = REPLACE(summary, ?1, ?2), story_md = REPLACE(story_md, ?1, ?2) WHERE entry_id = ?3").bind(needle, mask, id),
    db().prepare("UPDATE memories SET body = REPLACE(body, ?1, ?2) WHERE entry_id = ?3").bind(needle, mask, id),
    db().prepare("UPDATE sources SET text = REPLACE(text, ?1, ?2), url = REPLACE(url, ?1, ?2) WHERE entry_id = ?3").bind(needle, mask, id),
    db().prepare("UPDATE evidence SET quote = REPLACE(quote, ?1, ?2), url = REPLACE(url, ?1, ?2) WHERE entry_id = ?3").bind(needle, mask, id),
    db().prepare("UPDATE screenshots SET caption = REPLACE(caption, ?1, ?2) WHERE entry_id = ?3").bind(needle, mask, id),
    db()
      .prepare("UPDATE revisions SET snapshot_json = REPLACE(snapshot_json, ?1, ?2), removal_note = COALESCE(removal_note || ' | ', '') || ?4 WHERE entry_id = ?3 AND INSTR(snapshot_json, ?1) > 0")
      .bind(needle, mask, id, note),
    db().prepare("UPDATE submissions SET payload_json = REPLACE(payload_json, ?1, ?2) WHERE entry_id = ?3").bind(needle, mask, id),
  ];
  await db().batch(stmts);
  await reindexEntry(id);
  return 1;
}
