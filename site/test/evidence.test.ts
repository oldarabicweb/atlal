import { describe, it, expect } from "vitest";
import { cleanEvidence, sourceText } from "../src/lib/evidence-rules";

describe("cleanEvidence", () => {
  it("keeps well formed items and trims them", () => {
    const out = cleanEvidence([
      { kind: "founding", quote: "  تأسس المنتدى عام 1999  ", url: "https://web.archive.org/web/20010101000000/http://a.com/", captured: "2001-01-01", year: 1999, lang: "ar" },
    ]);
    expect(out).toEqual([
      { kind: "founding", quote: "تأسس المنتدى عام 1999", url: "https://web.archive.org/web/20010101000000/http://a.com/", captured: "2001-01-01", year: 1999, lang: "ar" },
    ]);
  });
  it("drops unknown kinds and links that are not http", () => {
    expect(cleanEvidence([{ kind: "rumor", quote: "x", url: "https://a.com" }])).toEqual([]);
    expect(cleanEvidence([{ kind: "about", quote: "x", url: "javascript:alert(1)" }])).toEqual([]);
    expect(cleanEvidence([{ kind: "about", quote: "x", url: "" }])).toEqual([]);
  });
  it("drops an item with no quote unless it is a reference", () => {
    expect(cleanEvidence([{ kind: "about", quote: " ", url: "https://a.com" }])).toEqual([]);
    expect(cleanEvidence([{ kind: "reference", url: "https://news.example/a" }])).toHaveLength(1);
  });
  it("forgets implausible years and malformed dates", () => {
    const [a] = cleanEvidence([{ kind: "copyright", quote: "© 2015", url: "https://a.com", year: 2015, captured: "yesterday" }]);
    expect(a.year).toBeNull();
    expect(a.captured).toBe("");
    const [b] = cleanEvidence([{ kind: "copyright", quote: "© 1969", url: "https://a.com", year: 1969 }]);
    expect(b.year).toBeNull();
  });
  it("caps long quotes and the number of items", () => {
    const [a] = cleanEvidence([{ kind: "about", quote: "ب".repeat(5000), url: "https://a.com" }]);
    expect(a.quote.length).toBe(1500);
    expect(cleanEvidence(Array.from({ length: 300 }, (_, i) => ({ kind: "reference", url: `https://a.com/${i}` })))).toHaveLength(100);
  });
  it("ignores input that is not a list", () => {
    expect(cleanEvidence("nope")).toEqual([]);
    expect(cleanEvidence([null, 3, "x"])).toEqual([]);
  });
});

describe("sourceText", () => {
  it("describes an archived page with its capture year", () => {
    expect(sourceText({ kind: "about", captured: "2001-03-04", quote: "" })).toBe("صفحة التعريف بالموقع، نسخة أرشيف ٢٠٠١");
    expect(sourceText({ kind: "copyright", captured: "2004-01-01", quote: "© 1999" })).toBe("الموقع نفسه، نسخة أرشيف ٢٠٠٤");
    expect(sourceText({ kind: "founding", captured: "", quote: "" })).toBe("الموقع نفسه");
  });
  it("names Wikipedia and leaves references for the link to speak", () => {
    expect(sourceText({ kind: "wikipedia", captured: "", quote: "" })).toBe("ويكيبيديا");
    expect(sourceText({ kind: "reference", captured: "", quote: "" })).toBe("");
  });
});
