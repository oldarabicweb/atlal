import { env } from "cloudflare:workers";
import { domainOf, SCOPE_END_YEAR, normalizeArabic } from "@atlal/shared";
import { saveEntry, createSubmission, findEntryByDomain, rejectSubmission, reindexEntry, type EntryInput } from "./db";
import { checkTranslation, isLatinName, isTranslationLang, type TranslationText } from "./translation";
import { storeShot, deleteFile, MAX_IMAGE } from "./files";
import { safeLink } from "./format";
import type { Msg } from "../i18n";
import { STORED, RESERVED_NAMES } from "./stored";
import type { SessionUser } from "./auth";

const db = () => env.DB;

export const MAX_PENDING = 30;

export type Result = { ok: true; id?: number } | { ok: false; errors: Msg[] };

export async function pendingCount(userId: number) {
  const r = await db().prepare("SELECT COUNT(*) AS n FROM submissions WHERE user_id = ? AND state = 'pending'").bind(userId).first<{ n: number }>();
  return r?.n ?? 0;
}

async function guard(user: SessionUser | null): Promise<Msg | null> {
  if (!user) return { key: "contrib.login_first" };
  if (user.blocked) return { key: "contrib.blocked" };
  if ((await pendingCount(user.id)) >= MAX_PENDING) return { key: "contrib.too_many", vars: { n: MAX_PENDING } };
  return null;
}

async function entryOk(entryId: number) {
  return db().prepare("SELECT id, slug FROM entries WHERE id = ? AND state = 'published'").bind(entryId).first<{ id: number; slug: string }>();
}

export type PublicEntry = {
  name: string;
  name_latin: string;
  urls: string[];
  subsection_id: number | null;
  type_id: number | null;
  start_year: number | null;
  end_year: number | null;
  still_active: boolean;
  summary: string;
  story_md: string;
  sources: string[];
  note: string;
};

export async function submitEntry(user: SessionUser | null, p: PublicEntry): Promise<Result> {
  const g = await guard(user);
  if (g) return { ok: false, errors: [g] };
  const errors: Msg[] = [];
  if (!p.name.trim()) errors.push({ key: "contrib.name_required" });
  if (p.name.length > 200 || p.name_latin.length > 200) errors.push({ key: "contrib.name_long" });
  if (p.summary.length > 600) errors.push({ key: "contrib.summary_long" });
  if (p.story_md.length > 20000) errors.push({ key: "contrib.story_long" });
  if (p.note.length > 2000) errors.push({ key: "contrib.note_long" });
  if (p.urls.length > 10) errors.push({ key: "contrib.urls_many" });
  const badUrl = p.urls.find((u) => !/^https?:\/\/[^\s]+\.[^\s]+/i.test(u));
  if (badUrl) errors.push({ key: "contrib.url_bad", vars: { url: badUrl } });
  if (p.start_year && (p.start_year < 1980 || p.start_year > 2030)) errors.push({ key: "contrib.start_bad" });
  if (p.end_year && p.start_year && p.end_year < p.start_year) errors.push({ key: "contrib.end_before" });
  if (p.start_year && p.start_year >= SCOPE_END_YEAR)
    errors.push({ key: "contrib.out_of_scope" });
  if (errors.length) return { ok: false, errors };

  for (const u of p.urls) {
    const hit = await findEntryByDomain(domainOf(u));
    if (hit?.state === "published") return { ok: false, errors: [{ key: "contrib.exists", vars: { path: `/e/${hit.slug}` } }] };
    if (hit) return { ok: false, errors: [{ key: "contrib.pending_dup" }] };
  }

  const name = p.name.trim();
  const input: EntryInput = {
    name_ar: name,
    name_latin: p.name_latin.trim(),
    slug: p.name_latin.trim() || (p.urls[0] ? domainOf(p.urls[0]).replace(/\./g, "-") : ""),
    subsection_id: p.subsection_id,
    type_id: p.type_id,
    start_year: p.start_year,
    start_approx: true,
    end_year: p.end_year,
    end_approx: true,
    still_active: p.still_active,
    status: p.still_active ? "alive" : "unknown",
    summary: p.summary.trim(),
    story_md: p.story_md.trim(),
    term_ids: [],
    urls: p.urls,
    archive: [],
    sources: p.sources.map((l) => (/^https?:/.test(l) ? { text: "", url: l } : { text: l, url: "" })),
    relations: [],
  };
  const { id } = await saveEntry(input, { userId: user!.id, origin: "public", summary: STORED.publicSuggestion });
  await createSubmission("entry", id, "public", { note: p.note.trim() }, user!.id);
  if (isLatinName(name)) await db().prepare("UPDATE submissions SET needs_arabic = 1 WHERE entry_id = ? AND kind = 'entry'").bind(id).run();
  return { ok: true, id };
}

