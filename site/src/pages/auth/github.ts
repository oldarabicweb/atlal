import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { sign, configured } from "../../lib/auth";

export const GET: APIRoute = async ({ url, cookies, redirect }) => {
  if (!configured(env.GITHUB_CLIENT_ID)) return new Response("GitHub sign in is not configured", { status: 500 });
  const state = crypto.randomUUID();
  const next = url.searchParams.get("next") || "/admin";
  cookies.set("atlal_oauth", await sign(JSON.stringify({ state, next })), {
    path: "/auth",
    httpOnly: true,
    sameSite: "lax",
    secure: url.protocol === "https:",
    maxAge: 600,
  });
  const q = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    redirect_uri: `${url.origin}/auth/callback`,
    scope: "read:user",
    state,
    allow_signup: "true",
  });
  return redirect(`https://github.com/login/oauth/authorize?${q}`);
};
