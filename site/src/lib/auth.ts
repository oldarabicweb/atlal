import { env } from "cloudflare:workers";
import type { AstroCookies } from "astro";

export type SessionUser = { id: number; name: string; login: string | null; role: "contributor" | "reviewer" | "admin"; blocked: number };

const COOKIE = "atlal_session";
const GATE = "atlal_gate";
const enc = new TextEncoder();

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): string {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(pad);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

async function key() {
  const secret = env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not set");
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function sign(value: string): Promise<string> {
  const body = b64url(enc.encode(value));
  const sig = await crypto.subtle.sign("HMAC", await key(), enc.encode(body));
  return `${body}.${b64url(sig)}`;
}

export async function verify(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  try {
    const value = fromB64url(body);
    if (!timingSafeEqual(await sign(value), token)) return null;
    return value;
  } catch {
    return null;
  }
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function readSession(cookies: AstroCookies): Promise<SessionUser | null> {
  const raw = await verify(cookies.get(COOKIE)?.value);
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as { uid: number; exp: number };
    if (data.exp < Date.now()) return null;
    const u = await env.DB.prepare("SELECT id, name, github_login AS login, role, blocked FROM users WHERE id = ?").bind(data.uid).first<SessionUser>();
    return u ?? null;
  } catch {
    return null;
  }
}

export async function startSession(cookies: AstroCookies, uid: number, secure: boolean) {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 30;
  cookies.set(COOKIE, await sign(JSON.stringify({ uid, exp })), { path: "/", httpOnly: true, sameSite: "lax", secure, maxAge: 60 * 60 * 24 * 30 });
}

export function endSession(cookies: AstroCookies) {
  cookies.delete(COOKIE, { path: "/" });
}

export type Provider = "github" | "google";
const PROVIDER_COLUMN: Record<Provider, string> = { github: "github_login", google: "google_sub" };

function adminLogins() {
  return (configured(env.ADMIN_GITHUB_LOGINS) ? env.ADMIN_GITHUB_LOGINS : "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export async function signInWith(
  provider: Provider,
  externalId: string,
  name: string,
  current: SessionUser | null
): Promise<{ uid: number } | { error: string }> {
  const col = PROVIDER_COLUMN[provider];
  const promote = provider === "github" && adminLogins().includes(externalId.toLowerCase());
  const existing = await env.DB.prepare(`SELECT id, role FROM users WHERE ${col} = ?`).bind(externalId).first<{ id: number; role: string }>();
  if (existing) {
    if (current && current.id !== existing.id) return { error: "linked" };
    if (promote && existing.role !== "admin") await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?").bind(existing.id).run();
    return { uid: existing.id };
  }
  if (current) {
    await env.DB.prepare(`UPDATE users SET ${col} = ?, role = CASE WHEN ? = 1 THEN 'admin' ELSE role END WHERE id = ?`)
      .bind(externalId, promote ? 1 : 0, current.id)
      .run();
    return { uid: current.id };
  }
  const r = await env.DB.prepare(`INSERT INTO users (${col}, name, role) VALUES (?, ?, ?) RETURNING id`)
    .bind(externalId, name.trim().slice(0, 80) || "عضو", promote ? "admin" : "contributor")
    .first<{ id: number }>();
  return { uid: r!.id };
}

export async function upsertGithubUser(login: string, name: string): Promise<number> {
  const r = await signInWith("github", login, name || login, null);
  if ("error" in r) throw new Error(r.error);
  return r.uid;
}

export function safeLocal(next: string | null | undefined): string {
  const n = next ?? "";
  return n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : "/";
}

export function safeNext(next: string | null | undefined): string {
  const n = safeLocal(next);
  return /^\/(login|logout|gate|auth)(\/|\?|#|$)/.test(n) ? "/" : n;
}

const OAUTH = "atlal_oauth";

export async function beginOAuth(cookies: AstroCookies, url: URL): Promise<string> {
  const state = crypto.randomUUID();
  const next = safeNext(url.searchParams.get("next"));
  cookies.set(OAUTH, await sign(JSON.stringify({ state, next })), { path: "/auth", httpOnly: true, sameSite: "lax", secure: url.protocol === "https:", maxAge: 600 });
  return state;
}

export async function finishOAuth(cookies: AstroCookies, url: URL): Promise<{ next: string; code: string } | { error: string }> {
  const raw = await verify(cookies.get(OAUTH)?.value);
  cookies.delete(OAUTH, { path: "/auth" });
  if (!raw) return { error: "expired" };
  const { state, next } = JSON.parse(raw) as { state: string; next: string };
  if (url.searchParams.get("state") !== state) return { error: "state" };
  const code = url.searchParams.get("code");
  if (!code) return { error: "cancelled" };
  return { next: safeNext(next), code };
}

export async function gatePassed(cookies: AstroCookies): Promise<boolean> {
  if (!configured(env.SITE_PASSWORD)) return true;
  return (await verify(cookies.get(GATE)?.value)) === "ok";
}

export async function passGate(cookies: AstroCookies, password: string, secure: boolean): Promise<boolean> {
  if (!configured(env.SITE_PASSWORD) || password !== env.SITE_PASSWORD) return false;
  cookies.set(GATE, await sign("ok"), { path: "/", httpOnly: true, sameSite: "lax", secure, maxAge: 60 * 60 * 24 * 90 });
  return true;
}

export function configured(v: string | undefined): v is string {
  return !!v && v !== "pending";
}

export function canSubmit(u: SessionUser | null): boolean {
  return !!u && !u.blocked;
}

export function isAdmin(u: SessionUser | null): boolean {
  return !!u && !u.blocked && u.role === "admin";
}

export function canReview(u: SessionUser | null): boolean {
  return !!u && !u.blocked && (u.role === "reviewer" || u.role === "admin");
}

export function bearerOk(request: Request): boolean {
  const h = request.headers.get("authorization") ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  return !!env.ADMIN_TOKEN && token.length > 0 && timingSafeEqual(token, env.ADMIN_TOKEN);
}
