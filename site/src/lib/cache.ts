import type { AstroGlobal, APIContext } from "astro";

type Ctx = Pick<AstroGlobal, "locals"> & { cache?: { set: (o: { maxAge?: number; swr?: number; tags?: string[] }) => void } };

export const TAG_LISTS = "lists";
export const entryTag = (slug: string) => `entry:${slug}`;

export function cachePage(ctx: Ctx, tags: string[]) {
  if (!ctx.locals.cacheable || !ctx.cache) return;
  ctx.cache.set({ maxAge: 3600, swr: 86400, tags: [TAG_LISTS, ...tags] });
}

export async function invalidate(ctx: APIContext, slugs: string[]) {
  const c = (ctx as unknown as { cache?: { invalidate: (o: { tags: string[] }) => Promise<void> } }).cache;
  if (!c) return;
  try {
    await c.invalidate({ tags: [TAG_LISTS, ...slugs.map(entryTag)] });
  } catch (err) {
    console.error("cache invalidate failed", err);
  }
}
