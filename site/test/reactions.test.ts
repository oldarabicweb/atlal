import { describe, expect, it } from "vitest";
import { viewDue, VIEW_WINDOW_MS, parseReaction, sameSite } from "../src/lib/reactions";

describe("viewDue", () => {
  const now = 1_800_000_000_000;

  it("counts a first visit", () => {
    expect(viewDue(null, now)).toBe(true);
  });

  it("does not count the same browser again within the window", () => {
    expect(viewDue(now - 60_000, now)).toBe(false);
    expect(viewDue(now - VIEW_WINDOW_MS + 1, now)).toBe(false);
  });

  it("counts again once the window has passed", () => {
    expect(viewDue(now - VIEW_WINDOW_MS, now)).toBe(true);
  });

  it("counts when the stored time is broken or in the future", () => {
    expect(viewDue(Number.NaN, now)).toBe(true);
    expect(viewDue(now + VIEW_WINDOW_MS * 4, now)).toBe(true);
  });
});

describe("parseReaction", () => {
  it("reads the four reaction actions", () => {
    expect(parseReaction("like")).toEqual({ kind: "like", on: true });
    expect(parseReaction("unlike")).toEqual({ kind: "like", on: false });
    expect(parseReaction("fav")).toEqual({ kind: "fav", on: true });
    expect(parseReaction("unfav")).toEqual({ kind: "fav", on: false });
  });

  it("ignores every other action", () => {
    expect(parseReaction("memory")).toBeNull();
    expect(parseReaction("")).toBeNull();
    expect(parseReaction("LIKE")).toBeNull();
  });
});

describe("sameSite", () => {
  const site = "https://atlal.saeed.cool/api/view";

  it("accepts requests sent from the site itself", () => {
    expect(sameSite(site, "https://atlal.saeed.cool")).toBe(true);
  });

  it("refuses requests from other sites or with no origin", () => {
    expect(sameSite(site, "https://evil.example")).toBe(false);
    expect(sameSite(site, "http://atlal.saeed.cool")).toBe(false);
    expect(sameSite(site, null)).toBe(false);
    expect(sameSite(site, "null")).toBe(false);
  });
});
