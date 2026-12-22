import { env } from "cloudflare:workers";
import { syncLinks } from "./links-store";
import { slugify } from "@atlal/shared";
import { safeLink } from "./format";
import { t, type Key } from "../i18n";
import type { Lang } from "./lang";
export { safeLink };

export type Post = {
  id: number;
  kind: "announcement" | "blog";
  slug: string;
  title: string;
  summary: string;
  body_md: string;
  pinned: number;
  banner: number;
  state: "draft" | "published";
  author_id: number | null;
  author_name: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TeamMember = {
  id: number;
  name: string;
  role_title: string;
  level: string;
  link: string;
  github: string;
  note: string;
  sort: number;
};

export type Settings = { discord_url: string; github_url: string };

export const LEVEL_KEYS = ["founder", "admin", "reviewer", "developer", "translator", "designer", "researcher", "other"] as const;

export function levelLabel(level: string, lang: Lang = "ar"): string {
  return t(`team.level.${level}` as Key, {}, lang);
}

export const LEVELS: [string, string][] = LEVEL_KEYS.map((k) => [k, levelLabel(k)]);

const db = () => env.DB;

const POST_SELECT = `SELECT p.*, u.name AS author_name FROM posts p LEFT JOIN users u ON u.id = p.author_id`;


export async function getChrome(): Promise<{ settings: Settings; banner: Pick<Post, "slug" | "title"> | null }> {
  const [s, b] = await db().batch([
    db().prepare("SELECT key, value FROM settings"),
    db().prepare("SELECT slug, title FROM posts WHERE state = 'published' AND kind = 'announcement' AND banner = 1 ORDER BY published_at DESC LIMIT 1"),
  ]);
  const settings: Settings = { discord_url: "", github_url: "" };
  for (const r of s.results as { key: string; value: string }[]) {
    if (r.key in settings) settings[r.key as keyof Settings] = safeLink(r.value);
  }
  return { settings, banner: (b.results[0] as Pick<Post, "slug" | "title">) ?? null };
}

export async function saveSettings(values: Partial<Settings>) {
  const stmts = Object.entries(values).map(([k, v]) =>
    db().prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(k, safeLink(v ?? ""))
  );
  if (stmts.length) await db().batch(stmts);
}

export async function listPosts(opts: { kind?: "announcement" | "blog"; includeDrafts?: boolean; limit?: number; offset?: number }) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (!opts.includeDrafts) where.push("p.state = 'published'");
  if (opts.kind) {
    where.push("p.kind = ?");
    params.push(opts.kind);
  }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const order = opts.includeDrafts ? "p.state = 'draft' DESC, COALESCE(p.published_at, p.created_at) DESC" : "p.pinned DESC, p.published_at DESC";
  const [rows, count] = await db().batch([
    db().prepare(`${POST_SELECT} ${w} ORDER BY ${order} LIMIT ? OFFSET ?`).bind(...params, opts.limit ?? 20, opts.offset ?? 0),
    db().prepare(`SELECT COUNT(*) AS n FROM posts p ${w}`).bind(...params),
  ]);
  return { items: rows.results as Post[], total: (count.results[0] as { n: number }).n };
}

export async function getPost(by: { slug?: string; id?: number }, includeDraft = false): Promise<Post | null> {
  const p = by.slug
    ? await db().prepare(`${POST_SELECT} WHERE p.slug = ?`).bind(by.slug).first<Post>()
    : await db().prepare(`${POST_SELECT} WHERE p.id = ?`).bind(by.id).first<Post>();
  if (!p || (p.state !== "published" && !includeDraft)) return null;
  return p;
}

export type PostInput = { kind: string; title: string; slug?: string; summary: string; body_md: string; pinned: boolean; banner: boolean; publish: boolean };

async function uniquePostSlug(base: string, exceptId?: number) {
  const root = base || `post-${Date.now()}`;
  let slug = root;
  for (let i = 2; i < 500; i++) {
    const hit = await db().prepare("SELECT id FROM posts WHERE slug = ?").bind(slug).first<{ id: number }>();
    if (!hit || hit.id === exceptId) return slug;
    slug = `${root}-${i}`;
  }
  return `${root}-${Date.now()}`;
}

export async function savePost(input: PostInput, authorId: number, id?: number) {
  const kind = input.kind === "blog" ? "blog" : "announcement";
  const slug = await uniquePostSlug(slugify(input.slug || input.title), id);
  const state = input.publish ? "published" : "draft";
  const banner = kind === "announcement" && input.banner ? 1 : 0;
  if (id) {
    await db()
      .prepare(
        `UPDATE posts SET kind = ?, slug = ?, title = ?, summary = ?, body_md = ?, pinned = ?, banner = ?, state = ?,
          published_at = CASE WHEN ? = 'published' THEN COALESCE(published_at, datetime('now')) ELSE published_at END,
          updated_at = datetime('now') WHERE id = ?`
      )
      .bind(kind, slug, input.title.trim(), input.summary.trim(), input.body_md.trim(), input.pinned ? 1 : 0, banner, state, state, id)
      .run();
  } else {
    const r = await db()
      .prepare(
        `INSERT INTO posts (kind, slug, title, summary, body_md, pinned, banner, state, author_id, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'published' THEN datetime('now') END) RETURNING id`
      )
      .bind(kind, slug, input.title.trim(), input.summary.trim(), input.body_md.trim(), input.pinned ? 1 : 0, banner, state, authorId, state)
      .first<{ id: number }>();
    id = r!.id;
  }
  if (banner) await db().prepare("UPDATE posts SET banner = 0 WHERE id <> ?").bind(id).run();
  await syncLinks("post", id!, state === "published" ? [input.body_md] : []);
  return { id: id!, slug };
}

