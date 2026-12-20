import { describe, it, expect } from "vitest";
import { checkTranslation, TRANSLATION_LANGS, isLatinName } from "../src/lib/translation";

const ok = { name: "Egyptian GNU/Linux User Group", summary: "A volunteer group for free software.", story_md: "" };

describe("checkTranslation", () => {
  it("accepts a valid english translation", () => {
    expect(checkTranslation("en", ok)).toEqual([]);
  });
  it("rejects a language that is not offered", () => {
    expect(checkTranslation("fr", ok).map((m) => m.key)).toEqual(["translate.lang_bad"]);
    expect(checkTranslation("ar", ok).map((m) => m.key)).toEqual(["translate.lang_bad"]);
  });
  it("checks the name length from 2 to 200", () => {
    expect(checkTranslation("en", { ...ok, name: "E" }).map((m) => m.key)).toEqual(["translate.name_bad"]);
    expect(checkTranslation("en", { ...ok, name: "x".repeat(201) }).map((m) => m.key)).toEqual(["translate.name_bad"]);
    expect(checkTranslation("en", { ...ok, name: "  EG  " })).toEqual([]);
  });
  it("checks the summary length from 10 to 1000", () => {
    expect(checkTranslation("en", { ...ok, summary: "short" }).map((m) => m.key)).toEqual(["translate.summary_bad"]);
    expect(checkTranslation("en", { ...ok, summary: "x".repeat(1001) }).map((m) => m.key)).toEqual(["translate.summary_bad"]);
  });
  it("limits the story to 20000 characters", () => {
    expect(checkTranslation("en", { ...ok, story_md: "x".repeat(20001) }).map((m) => m.key)).toEqual(["translate.story_long"]);
    expect(checkTranslation("en", { ...ok, story_md: "x".repeat(20000) })).toEqual([]);
  });
  it("offers english only", () => {
    expect(TRANSLATION_LANGS).toEqual(["en"]);
  });
});

describe("isLatinName", () => {
  it("is true only when the name has no arabic letter", () => {
    expect(isLatinName("EGLUG")).toBe(true);
    expect(isLatinName("جنو/لينكس مصر")).toBe(false);
    expect(isLatinName("Arab Team ٢٠٠٠")).toBe(true);
    expect(isLatinName("")).toBe(false);
  });
});
