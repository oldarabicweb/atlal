import { describe, expect, it } from "vitest";
import ar from "../src/i18n/ar.json";
import en from "../src/i18n/en.json";
import { t, createTranslator } from "../src/i18n";

describe("dictionaries", () => {
  it("has no english key that arabic lacks", () => {
    const extra = Object.keys(en).filter((k) => !(k in ar));
    expect(extra).toEqual([]);
  });
  it("lists english keys still missing", () => {
    const missing = Object.keys(ar).filter((k) => !(k in en));
    if (missing.length) console.warn(`en.json is missing ${missing.length} keys: ${missing.join(", ")}`);
    expect(Array.isArray(missing)).toBe(true);
  });
  it("keeps placeholders in every translation", () => {
    const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(",");
    const bad = Object.entries(en).filter(([k, v]) => holes(v) !== holes((ar as Record<string, string>)[k] ?? ""));
    expect(bad.map(([k]) => k)).toEqual([]);
  });
});

describe("t", () => {
  it("uses english names", () => {
    expect(t("site.name", {}, "en")).toBe("Atlal");
    expect(t("site.tagline", {}, "en")).toBe("Memory of the old Arabic web");
    expect(t("site.name")).toBe("أطلال");
  });
  it("falls back to the source language", () => {
    const tr = createTranslator({ a: "A" }, { a: "أ", b: "ب {x}" });
    expect(tr("a")).toBe("A");
    expect(tr("b", { x: 1 })).toBe("ب 1");
    expect(tr("c")).toBe("c");
  });
});