export async function deletePost(id: number) {
  await db().batch([db().prepare("DELETE FROM links WHERE src_kind = 'post' AND src_id = ?").bind(id), db().prepare("DELETE FROM posts WHERE id = ?").bind(id)]);
}

export async function listTeam(): Promise<TeamMember[]> {
  return (await db().prepare("SELECT * FROM team_members ORDER BY sort, id").all<TeamMember>()).results;
}

export async function getTeamMember(id: number) {
  return db().prepare("SELECT * FROM team_members WHERE id = ?").bind(id).first<TeamMember>();
}

export async function saveTeamMember(m: Omit<TeamMember, "id">, id?: number) {
  const level = LEVELS.some(([k]) => k === m.level) ? m.level : "other";
  const vals = [m.name.trim(), m.role_title.trim(), level, safeLink(m.link), m.github.trim().replace(/^@/, ""), m.note.trim(), m.sort];
  if (id) {
    await db().prepare("UPDATE team_members SET name = ?, role_title = ?, level = ?, link = ?, github = ?, note = ?, sort = ? WHERE id = ?").bind(...vals, id).run();
  } else {
    await db().prepare("INSERT INTO team_members (name, role_title, level, link, github, note, sort) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(...vals).run();
  }
}

export async function deleteTeamMember(id: number) {
  await db().prepare("DELETE FROM team_members WHERE id = ?").bind(id).run();
}

export async function roleMembers() {
  return (
    await db()
      .prepare("SELECT id, name, github_login, role, avatar_key FROM users WHERE role IN ('admin','reviewer') ORDER BY role = 'admin' DESC, created_at")
      .all<{ id: number; name: string; github_login: string | null; role: string; avatar_key: string }>()
  ).results;
}

export async function topContributors(limit = 50) {
  return (
    await db()
      .prepare(
        `SELECT u.id, u.name, u.github_login, COUNT(*) AS n
         FROM submissions s JOIN users u ON u.id = s.user_id
         WHERE s.state = 'accepted' AND s.origin = 'public' AND u.role = 'contributor' AND u.blocked = 0
         GROUP BY u.id ORDER BY n DESC, u.name LIMIT ?`
      )
      .bind(limit)
      .all<{ id: number; name: string; github_login: string | null; n: number }>()
  ).results;
}

export function rankFor(n: number, lang: Lang = "ar"): string {
  return t(n >= 200 ? "rank.top" : n >= 50 ? "rank.active" : n >= 5 ? "rank.member" : "rank.new", {}, lang);
}

export type TeamCard = { name: string; role: string; level: string; link: string; github: string; note: string; avatar: string };

export async function teamGroups(lang: Lang = "ar"): Promise<[string, string, TeamCard[]][]> {
  const [team, roles, pictures] = await Promise.all([
    listTeam(),
    roleMembers(),
    db().prepare("SELECT lower(github_login) AS login, avatar_key FROM users WHERE github_login IS NOT NULL AND avatar_key <> ''").all<{ login: string; avatar_key: string }>(),
  ]);
  const byLogin = new Map(pictures.results.map((p) => [p.login, p.avatar_key]));
  const groups = new Map<string, TeamCard[]>(LEVEL_KEYS.map((k) => [k, []]));
  const listed = new Set<string>();
  for (const m of team) {
    groups.get(m.level)!.push({ name: m.name, role: m.role_title, level: m.level, link: m.link, github: m.github, note: m.note, avatar: m.github ? byLogin.get(m.github.toLowerCase()) ?? "" : "" });
    if (m.github) listed.add(`gh:${m.github.toLowerCase()}`);
    listed.add(`name:${m.name.trim()}`);
  }
  for (const r of roles) {
    if (listed.has(`name:${r.name.trim()}`) || (r.github_login && listed.has(`gh:${r.github_login.toLowerCase()}`))) continue;
    const level = r.role === "admin" ? "admin" : "reviewer";
    groups.get(level)!.push({ name: r.name, role: t(r.role === "admin" ? "team.role.admin" : "team.role.reviewer", {}, lang), level, link: "", github: r.github_login ?? "", note: "", avatar: r.avatar_key });
  }
  return LEVEL_KEYS.map((k) => [k, levelLabel(k, lang), groups.get(k)!] as [string, string, TeamCard[]]).filter(([, , cards]) => cards.length > 0);
}
