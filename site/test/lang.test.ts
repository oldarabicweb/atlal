import { describe, expect, it } from "vitest";
import { splitLang, localize, alternates, safeNext, safeLocal, langOf } from "../src/lib/lang";

describe("splitLang", () => {
  it("reads the english prefix", () => {
    expect(splitLang("/en")).toEqual({ lang: "en", path: "/" });
    expect(splitLang("/en/")).toEqual({ lang: "en", path: "/" });
    expect(splitLang("/en/e/eglug")).toEqual({ lang: "en", path: "/e/eglug" });
  });
  it("leaves arabic and lookalike paths alone", () => {
    expect(splitLang("/english")).toEqual({ lang: "ar", path: "/english" });
    expect(splitLang("/e/eglug")).toEqual({ lang: "ar", path: "/e/eglug" });
    expect(splitLang("/")).toEqual({ lang: "ar", path: "/" });
  });
});

describe("localize", () => {
  it("prefixes public pages in english", () => {
    expect(localize("/e/eglug?x=1", "en")).toBe("/en/e/eglug?x=1");
    expect(localize("/", "en")).toBe("/en");
    expect(localize("/?page=2", "en")).toBe("/en?page=2");
    expect(localize("/e/eglug#translate", "en")).toBe("/en/e/eglug#translate");
  });
  it("keeps machine addresses and other sites unprefixed", () => {
    expect(localize("/files/shots/1/a.png", "en")).toBe("/files/shots/1/a.png");
    expect(localize("/admin/e/1", "en")).toBe("/admin/e/1");
    expect(localize("/admin", "en")).toBe("/admin");
    expect(localize("/auth/github?next=/en", "en")).toBe("/auth/github?next=/en");
    expect(localize("/logout", "en")).toBe("/logout");
    expect(localize("/open-data.json", "en")).toBe("/open-data.json");
    expect(localize("/favicon.svg", "en")).toBe("/favicon.svg");
    expect(localize("https://x.org", "en")).toBe("https://x.org");
    expect(localize("#top", "en")).toBe("#top");
  });
  it("keeps arabic paths as they are", () => {
    expect(localize("/e/eglug", "ar")).toBe("/e/eglug");
  });
  it("does not prefix twice", () => {
    expect(localize("/en/e/eglug", "en")).toBe("/en/e/eglug");
  });
});

describe("alternates", () => {
  it("gives both versions", () => {
    expect(alternates("/search?q=x")).toEqual({ ar: "/search?q=x", en: "/en/search?q=x" });
    expect(alternates("/")).toEqual({ ar: "/", en: "/en" });
  });
});

describe("safeNext", () => {
  it("blocks sign in pages in both languages", () => {
    expect(safeNext("/en/login")).toBe("/");
    expect(safeNext("/en/gate?next=/")).toBe("/");
    expect(safeNext("/login")).toBe("/");
    expect(safeNext("/auth/callback")).toBe("/");
  });
  it("keeps normal pages in both languages", () => {
    expect(safeNext("/en/e/eglug")).toBe("/en/e/eglug");
    expect(safeNext("/en")).toBe("/en");
    expect(safeNext("/english")).toBe("/english");
  });
  it("rejects other sites", () => {
    expect(safeLocal("//evil.com")).toBe("/");
    expect(safeLocal("/\\evil.com")).toBe("/");
    expect(safeLocal("https://evil.com")).toBe("/");
  });
});

describe("langOf", () => {
  it("reads the language of an address with a query", () => {
    expect(langOf("/en/e/eglug?x=1")).toBe("en");
    expect(langOf("/en?x=1")).toBe("en");
    expect(langOf("/e/eglug")).toBe("ar");
    expect(langOf(null)).toBe("ar");
  });
});
