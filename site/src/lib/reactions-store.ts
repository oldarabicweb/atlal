import { env } from "cloudflare:workers";
import type { Reaction } from "./reactions";

const db = () => env.DB;

export type Reactions = { likes: number; liked: boolean; faved: boolean };

export async function reactionsFor(entryId: number, userId: number | null): Promise<Reactions> {
  const row = await db()
    .prepare(
      `SELECT (SELECT COUNT(*) FROM likes WHERE entry_id = ?1) AS likes,
        EXISTS (SELECT 1 FROM likes WHERE entry_id = ?1 AND user_id = ?2) AS liked,
        EXISTS (SELECT 1 FROM favorites WHERE entry_id = ?1 AND user_id = ?2) AS faved`
    )
    .bind(entryId, userId ?? 0)
    .first<{ likes: number; liked: number; faved: number }>();
  return { likes: row?.likes ?? 0, liked: !!row?.liked, faved: !!row?.faved };
}

export async function setReaction(userId: number, entryId: number, r: Reaction) {
  const table = r.kind === "like" ? "likes" : "favorites";
  await db()
    .prepare(r.on ? `INSERT OR IGNORE INTO ${table} (user_id, entry_id) VALUES (?, ?)` : `DELETE FROM ${table} WHERE user_id = ? AND entry_id = ?`)
    .bind(userId, entryId)
    .run();
}

export async function addView(slug: string): Promise<number | null> {
  const row = await db()
    .prepare("UPDATE entries SET views = views + 1 WHERE slug = ? AND state = 'published' RETURNING views")
    .bind(slug)
    .first<{ views: number }>();
  return row?.views ?? null;
}

export type Favorite = { slug: string; name_ar: string; name_latin: string; name_en: string | null; start_year: number | null; start_approx: number; end_year: number | null; end_approx: number; still_active: number };

export async function listFavorites(userId: number): Promise<Favorite[]> {
  return (
    await db()
      .prepare(
        `SELECT e.slug, e.name_ar, e.name_latin, e.start_year, e.start_approx, e.end_year, e.end_approx, e.still_active,
          (SELECT x.name FROM entry_texts x WHERE x.entry_id = e.id AND x.lang = 'en') AS name_en
         FROM favorites f JOIN entries e ON e.id = f.entry_id
         WHERE f.user_id = ? AND e.state = 'published'
         ORDER BY f.created_at DESC`
      )
      .bind(userId)
      .all<Favorite>()
  ).results;
}

export async function removeFavorite(userId: number, slug: string) {
  await db().prepare("DELETE FROM favorites WHERE user_id = ? AND entry_id = (SELECT id FROM entries WHERE slug = ?)").bind(userId, slug).run();
}
