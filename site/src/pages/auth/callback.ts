import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { verify, upsertGithubUser, startSession } from "../../lib/auth";

export const GET: APIRoute = async ({ url, cookies, redirect }) => {
  const raw = await verify(cookies.get("atlal_oauth")?.value);
  cookies.delete("atlal_oauth", { path: "/auth" });
  if (!raw) return new Response("Sign in expired, try again", { status: 400 });
  const { state, next } = JSON.parse(raw) as { state: string; next: string };
  if (url.searchParams.get("state") !== state) return new Response("Bad state", { status: 400 });
  const code = url.searchParams.get("code");
  if (!code) return new Response("Missing code", { status: 400 });

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: `${url.origin}/auth/callback` }),
  });
  const token = (await tokenRes.json()) as { access_token?: string };
  if (!token.access_token) return new Response("GitHub refused the sign in", { status: 400 });

  const userRes = await fetch("https://api.github.com/user", {
    headers: { authorization: `Bearer ${token.access_token}`, "user-agent": "atlal-archive", accept: "application/vnd.github+json" },
  });
  if (!userRes.ok) return new Response("Could not read GitHub profile", { status: 400 });
  const gh = (await userRes.json()) as { login: string; name: string | null };
  const uid = await upsertGithubUser(gh.login, gh.name ?? gh.login);
  await startSession(cookies, uid, url.protocol === "https:");
  const safe = next.startsWith("/") && !next.startsWith("//") ? next : "/";
  return redirect(safe);
};
