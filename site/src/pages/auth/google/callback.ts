import { localize, langOf } from "../../../lib/lang";
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { finishOAuth, signInWith, startSession } from "../../../lib/auth";

export const GET: APIRoute = async ({ url, cookies, redirect, locals }) => {
  const f = await finishOAuth(cookies, url);
  if ("error" in f) return redirect(`/login?error=${f.error}`);

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: f.code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${url.origin}/auth/google/callback`,
      grant_type: "authorization_code",
    }),
  });
  const token = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!token.access_token) return redirect(`${localize("/login", langOf(f.next))}?error=refused`);

  const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${token.access_token}` } });
  if (!infoRes.ok) return redirect(`${localize("/login", langOf(f.next))}?error=profile`);
  const info = (await infoRes.json()) as { sub?: string; name?: string; given_name?: string };
  if (!info.sub) return redirect(`${localize("/login", langOf(f.next))}?error=profile`);
  const r = await signInWith("google", info.sub, info.name || info.given_name || "عضو", locals.user);
  if ("error" in r) return redirect(`${localize("/login", langOf(f.next))}?error=${r.error}`);
  await startSession(cookies, r.uid, url.protocol === "https:");
  return redirect(locals.user ? localize("/me?linked=google", langOf(f.next)) : f.next);
};
