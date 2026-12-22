import { domainOf } from "@atlal/shared";

export type CheckFacts = { inception: number | null; dissolved: number | null; websites: string[] };

export type CheckInput = {
  start_year: number | null;
  start_approx: number;
  end_year: number | null;
  end_approx: number;
  still_active: number;
  status: string;
  domains: string[];
  first_capture_year: number | null;
  last_capture_year: number | null;
  summary: string;
  story_md: string;
  screenshots: number;
  sources: { text: string; url: string }[];
  wikidata_id: string;
  facts: CheckFacts | null;
  evidence: { state: string; year: number | null }[];
  mentions: number;
};

export type Level = "error" | "warn" | "info";
export type Finding = { level: Level; code: string; vars?: Record<string, string | number> };

const RANK: Record<Level, number> = { error: 0, warn: 1, info: 2 };

function isArchiveListing(url: string): boolean {
  return domainOf(url) === "web.archive.org" && !/\/web\/\d{4,14}[a-z_]*\//.test(url);
}

export function checkEntry(x: CheckInput): Finding[] {
  const out: Finding[] = [];
  const add = (level: Level, code: string, vars?: Finding["vars"]) => out.push(vars ? { level, code, vars } : { level, code });

  if (!x.start_year) add("warn", "no_start");
  else if (x.first_capture_year && x.start_year > x.first_capture_year) add("error", "start_after_capture", { start: x.start_year, first: x.first_capture_year });
  if (x.end_year && x.last_capture_year && x.last_capture_year > x.end_year + 1) add("warn", "end_before_capture", { end: x.end_year, last: x.last_capture_year });
  if ((x.status === "alive" && x.end_year) || (x.still_active && (x.status === "archived" || x.status === "dead"))) add("error", "status_conflict");

  const realSource = x.sources.some((s) => (s.url ? !isArchiveListing(s.url) : s.text.trim() !== ""));
  const hasText = x.summary.trim() !== "" || x.story_md.trim() !== "";
  if (!realSource) add("warn", hasText ? "story_unsourced" : "only_archive_source");
  if (x.start_year && !x.start_approx && !realSource) add("warn", "exact_without_source");
  if (!x.summary.trim()) add("warn", "no_summary");
  if (!x.story_md.trim()) add("info", "no_story");
  if (x.screenshots === 0) add("info", "no_shots");
  if (x.mentions > 0) add("info", "unlinked_mentions", { count: x.mentions });

  const pending = x.evidence.filter((e) => e.state === "pending").length;
  if (pending) add("warn", "evidence_pending", { count: pending });
  const years = x.evidence.filter((e) => e.state !== "rejected" && e.year).map((e) => e.year as number);
  const earliest = years.length ? Math.min(...years) : null;
  if (earliest && x.start_year && earliest < x.start_year) add("warn", "evidence_earlier_start", { year: earliest, ours: x.start_year });

  if (!x.wikidata_id) add("info", "no_wikidata");
  else if (!x.facts) add("info", "wikidata_not_fetched");
  else {
    const f = x.facts;
    if (f.inception && x.start_year && f.inception !== x.start_year) add("warn", "inception_mismatch", { ours: x.start_year, theirs: f.inception });
    if (f.dissolved && x.end_year && f.dissolved !== x.end_year) add("warn", "dissolved_mismatch", { ours: x.end_year, theirs: f.dissolved });
    if (f.dissolved && !x.end_year) add("info", "dissolved_unknown", { theirs: f.dissolved });
    if (f.websites.length && !f.websites.some((w) => x.domains.includes(domainOf(w)))) add("warn", "site_mismatch", { theirs: f.websites.map(domainOf).join("، ") });
  }
  return out.sort((a, b) => RANK[a.level] - RANK[b.level]);
}
