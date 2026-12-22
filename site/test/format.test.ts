import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { years, relTime, statusLabel, relationLabel, langName, pick, pickList, initialOf, playbackUrl, textDir } from "../src/lib/format";

const span = (over: Partial<Parameters<typeof years>[0]> = {}) => ({ start_year: 2004, start_approx: 0, end_year: null, end_approx: 0, still_active: 0, ...over });

describe("years", () => {
  it("writes english ranges", () => {
    expect(years(span(), "en")).toBe("2004 to ?");
    expect(years(span({ start_approx: 1 }), "en")).toBe("about 2004 to ?");
    expect(years(span({ still_active: 1 }), "en")).toBe("2004 to today");
    expect(years(span({ end_year: 2004 }), "en")).toBe("2004");
    expect(years(span({ start_year: null }), "en")).toBe("unknown");
  });
  it("keeps arabic ranges as before", () => {
    expect(years(span())).toBe("٢٠٠٤ إلى ؟");
    expect(years(span({ start_approx: 1, end_year: 2010 }))).toBe("حوالي ٢٠٠٤ إلى ٢٠١٠");
    expect(years(span({ start_year: null }))).toBe("غير معروف");
  });
});

describe("relTime", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());
  it("writes english times", () => {
    expect(relTime("2026-12-20 11:59:30", "en")).toBe("just now");
    expect(relTime("2026-12-20 10:00:00", "en")).toBe("2 hours ago");
    expect(relTime("2026-12-20 11:00:00", "en")).toBe("1 hour ago");
    expect(relTime("2026-12-20 11:59:00", "en")).toBe("1 minute ago");
    expect(relTime("2026-12-17 12:00:00", "en")).toBe("3 days ago");
    expect(relTime("2025-01-02 12:00:00", "en")).toBe("2025-01-02");
  });
  it("keeps arabic times as before", () => {
    expect(relTime("2026-12-20 10:00:00")).toBe("منذ ٢ ساعة");
    expect(relTime("2026-12-20 11:59:30")).toBe("الآن");
  });
});

describe("labels", () => {
  it("names statuses and relations in both languages", () => {
    expect(statusLabel("archived", "en")).toBe("Archived only");
    expect(statusLabel("archived")).toBe("مؤرشف فقط");
    expect(relationLabel("part_of", "out", "en")).toBe("Part of");
    expect(relationLabel("part_of", "in", "en")).toBe("Includes");
    expect(relationLabel("part_of", "in")).toBe("يضم");
    expect(relationLabel("nonsense", "out", "en")).toBe("Related to");
    expect(langName("en")).toBe("English");
  });
});

describe("pick", () => {
  it("uses english when the page is english and english exists", () => {
    expect(pick("en", "منتديات", "Forums")).toBe("Forums");
  });
  it("falls back to arabic when english is empty or missing", () => {
    expect(pick("en", "منتديات", "")).toBe("منتديات");
    expect(pick("en", "منتديات", null)).toBe("منتديات");
    expect(pick("en", "منتديات", "   ")).toBe("منتديات");
  });
  it("uses arabic on arabic pages", () => {
    expect(pick("ar", "منتديات", "Forums")).toBe("منتديات");
  });
});

describe("pickList", () => {
  it("joins names in the page language", () => {
    const json = JSON.stringify([["مصر", "Egypt"], ["الأردن", null]]);
    expect(pickList("en", json)).toBe("Egypt, الأردن");
    expect(pickList("ar", json)).toBe("مصر، الأردن");
    expect(pickList("en", "[]")).toBe("");
    expect(pickList("en", null)).toBe("");
  });
});

describe("initialOf", () => {
  it("skips the Arabic definite article", () => {
    expect(initialOf("المدير المحلي")).toBe("م");
  });
  it("keeps a name that starts with alef but has no article", () => {
    expect(initialOf("أحمد")).toBe("أ");
    expect(initialOf("ال")).toBe("ا");
  });
  it("uppercases Latin names and trims spaces", () => {
    expect(initialOf("  saeed")).toBe("S");
  });
  it("keeps a whole emoji", () => {
    expect(initialOf("✨ Saeed")).toBe("✨");
  });
  it("falls back for an empty name", () => {
    expect(initialOf("   ")).toBe("?");
  });
});

describe("playbackUrl", () => {
  it("turns an archive link into the frame address without the archive toolbar", () => {
    expect(playbackUrl("https://web.archive.org/web/20050102035721/http://kooora.com:80/")).toBe("https://web.archive.org/web/20050102035721if_/http://kooora.com:80/");
  });

  it("accepts plain http archive links and keeps query strings", () => {
    expect(playbackUrl("http://web.archive.org/web/20080102063745/http://kooora.com:80/?a=1")).toBe("https://web.archive.org/web/20080102063745if_/http://kooora.com:80/?a=1");
  });

  it("does not add the frame mark twice", () => {
    expect(playbackUrl("https://web.archive.org/web/20050102035721if_/http://kooora.com/")).toBe("https://web.archive.org/web/20050102035721if_/http://kooora.com/");
  });

  it("refuses anything that is not a dated archive capture", () => {
    expect(playbackUrl("https://web.archive.org/web/*/kooora.com*")).toBe("");
    expect(playbackUrl("https://example.com/web/20050102035721/http://kooora.com/")).toBe("");
    expect(playbackUrl("javascript:alert(1)")).toBe("");
    expect(playbackUrl("")).toBe("");
  });
});

describe("textDir", () => {
  it("reads any text with Arabic in it right to left, even when it starts with Latin letters", () => {
    expect(textDir("u/0xAlif، «فصل من تاريخ مجموعات لينكس في مصر»، ريديت r/unixegypt")).toBe("rtl");
    expect(textDir("صفحة التعريف بالموقع، نسخة أرشيف ٢٠٠٥")).toBe("rtl");
  });

  it("reads text with no Arabic left to right", () => {
    expect(textDir("Wayback Machine")).toBe("ltr");
    expect(textDir("https://example.com/")).toBe("ltr");
  });
});
