import { describe, it, expect } from "vitest";
import { checkEntry, type CheckInput } from "../src/lib/checks";
import { parseEntity } from "../src/lib/wikidata";

const base: CheckInput = {
  start_year: 1999,
  start_approx: 1,
  end_year: 2009,
  end_approx: 1,
  still_active: 0,
  status: "archived",
  domains: ["maktoob.com"],
  first_capture_year: 1999,
  last_capture_year: 2009,
  summary: "ملخص",
  story_md: "قصة",
  screenshots: 2,
  sources: [{ text: "مقال", url: "https://example.org/maktoob" }],
  wikidata_id: "Q6740419",
  facts: { inception: 1999, dissolved: 2009, websites: ["https://www.maktoob.com/"] },
  evidence: [],
  mentions: 0,
};
const codes = (x: Partial<CheckInput>) => checkEntry({ ...base, ...x }).map((f) => f.code).sort();

describe("checkEntry", () => {
  it("points out names of other entries that are not linked yet", () => {
    expect(codes({})).not.toContain("unlinked_mentions");
    const f = checkEntry({ ...base, mentions: 3 }).find((x) => x.code === "unlinked_mentions");
    expect(f).toEqual({ level: "info", code: "unlinked_mentions", vars: { count: 3 } });
  });
  it("flags a story or summary that rests on no source", () => {
    expect(codes({ sources: [] })).toContain("story_unsourced");
    expect(codes({ sources: [] })).not.toContain("only_archive_source");
    expect(codes({ sources: [], summary: "", story_md: "" })).toContain("only_archive_source");
    expect(codes({ sources: [], summary: "", story_md: "" })).not.toContain("story_unsourced");
    expect(codes({})).not.toContain("story_unsourced");
  });
  it("counts evidence waiting for review", () => {
    const f = checkEntry({ ...base, evidence: [{ state: "pending", year: null }, { state: "pending", year: 1998 }, { state: "accepted", year: null }] });
    expect(f).toContainEqual({ level: "warn", code: "evidence_pending", vars: { count: 2 } });
    expect(codes({ evidence: [{ state: "accepted", year: null }, { state: "rejected", year: null }] })).not.toContain("evidence_pending");
  });
  it("flags evidence from the time that gives an earlier start year", () => {
    const f = checkEntry({ ...base, evidence: [{ state: "accepted", year: 1998 }, { state: "pending", year: 1997 }, { state: "rejected", year: 1990 }] });
    expect(f).toContainEqual({ level: "warn", code: "evidence_earlier_start", vars: { year: 1997, ours: 1999 } });
    expect(codes({ evidence: [{ state: "accepted", year: 1999 }, { state: "accepted", year: 2003 }] })).not.toContain("evidence_earlier_start");
    expect(codes({ start_year: null, evidence: [{ state: "accepted", year: 1998 }] })).not.toContain("evidence_earlier_start");
  });
  it("finds nothing in a complete, consistent entry", () => {
    expect(checkEntry(base)).toEqual([]);
  });
  it("flags a start year after the first archive capture as an error", () => {
    const f = checkEntry({ ...base, start_year: 2001 });
    expect(f).toContainEqual({ level: "error", code: "start_after_capture", vars: { start: 2001, first: 1999 } });
  });
  it("flags an end year well before the last capture", () => {
    expect(codes({ end_year: 2005 })).toContain("end_before_capture");
    expect(codes({ end_year: 2008 })).not.toContain("end_before_capture");
  });
  it("flags missing years and text", () => {
    expect(codes({ start_year: null })).toContain("no_start");
    expect(codes({ summary: "  " })).toContain("no_summary");
    expect(codes({ story_md: "" })).toContain("no_story");
    expect(codes({ screenshots: 0 })).toContain("no_shots");
  });
  it("flags entries whose only source is the archive", () => {
    const bare = { summary: "", story_md: "" };
    expect(codes({ ...bare, sources: [{ text: "Wayback Machine", url: "https://web.archive.org/web/*/maktoob.com" }] })).toContain("only_archive_source");
    expect(codes({ ...bare, sources: [] })).toContain("only_archive_source");
  });
  it("counts a specific archived document as a real source", () => {
    const bare = { summary: "", story_md: "" };
    const doc = [{ text: "إعلان المجموعة", url: "https://web.archive.org/web/20040609000000/http://eglug.org/node/1" }];
    expect(codes({ ...bare, sources: doc })).not.toContain("only_archive_source");
    expect(codes({ sources: doc })).not.toContain("story_unsourced");
    expect(codes({ ...bare, sources: [{ text: "", url: "https://web.archive.org/web/*/eglug.org*" }] })).toContain("only_archive_source");
  });
  it("flags an exact year with no real source", () => {
    expect(codes({ start_approx: 0, sources: [] })).toContain("exact_without_source");
    expect(codes({ start_approx: 0 })).not.toContain("exact_without_source");
  });
  it("flags a status that contradicts the years", () => {
    expect(codes({ status: "alive", still_active: 1 })).toContain("status_conflict");
    expect(codes({ status: "archived", still_active: 1, end_year: null })).toContain("status_conflict");
  });
  it("compares years with Wikidata", () => {
    const f = checkEntry({ ...base, facts: { ...base.facts!, inception: 1998 } });
    expect(f).toContainEqual({ level: "warn", code: "inception_mismatch", vars: { ours: 1999, theirs: 1998 } });
    expect(codes({ facts: { ...base.facts!, dissolved: 2013 } })).toContain("dissolved_mismatch");
    expect(codes({ end_year: null, status: "unknown", facts: { ...base.facts!, dissolved: 2013 } })).toContain("dissolved_unknown");
  });
  it("warns when the Wikidata item points at another site", () => {
    expect(codes({ facts: { ...base.facts!, websites: ["https://www.albawabhnews.com/"] } })).toContain("site_mismatch");
    expect(codes({ facts: { ...base.facts!, websites: ["http://maktoob.com"] } })).not.toContain("site_mismatch");
    expect(codes({ facts: { ...base.facts!, websites: [] } })).not.toContain("site_mismatch");
  });
  it("suggests linking Wikidata when there is no link", () => {
    expect(codes({ wikidata_id: "", facts: null })).toEqual(["no_wikidata"]);
  });
  it("orders errors before warnings before notes", () => {
    const f = checkEntry({ ...base, start_year: 2001, summary: "", screenshots: 0, wikidata_id: "", facts: null });
    expect([...new Set(f.map((x) => x.level))]).toEqual(["error", "warn", "info"]);
  });
});