export async function addMemory(user: SessionUser | null, entryId: number, body: string): Promise<Result> {
  const g = await guard(user);
  if (g) return { ok: false, errors: [g] };
  const text = body.trim();
  if (text.length < 20) return { ok: false, errors: [{ key: "contrib.memory_short" }] };
  if (text.length > 5000) return { ok: false, errors: [{ key: "contrib.memory_long" }] };
  const e = await entryOk(entryId);
  if (!e) return { ok: false, errors: [{ key: "contrib.no_entry" }] };
  const lang = isLatinName(text) ? "other" : "ar";
  const m = await db()
    .prepare("INSERT INTO memories (entry_id, user_id, author_name, lang, body) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind(entryId, user!.id, user!.name, lang, text)
    .first<{ id: number }>();
  await db()
    .prepare("INSERT INTO submissions (kind, entry_id, target_id, origin, payload_json, user_id) VALUES ('memory', ?, ?, 'public', '{}', ?)")
    .bind(entryId, m!.id, user!.id)
    .run();
  return { ok: true };
}

export async function addPublicScreenshot(
  user: SessionUser | null,
  entryId: number,
  file: File,
  meta: { caption: string; year: number | null; source_url: string }
): Promise<Result> {
  const g = await guard(user);
  if (g) return { ok: false, errors: [g] };
  if (!file || file.size === 0) return { ok: false, errors: [{ key: "contrib.pick_image" }] };
  if (file.size > MAX_IMAGE) return { ok: false, errors: [{ key: "contrib.image_big" }] };
  if (meta.source_url.trim() && !safeLink(meta.source_url)) return { ok: false, errors: [{ key: "contrib.source_bad" }] };
  const e = await entryOk(entryId);
  if (!e) return { ok: false, errors: [{ key: "contrib.no_entry" }] };
  const stored = await storeShot(entryId, await file.arrayBuffer());
  if ("error" in stored) return { ok: false, errors: [{ key: stored.error === "size" ? "contrib.image_big" : "contrib.image_type" }] };
  const key = stored.key;
  const s = await db()
    .prepare("INSERT INTO screenshots (entry_id, r2_key, caption, year, source_url, user_id, state) VALUES (?, ?, ?, ?, ?, ?, 'pending') RETURNING id")
    .bind(entryId, key, meta.caption.trim().slice(0, 300), meta.year, meta.source_url.trim(), user!.id)
    .first<{ id: number }>();
  await db()
    .prepare("INSERT INTO submissions (kind, entry_id, target_id, origin, payload_json, user_id) VALUES ('screenshot', ?, ?, 'public', '{}', ?)")
    .bind(entryId, s!.id, user!.id)
    .run();
  return { ok: true };
}

export async function suggestEdit(user: SessionUser | null, entryId: number, note: string): Promise<Result> {
  const g = await guard(user);
  if (g) return { ok: false, errors: [g] };
  const text = note.trim();
  if (text.length < 10) return { ok: false, errors: [{ key: "contrib.edit_short" }] };
  if (text.length > 3000) return { ok: false, errors: [{ key: "contrib.edit_long" }] };
  const e = await entryOk(entryId);
  if (!e) return { ok: false, errors: [{ key: "contrib.no_entry" }] };
  await createSubmission("edit", entryId, "public", { note: text }, user!.id);
  return { ok: true };
}

export async function submitTranslation(user: SessionUser | null, entryId: number, lang: string, t: TranslationText): Promise<Result> {
  const g = await guard(user);
  if (g) return { ok: false, errors: [g] };
  const errors = checkTranslation(lang, t);
  if (errors.length) return { ok: false, errors };
  const e = await db().prepare("SELECT id, rev FROM entries WHERE id = ? AND state = 'published'").bind(entryId).first<{ id: number; rev: number }>();
  if (!e) return { ok: false, errors: [{ key: "contrib.no_entry" }] };
  const payload = { lang, name: t.name.trim(), summary: t.summary.trim(), story_md: t.story_md.trim(), source_rev: e.rev };
  await createSubmission("translation", entryId, "public", payload, user!.id);
  return { ok: true };
}

export async function acceptSubmission(id: number, reviewerId: number): Promise<string | null> {
  const s = await db()
    .prepare("SELECT kind, entry_id, target_id, payload_json FROM submissions WHERE id = ? AND state = 'pending'")
    .bind(id)
    .first<{ kind: string; entry_id: number | null; target_id: number | null; payload_json: string }>();
  if (!s || s.kind === "entry") return null;
  const stmts = [db().prepare("UPDATE submissions SET state = 'accepted', reviewer_id = ?, reviewed_at = datetime('now') WHERE id = ?").bind(reviewerId, id)];
  if (s.kind === "memory") stmts.push(db().prepare("UPDATE memories SET state = 'accepted' WHERE id = ?").bind(s.target_id));
  if (s.kind === "screenshot") stmts.push(db().prepare("UPDATE screenshots SET state = 'accepted' WHERE id = ?").bind(s.target_id));
  const tr = s.kind === "translation" ? (JSON.parse(s.payload_json) as TranslationText & { lang: string; source_rev: number }) : null;
  if (tr && s.entry_id && isTranslationLang(tr.lang))
    stmts.push(
      db()
        .prepare(
          `INSERT INTO entry_texts (entry_id, lang, name, summary, story_md, source_rev, updated_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT (entry_id, lang) DO UPDATE SET name = excluded.name, summary = excluded.summary, story_md = excluded.story_md, source_rev = excluded.source_rev, updated_at = excluded.updated_at`
        )
        .bind(s.entry_id, tr.lang, tr.name, tr.summary, tr.story_md, tr.source_rev)
    );
  await db().batch(stmts);
  if (tr && s.entry_id) await reindexEntry(s.entry_id);
  const e = s.entry_id ? await db().prepare("SELECT slug FROM entries WHERE id = ?").bind(s.entry_id).first<{ slug: string }>() : null;
  return e?.slug ?? null;
}

export async function discardTarget(kind: string, targetId: number | null) {
  if (!targetId) return;
  if (kind === "memory") await db().prepare("DELETE FROM memories WHERE id = ?").bind(targetId).run();
  if (kind === "screenshot") {
    const row = await db().prepare("SELECT r2_key FROM screenshots WHERE id = ?").bind(targetId).first<{ r2_key: string }>();
    if (row) await deleteFile(row.r2_key);
    await db().prepare("DELETE FROM screenshots WHERE id = ?").bind(targetId).run();
  }
}

export async function rejectAny(id: number, reviewerId: number, note: string) {
  const s = await db().prepare("SELECT kind, target_id FROM submissions WHERE id = ? AND state = 'pending'").bind(id).first<{ kind: string; target_id: number | null }>();
  if (!s) return;
  await discardTarget(s.kind, s.target_id);
  await rejectSubmission(id, reviewerId, note);
}

export async function entrySubmitter(entryId: number) {
  return db()
    .prepare(
      "SELECT u.name, u.github_login FROM submissions s JOIN users u ON u.id = s.user_id WHERE s.entry_id = ? AND s.kind = 'entry' AND s.origin = 'public' ORDER BY s.id LIMIT 1"
    )
    .bind(entryId)
    .first<{ name: string; github_login: string | null }>();
}

export type MySubmission = {
  id: number;
  kind: string;
  state: string;
  note: string;
  created_at: string;
  reviewed_at: string | null;
  entry_slug: string | null;
  entry_name: string | null;
  entry_state: string | null;
};

export async function mySubmissions(userId: number) {
  return (
    await db()
      .prepare(
        `SELECT s.id, s.kind, s.state, s.note, s.created_at, s.reviewed_at, e.slug AS entry_slug, COALESCE(e.name_ar, json_extract(s.payload_json, '$.name')) AS entry_name, e.state AS entry_state
         FROM submissions s LEFT JOIN entries e ON e.id = s.entry_id
         WHERE s.user_id = ? ORDER BY s.id DESC LIMIT 200`
      )
      .bind(userId)
      .all<MySubmission>()
  ).results;
}

export type Member = {
  id: number;
  name: string;
  avatar_key: string;
  github_login: string | null;
  has_google: number;
  role: string;
  blocked: number;
  blocked_note: string;
  created_at: string;
  accepted: number;
  pending: number;
  rejected: number;
};

export async function listMembers(q = "") {
  const like = `%${q.trim()}%`;
  return (
    await db()
      .prepare(
        `SELECT u.id, u.name, u.github_login, u.google_sub IS NOT NULL AS has_google, u.role, u.blocked, u.blocked_note, u.created_at, u.avatar_key,
           COALESCE(SUM(s.state = 'accepted'), 0) AS accepted,
           COALESCE(SUM(s.state = 'pending'), 0) AS pending,
           COALESCE(SUM(s.state = 'rejected'), 0) AS rejected
         FROM users u LEFT JOIN submissions s ON s.user_id = u.id
         WHERE (? = '' OR u.name LIKE ? OR u.github_login LIKE ?)
         GROUP BY u.id
         ORDER BY u.role = 'admin' DESC, u.role = 'reviewer' DESC, u.created_at DESC
         LIMIT 500`
      )
      .bind(q.trim(), like, like)
      .all<Member>()
  ).results;
}

export async function setRole(userId: number, role: string) {
  if (!["contributor", "reviewer", "admin"].includes(role)) return;
  await db().prepare("UPDATE users SET role = ? WHERE id = ?").bind(role, userId).run();
}

export async function setBlocked(userId: number, blocked: boolean, note: string, reviewerId: number, rejectPending: boolean) {
  await db()
    .prepare("UPDATE users SET blocked = ?, blocked_note = ?, role = CASE WHEN ? = 1 THEN 'contributor' ELSE role END WHERE id = ?")
    .bind(blocked ? 1 : 0, blocked ? note.trim() : "", blocked ? 1 : 0, userId)
    .run();
  if (blocked && rejectPending) {
    const ids = (await db().prepare("SELECT id FROM submissions WHERE user_id = ? AND state = 'pending'").bind(userId).all<{ id: number }>()).results;
    for (const { id } of ids) await rejectAny(id, reviewerId, note.trim() || STORED.blockedNote);
  }
}

export async function setAvatar(userId: number, key: string) {
  const old = await db().prepare("SELECT avatar_key FROM users WHERE id = ?").bind(userId).first<{ avatar_key: string }>();
  await db().prepare("UPDATE users SET avatar_key = ? WHERE id = ?").bind(key, userId).run();
  if (old?.avatar_key && old.avatar_key !== key) await deleteFile(old.avatar_key);
}

export async function deleteAccount(userId: number) {
  await setAvatar(userId, "");
  const pending = (await db().prepare("SELECT id FROM submissions WHERE user_id = ? AND state = 'pending'").bind(userId).all<{ id: number }>()).results;
  for (const { id } of pending) await rejectAny(id, userId, STORED.deletedNote);
  await db().batch([
    db().prepare("UPDATE memories SET user_id = NULL, author_name = ? WHERE user_id = ?").bind(STORED.formerMember, userId),
    db().prepare("UPDATE screenshots SET user_id = NULL WHERE user_id = ?").bind(userId),
    db().prepare("UPDATE revisions SET user_id = NULL WHERE user_id = ?").bind(userId),
    db().prepare("UPDATE submissions SET user_id = NULL WHERE user_id = ?").bind(userId),
    db().prepare("UPDATE submissions SET reviewer_id = NULL WHERE reviewer_id = ?").bind(userId),
    db().prepare("UPDATE posts SET author_id = NULL WHERE author_id = ?").bind(userId),
    db().prepare("DELETE FROM likes WHERE user_id = ?").bind(userId),
    db().prepare("DELETE FROM favorites WHERE user_id = ?").bind(userId),
    db().prepare("DELETE FROM users WHERE id = ?").bind(userId),
  ]);
}


export async function setDisplayName(userId: number, raw: string): Promise<Msg | null> {
  const name = raw.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim();
  const len = [...name].length;
  if (len < 2) return { key: "name.short" };
  if (len > 60) return { key: "name.long" };
  const norm = normalizeArabic(name);
  if (RESERVED_NAMES.some((r) => normalizeArabic(r) === norm)) return { key: "name.reserved" };
  const others = (await db().prepare("SELECT name FROM users WHERE id <> ?").bind(userId).all<{ name: string }>()).results;
  if (others.some((o) => normalizeArabic(o.name) === norm)) return { key: "name.taken" };
  await db().batch([
    db().prepare("UPDATE users SET name = ? WHERE id = ?").bind(name, userId),
    db().prepare("UPDATE memories SET author_name = ? WHERE user_id = ?").bind(name, userId),
  ]);
  return null;
}
