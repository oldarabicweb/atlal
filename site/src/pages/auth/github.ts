import { localize, langOf } from "../../lib/lang";
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { beginOAuth, configured } from "../../lib/auth";

export const GET: APIRoute = async ({ url, cookies, redirect }) => {
  if (!configured(env.GITHUB_CLIENT_ID)) return redirect(`${localize("/login", langOf(url.searchParams.get("next")))}?error=off`);
  const state = await beginOAuth(cookies, url);
  const q = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    redirect_uri: `${url.origin}/auth/callback`,
    scope: "read:user",
    state,
    allow_signup: "true",
  });
  return redirect(`https://github.com/login/oauth/authorize?${q}`);
};