describe("parseEntity", () => {
  const json = {
    entities: {
      Q6740419: {
        labels: { ar: { value: "مكتوب" }, en: { value: "Maktoob" } },
        claims: {
          P571: [{ mainsnak: { datavalue: { value: { time: "+1998-00-00T00:00:00Z" } } } }],
          P576: [{ mainsnak: { snaktype: "somevalue" } }],
          P856: [{ mainsnak: { datavalue: { value: "https://maktoob.yahoo.com/" } } }, { mainsnak: { datavalue: { value: "http://www.maktoob.com" } } }],
        },
      },
    },
  };
  it("reads labels, years and websites", () => {
    expect(parseEntity(json, "Q6740419")).toEqual({
      qid: "Q6740419",
      label_ar: "مكتوب",
      label_en: "Maktoob",
      inception: 1998,
      dissolved: null,
      websites: ["https://maktoob.yahoo.com/", "http://www.maktoob.com"],
    });
  });
  it("returns null for a missing item", () => {
    expect(parseEntity({ entities: {} }, "Q1")).toBeNull();
  });
  it("follows a redirected item", () => {
    const moved = { entities: { Q2: { id: "Q2", labels: {}, claims: {} } } };
    expect(parseEntity(moved, "Q1")?.qid).toBe("Q2");
  });
});
