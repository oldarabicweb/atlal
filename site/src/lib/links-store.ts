import { env } from "cloudflare:workers";
import { linkKey, WIKILINK, type Linkable, type WikiTarget } from "./wikilinks";
import { years } from "./format";
import type { Lang } from "./lang";

const db = () => env.DB;

type IndexRow = { id: number; slug: string; name_ar: string; name_latin: string; name_en: string | null };
let memo: { at: number; rows: IndexRow[] } | null = null;
const MEMO_MS = 60_000;

async function linkIndex(): Promise<IndexRow[]> {
  if (memo && Date.now() - memo.at < MEMO_MS) return memo.rows;
  const r = await db()
    .prepare(
      "SELECT e.id, e.slug, e.name_ar, e.name_latin, (SELECT x.name FROM entry_texts x WHERE x.entry_id = e.id AND x.lang = 'en') AS name_en FROM entries e WHERE e.state = 'published' ORDER BY e.id"
    )
    .all<IndexRow>();
  memo = { at: Date.now(), rows: r.results };
  return memo.rows;
}

function keyMap(rows: IndexRow[]): Map<string, IndexRow> {
  const m = new Map<string, IndexRow>();
  for (const r of rows)
    for (const k of [r.slug, r.name_ar, r.name_latin, r.name_en ?? ""].map(linkKey))
      if (k && !m.has(k)) m.set(k, r);
  return m;
}

function written(mds: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const md of mds)
    for (const m of (md ?? "").replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g, (x) => " ".repeat(x.length)).matchAll(WIKILINK)) {
      const label = m[1].trim();
      const key = linkKey(label);
      if (key && !out.has(key)) out.set(key, label);
    }
  return out;
}

export async function linkTargets(lang: Lang, mds: string[]): Promise<Map<string, WikiTarget>> {
  const keys = [...written(mds).keys()];
  const out = new Map<string, WikiTarget>();
  if (!keys.length) return out;
  const km = keyMap(await linkIndex());
  const hits = new Map<string, number>();
  for (const k of keys) {
    const r = km.get(k);
    if (r) hits.set(k, r.id);
  }
  const ids = [...new Set(hits.values())];
  if (!ids.length) return out;
  const rows = await db()
    .prepare(
      `SELECT e.id, e.slug, e.name_ar, e.name_latin, e.start_year, e.start_approx, e.end_year, e.end_approx, e.still_active,
        ar.summary AS sum_ar, en.name AS name_en, en.summary AS sum_en
       FROM entries e
       LEFT JOIN entry_texts ar ON ar.entry_id = e.id AND ar.lang = 'ar'
       LEFT JOIN entry_texts en ON en.entry_id = e.id AND en.lang = 'en'
       WHERE e.state = 'published' AND e.id IN (${ids.map(() => "?").join(",")})`
    )
    .bind(...ids)
    .all<{
      id: number; slug: string; name_ar: string; name_latin: string; start_year: number | null; start_approx: number; end_year: number | null;
      end_approx: number; still_active: number; sum_ar: string | null; name_en: string | null; sum_en: string | null;
    }>();
  const byId = new Map(
    rows.results.map((r) => {
      const ar = lang === "ar";
      const summary = (ar ? r.sum_ar : r.sum_en) ?? "";
      return [
        r.id,
        {
          slug: r.slug,
          name: ar ? r.name_ar : r.name_en || r.name_latin || r.name_ar,
          years: years(r, lang),
          summary: summary.length > 220 ? `${summary.slice(0, 220).trimEnd()}…` : summary,
        },
      ] as const;
    })
  );
  for (const [k, id] of hits) {
    const t = byId.get(id);
    if (t) out.set(k, t);
  }
  return out;
}

export async function syncLinks(kind: "entry" | "post", id: number, mds: string[]) {
  const stmts = [db().prepare("DELETE FROM links WHERE src_kind = ? AND src_id = ?").bind(kind, id)];
  for (const [key, label] of written(mds))
    stmts.push(db().prepare("INSERT INTO links (src_kind, src_id, target, label) VALUES (?, ?, ?, ?)").bind(kind, id, key, label));
  await db().batch(stmts);
}

export type Backlink = { kind: "entry" | "post"; slug: string; name: string };

export async function backlinks(e: { id: number; slug: string; name_ar: string; name_latin: string; name_en?: string | null }, lang: Lang): Promise<Backlink[]> {
  const keys = [...new Set([e.slug, e.name_ar, e.name_latin, e.name_en ?? ""].map(linkKey).filter(Boolean))];
  if (!keys.length) return [];
  const q = keys.map(() => "?").join(",");
  const r = await db()
    .prepare(
      `SELECT DISTINCT 'entry' AS kind, s.slug, s.name_ar, s.name_latin, (SELECT x.name FROM entry_texts x WHERE x.entry_id = s.id AND x.lang = 'en') AS name_en
         FROM links l JOIN entries s ON l.src_kind = 'entry' AND s.id = l.src_id AND s.state = 'published' AND s.id <> ?
         WHERE l.target IN (${q})
       UNION
       SELECT DISTINCT 'post' AS kind, p.slug, p.title AS name_ar, '' AS name_latin, NULL AS name_en
         FROM links l JOIN posts p ON l.src_kind = 'post' AND p.id = l.src_id AND p.state = 'published'
         WHERE l.target IN (${q})
       ORDER BY kind, name_ar`
    )
    .bind(e.id, ...keys, ...keys)
    .all<{ kind: "entry" | "post"; slug: string; name_ar: string; name_latin: string; name_en: string | null }>();
  return r.results.map((x) => ({ kind: x.kind, slug: x.slug, name: lang === "ar" || x.kind === "post" ? x.name_ar : x.name_en || x.name_latin || x.name_ar }));
}

export type Wanted = { label: string; count: number };

export async function wantedEntries(limit = 30): Promise<Wanted[]> {
  const r = await db()
    .prepare(
      `SELECT l.target, MIN(l.label) AS label, COUNT(*) AS n FROM links l
       LEFT JOIN entries e ON l.src_kind = 'entry' AND e.id = l.src_id
       LEFT JOIN posts p ON l.src_kind = 'post' AND p.id = l.src_id
       WHERE COALESCE(e.state, p.state) = 'published'
       GROUP BY l.target ORDER BY n DESC, label LIMIT 500`
    )
    .all<{ target: string; label: string; n: number }>();
  const km = keyMap(await linkIndex());
  return r.results.filter((x) => !km.has(x.target)).slice(0, limit).map((x) => ({ label: x.label, count: x.n }));
}

export async function linkables(): Promise<Linkable[]> {
  const r = await db()
    .prepare(
      "SELECT e.slug, e.name_ar, e.name_latin, (SELECT x.name FROM entry_texts x WHERE x.entry_id = e.id AND x.lang = 'en') AS name_en FROM entries e WHERE e.state IN ('published', 'draft') ORDER BY e.state DESC, e.id"
    )
    .all<{ slug: string; name_ar: string; name_latin: string; name_en: string | null }>();
  return r.results.map((x) => ({ slug: x.slug, names: [x.name_ar, x.name_latin, x.name_en ?? ""].filter(Boolean) }));
}

export function forgetLinkIndex() {
  memo = null;
}
