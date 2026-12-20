import { localize, langOf } from "../../../lib/lang";
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { beginOAuth, configured } from "../../../lib/auth";

export const GET: APIRoute = async ({ url, cookies, redirect }) => {
  if (!configured(env.GOOGLE_CLIENT_ID)) return redirect(`${localize("/login", langOf(url.searchParams.get("next")))}?error=off`);
  const state = await beginOAuth(cookies, url);
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `${url.origin}/auth/google/callback`,
    response_type: "code",
    scope: "openid profile",
    state,
    prompt: "select_account",
  });
  return redirect(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
};
