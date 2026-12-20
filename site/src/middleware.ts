import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { readSession, gatePassed, canReview, configured } from "./lib/auth";

const OPEN_PATHS = ["/gate", "/privacy", "/favicon.svg", "/favicon.ico", "/apple-touch-icon.png", "/icon-512.png", "/logo.svg"];

export const onRequest = defineMiddleware(async (ctx, next) => {
  const path = ctx.url.pathname;
  const isApi = path.startsWith("/api/");

  if (!isApi && !OPEN_PATHS.includes(path) && !(await gatePassed(ctx.cookies))) {
    return ctx.redirect(`/gate?next=${encodeURIComponent(path + ctx.url.search)}`);
  }

  ctx.locals.user = await readSession(ctx.cookies);
  ctx.locals.cacheable = !ctx.locals.user && !configured(env.SITE_PASSWORD) && ctx.request.method === "GET";

  if (path.startsWith("/admin") && !canReview(ctx.locals.user)) {
    return ctx.redirect(ctx.locals.user ? "/me" : `/login?next=${encodeURIComponent(path)}`);
  }

  const res = await next();
  if (!ctx.locals.cacheable && !res.headers.has("cache-control")) {
    res.headers.set("cache-control", "private, no-store");
  }
  return res;
});
