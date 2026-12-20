export type WikidataFacts = { qid: string; label_ar: string; label_en: string; inception: number | null; dissolved: number | null; websites: string[] };

type Snak = { snaktype?: string; datavalue?: { value?: unknown } };
type Entity = { id?: string; labels?: Record<string, { value: string }>; claims?: Record<string, { mainsnak?: Snak }[]> };

const UA = "atlal-checks/0.1 (historical archive research)";

const values = (e: Entity, p: string) => (e.claims?.[p] ?? []).map((c) => c.mainsnak?.datavalue?.value).filter((v) => v !== undefined);

function years(e: Entity, p: string): number[] {
  return values(e, p)
    .map((v) => (v as { time?: string }).time ?? "")
    .map((t) => /^\+(\d{4})-/.exec(t)?.[1])
    .filter((y): y is string => !!y)
    .map(Number);
}

export function parseEntity(json: unknown, qid: string): WikidataFacts | null {
  const all = (json as { entities?: Record<string, Entity> })?.entities ?? {};
  const key = qid in all ? qid : Object.keys(all)[0];
  const e = key ? all[key] : undefined;
  if (!e) return null;
  const inc = years(e, "P571");
  const dis = years(e, "P576");
  return {
    qid: e.id ?? key,
    label_ar: e.labels?.ar?.value ?? "",
    label_en: e.labels?.en?.value ?? "",
    inception: inc.length ? Math.min(...inc) : null,
    dissolved: dis.length ? Math.max(...dis) : null,
    websites: values(e, "P856").filter((v): v is string => typeof v === "string"),
  };
}

export async function fetchFacts(qid: string): Promise<WikidataFacts | null> {
  const r = await fetch(`https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) return null;
  return parseEntity(await r.json(), qid);
}

export type Candidate = { id: string; label: string; description: string };

export async function searchCandidates(name: string, lang: "ar" | "en"): Promise<Candidate[]> {
  if (!name.trim()) return [];
  const q = new URLSearchParams({ action: "wbsearchentities", search: name, language: lang, uselang: lang, format: "json", limit: "5" });
  const r = await fetch(`https://www.wikidata.org/w/api.php?${q}`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`Wikidata answered ${r.status}`);
  const j = (await r.json()) as { search?: { id: string; label?: string; description?: string }[] };
  return (j.search ?? []).map((s) => ({ id: s.id, label: s.label ?? "", description: s.description ?? "" }));
}
