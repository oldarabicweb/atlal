import { putFile } from "./files";

export const EXPORT_KEY = "exports/atlal-open-data.json";

export async function buildExport(DB: D1Database) {
  const [entries, texts, terms, entryTerms, urls, archive, shots, relations, sources, memories, sections, subsections] = await DB.batch([
    DB.prepare(
      `SELECT id, slug, subsection_id, type_id, name_ar, name_latin, other_names, start_year, start_approx, end_year, end_approx, still_active, status, rev, published_at, updated_at
       FROM entries WHERE state = 'published' ORDER BY id`
    ),
    DB.prepare("SELECT t.entry_id, t.lang, t.name, t.summary, t.story_md, t.source_rev FROM entry_texts t JOIN entries e ON e.id = t.entry_id WHERE e.state = 'published'"),
    DB.prepare("SELECT id, kind, slug, name_ar, name_en FROM terms ORDER BY kind, sort"),
    DB.prepare("SELECT et.entry_id, et.term_id FROM entry_terms et JOIN entries e ON e.id = et.entry_id WHERE e.state = 'published'"),
    DB.prepare("SELECT u.entry_id, u.url FROM entry_urls u JOIN entries e ON e.id = u.entry_id WHERE e.state = 'published'"),
    DB.prepare("SELECT a.entry_id, a.url, a.captured_at, a.label FROM archive_links a JOIN entries e ON e.id = a.entry_id WHERE e.state = 'published'"),
    DB.prepare(
      "SELECT s.entry_id, s.caption, s.year, s.source_url FROM screenshots s JOIN entries e ON e.id = s.entry_id WHERE e.state = 'published' AND s.state = 'accepted'"
    ),
    DB.prepare(
      "SELECT r.from_entry, r.to_entry, r.kind FROM relations r JOIN entries a ON a.id = r.from_entry JOIN entries b ON b.id = r.to_entry WHERE a.state = 'published' AND b.state = 'published'"
    ),
    DB.prepare("SELECT s.entry_id, s.text, s.url FROM sources s JOIN entries e ON e.id = s.entry_id WHERE e.state = 'published'"),
    DB.prepare(
      "SELECT m.entry_id, COALESCE(NULLIF(m.author_name, ''), 'زائر') AS author, m.lang, m.body, m.created_at FROM memories m JOIN entries e ON e.id = m.entry_id WHERE e.state = 'published' AND m.state = 'accepted'"
    ),
    DB.prepare("SELECT id, slug, name_ar, name_en FROM sections ORDER BY sort"),
    DB.prepare("SELECT id, section_id, slug, name_ar, name_en, description_ar FROM subsections ORDER BY sort"),
  ]);
  const group = <T extends { entry_id: number }>(rows: T[]) => {
    const m = new Map<number, Omit<T, "entry_id">[]>();
    for (const { entry_id, ...rest } of rows) {
      if (!m.has(entry_id)) m.set(entry_id, []);
      m.get(entry_id)!.push(rest);
    }
    return m;
  };
  const gTexts = group(texts.results as { entry_id: number }[]);
  const gTerms = group(entryTerms.results as { entry_id: number; term_id: number }[]);
  const gUrls = group(urls.results as { entry_id: number }[]);
  const gArchive = group(archive.results as { entry_id: number }[]);
  const gShots = group(shots.results as { entry_id: number }[]);
  const gSources = group(sources.results as { entry_id: number }[]);
  const gMemories = group(memories.results as { entry_id: number }[]);
  return {
    name: "أطلال: ذاكرة الويب العربي القديم",
    license: "CC BY-SA 4.0",
    license_url: "https://creativecommons.org/licenses/by-sa/4.0/",
    note: "Screenshots of third party sites are not covered by the license; only their metadata and source snapshot links are included.",
    generated_at: new Date().toISOString(),
    sections: sections.results,
    subsections: subsections.results,
    terms: terms.results,
    relations: relations.results,
    entries: (entries.results as { id: number; other_names: string }[]).map((e) => ({
      ...e,
      other_names: e.other_names ? e.other_names.split("\n") : [],
      texts: gTexts.get(e.id) ?? [],
      term_ids: (gTerms.get(e.id) ?? []).map((t) => (t as { term_id: number }).term_id),
      urls: (gUrls.get(e.id) ?? []).map((u) => (u as { url: string }).url),
      archive_links: gArchive.get(e.id) ?? [],
      screenshots: gShots.get(e.id) ?? [],
      sources: gSources.get(e.id) ?? [],
      memories: gMemories.get(e.id) ?? [],
    })),
  };
}

export async function runExport(DB: D1Database, FILES: D1Database) {
  const data = await buildExport(DB);
  await putFile(EXPORT_KEY, JSON.stringify(data), "application/json; charset=utf-8", FILES);
  return { entries: data.entries.length, generated_at: data.generated_at };
}
