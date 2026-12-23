import type { EntryInput, EntryFull } from "./db";
import { parseOtherNames } from "./wikilinks";

export const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
export const int = (f: FormData, k: string) => {
  const v = str(f, k);
  return /^\d{1,4}$/.test(v) ? Number(v) : null;
};
export const lines = (s: string) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

export function waybackTimestamp(url: string): string | null {
  const m = url.match(/web\.archive\.org\/web\/(\d{4,14})/);
  if (!m) return null;
  const t = m[1].padEnd(14, "0");
  return `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
}

export function parseArchive(text: string) {
  const items = lines(text)
    .map((url) => ({ url, captured_at: waybackTimestamp(url) }))
    .filter((x): x is { url: string; captured_at: string } => !!x.captured_at)
    .sort((a, b) => a.captured_at.localeCompare(b.captured_at));
  return items.map((x, i) => ({
    ...x,
    label: i === 0 ? "first" : i === items.length - 1 ? "last" : "year",
  }));
}

export function parseEntryForm(f: FormData): EntryInput {
  const sub = int(f, "subsection_id");
  const type = int(f, "type_id");
  return {
    name_ar: str(f, "name_ar"),
    name_latin: str(f, "name_latin"),
    other_names: parseOtherNames(str(f, "other_names"), [str(f, "name_ar"), str(f, "name_latin"), str(f, "slug")]),
    slug: str(f, "slug"),
    subsection_id: sub,
    type_id: type,
    start_year: int(f, "start_year"),
    start_approx: f.get("start_approx") === "on",
    end_year: int(f, "end_year"),
    end_approx: f.get("end_approx") === "on",
    still_active: f.get("still_active") === "on",
    status: ["alive", "dead", "archived", "unknown"].includes(str(f, "status")) ? str(f, "status") : "unknown",
    summary: str(f, "summary"),
    story_md: str(f, "story_md"),
    term_ids: f.getAll("term_ids").map(Number).filter((n) => Number.isInteger(n) && n > 0),
    urls: lines(str(f, "urls")),
    archive: parseArchive(str(f, "archive")),
    sources: lines(str(f, "sources")).map((l) => {
      const [text, url] = l.split("|").map((s) => s.trim());
      if (!url && /^https?:/.test(text)) return { text: "", url: text };
      return { text: text ?? "", url: url ?? "" };
    }),
    relations: lines(str(f, "relations")).map((l) => {
      const [slug, kind] = l.split("|").map((s) => s.trim());
      return { slug, kind: kind || "related" };
    }),
  };
}

export function validateEntry(e: EntryInput): string[] {
  const errors: string[] = [];
  if (!e.name_ar) errors.push("الاسم العربي مطلوب.");
  if (e.start_year && (e.start_year < 1980 || e.start_year > 2030)) errors.push("سنة البداية غير منطقية.");
  if (e.end_year && e.start_year && e.end_year < e.start_year) errors.push("سنة النهاية قبل سنة البداية.");
  return errors;
}

export function scopeWarning(e: { start_year?: number | null }): string | null {
  if (e.start_year && e.start_year >= 2012) return "هذا المدخل بدأ في ٢٠١٢ أو بعدها، أي خارج نطاق الأطلال. الأصل رفضه.";
  return null;
}

export function formDefaults(e: EntryFull | null) {
  if (!e) return { urls: "", archive: "", sources: "", relations: "" };
  return {
    urls: e.urls.map((u) => u.url).join("\n"),
    archive: e.archive.map((a) => a.url).join("\n"),
    sources: e.sources.map((s) => (s.url ? `${s.text} | ${s.url}` : s.text)).join("\n"),
    relations: e.relations.filter((r) => r.direction === "out").map((r) => `${r.slug} | ${r.kind}`).join("\n"),
  };
}

export function parseShotEdits(f: FormData) {
  const now = str(f, "delete_now");
  return f
    .getAll("shot_id")
    .map(String)
    .filter((sid) => /^\d+$/.test(sid))
    .map((sid) => {
      const year = int(f, `year_${sid}`);
      return {
        id: Number(sid),
        caption: str(f, `caption_${sid}`),
        year: year !== null && year >= 1980 && year <= 2100 ? year : null,
        remove: f.get(`remove_${sid}`) === "on" || now === sid,
      };
    });
}
