import type { ListFilters } from "./db";

export const PER_PAGE = 50;

export function readFilters(url: URL): { filters: ListFilters; values: Record<string, string>; page: number } {
  const p = url.searchParams;
  const values: Record<string, string> = {};
  for (const k of ["q", "type", "field", "country", "platform", "status", "from", "to", "sort"]) {
    const v = p.get(k);
    if (v) values[k] = v.slice(0, 100);
  }
  const page = Math.max(1, Math.min(1000, Number(p.get("page")) || 1));
  const yr = (v?: string) => (v && /^\d{4}$/.test(v) ? Number(v) : undefined);
  const sort = values.sort === "year" || values.sort === "recent" ? values.sort : "name";
  return {
    values,
    page,
    filters: {
      type: values.type,
      field: values.field,
      country: values.country,
      platform: values.platform,
      status: values.status,
      from: yr(values.from),
      to: yr(values.to),
      sort,
      limit: PER_PAGE,
      offset: (page - 1) * PER_PAGE,
    },
  };
}
