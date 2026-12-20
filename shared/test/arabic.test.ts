import { describe, expect, it } from "vitest";
import { normalizeArabic, searchTokens, toEasternDigits, slugify } from "../src/index.ts";

describe("normalizeArabic", () => {
  it("removes diacritics", () => {
    expect(normalizeArabic("مُنتدَيات")).toBe("منتديات");
  });

  it("removes tatweel", () => {
    expect(normalizeArabic("منتـــديات")).toBe("منتديات");
  });

  it("unifies alef forms", () => {
    expect(normalizeArabic("أإآٱا")).toBe("ااااا");
  });

  it("maps taa marbuta to haa and alef maqsura to yaa", () => {
    expect(normalizeArabic("مكتبة")).toBe("مكتبه");
    expect(normalizeArabic("مستشفى")).toBe("مستشفي");
  });

  it("maps hamza carriers to their base letters", () => {
    expect(normalizeArabic("مؤتمر")).toBe("موتمر");
    expect(normalizeArabic("رئيس")).toBe("رييس");
  });

  it("lowercases latin and keeps digits", () => {
    expect(normalizeArabic("EGLUG ٢٠٠٤")).toBe("eglug 2004");
  });

  it("collapses whitespace and punctuation", () => {
    expect(normalizeArabic("  جنو/لينكس،   مصر!  ")).toBe("جنو لينكس مصر");
  });

  it("makes differently written forms equal", () => {
    expect(normalizeArabic("مُنتـدَيات")).toBe(normalizeArabic("منتديات"));
  });
});

describe("searchTokens", () => {
  it("splits into unique normalized tokens", () => {
    expect(searchTokens("منتديات مُنتديات EGLUG")).toEqual(["منتديات", "eglug"]);
  });
});

describe("toEasternDigits", () => {
  it("converts western digits", () => {
    expect(toEasternDigits("2004 to 2012")).toBe("٢٠٠٤ to ٢٠١٢");
  });
});

describe("slugify", () => {
  it("keeps latin names", () => {
    expect(slugify("EGLUG Egypt!")).toBe("eglug-egypt");
  });

  it("transliterates arabic loosely when no latin exists", () => {
    expect(slugify("فرعونيكس")).toMatch(/^[a-z0-9-]+$/);
  });
});
