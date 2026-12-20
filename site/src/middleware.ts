import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { readSession, gatePassed, canReview, configured } from "./lib/auth";

const OPEN_PATHS = ["/gate", "/favicon.svg", "/favicon.ico"];

export const onRequest = defineMiddleware(async (ctx, next) => {
  const path = ctx.url.pathname;
  const isApi = path.startsWith("/api/");

  if (!isApi && !OPEN_PATHS.includes(path) && !(await gatePassed(ctx.cookies))) {
    return ctx.redirect(`/gate?next=${encodeURIComponent(path + ctx.url.search)}`);
  }

  ctx.locals.user = await readSession(ctx.cookies);
  ctx.locals.cacheable = !ctx.locals.user && !configured(env.SITE_PASSWORD) && ctx.request.method === "GET";

  if (path.startsWith("/admin") && !canReview(ctx.locals.user)) {
    return ctx.redirect(`/login?next=${encodeURIComponent(path)}`);
  }

  const res = await next();
  if (!ctx.locals.cacheable && !res.headers.has("cache-control")) {
    res.headers.set("cache-control", "private, no-store");
  }
  return res;
});
