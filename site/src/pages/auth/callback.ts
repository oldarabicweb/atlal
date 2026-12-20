import { localize, langOf } from "../../lib/lang";
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { finishOAuth, signInWith, startSession } from "../../lib/auth";

export const GET: APIRoute = async ({ url, cookies, redirect, locals }) => {
  const f = await finishOAuth(cookies, url);
  if ("error" in f) return redirect(`/login?error=${f.error}`);

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code: f.code, redirect_uri: `${url.origin}/auth/callback` }),
  });
  const token = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!token.access_token) return redirect(`${localize("/login", langOf(f.next))}?error=refused`);

  const userRes = await fetch("https://api.github.com/user", {
    headers: { authorization: `Bearer ${token.access_token}`, "user-agent": "atlal-archive", accept: "application/vnd.github+json" },
  });
  if (!userRes.ok) return redirect(`${localize("/login", langOf(f.next))}?error=profile`);
  const gh = (await userRes.json()) as { login: string; name: string | null };
  const r = await signInWith("github", gh.login, gh.name ?? gh.login, locals.user);
  if ("error" in r) return redirect(`${localize("/login", langOf(f.next))}?error=${r.error}`);
  await startSession(cookies, r.uid, url.protocol === "https:");
  return redirect(locals.user ? localize("/me?linked=github", langOf(f.next)) : f.next);
};
