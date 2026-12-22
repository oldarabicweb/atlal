import { describe, expect, it } from "vitest";
import { shotPlan } from "../src/wayback.ts";
import { looksParked } from "../src/extract.ts";

const yearly = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ timestamp: `${from + i}0601000000`, original: "http://example.com/", year: from + i }));

describe("shotPlan", () => {
  it("only offers captures from before 2012", () => {
    const plan = shotPlan(yearly(2004, 2026), 3);
    expect(plan.length).toBeGreaterThan(0);
    expect(plan.every((s) => Number(s.captured_at.slice(0, 4)) < 2012)).toBe(true);
  });

  it("puts the first, the last in scope and a middle year before the fallbacks", () => {
    const plan = shotPlan(yearly(1999, 2026), 3);
    const years = plan.map((s) => Number(s.captured_at.slice(0, 4)));
    expect(years.slice(0, 3).sort()).toEqual([1999, 2005, 2011].sort());
    expect(years.length).toBeGreaterThan(3);
    expect(new Set(years).size).toBe(years.length);
  });

  it("offers nothing when every capture is from 2012 or later", () => {
    expect(shotPlan(yearly(2012, 2020), 3)).toEqual([]);
  });
});

describe("looksParked", () => {
  it("spots a parked domain page", () => {
    expect(looksParked("eglug.org is coming soon. This domain is managed at NameBright.com")).toBe(true);
  });

  it("spots error and placeholder pages", () => {
    expect(looksParked("The page cannot be found")).toBe(true);
    expect(looksParked("404 - File or directory not found.")).toBe(true);
    expect(looksParked("Under Construction")).toBe(true);
    expect(looksParked("الموقع تحت الإنشاء")).toBe(true);
    expect(looksParked("This domain is for sale! Buy this domain")).toBe(true);
  });

  it("keeps a real page that mentions something coming soon", () => {
    const real = "منتديات عرب هاردوير ".repeat(80) + " the new reviews section is coming soon";
    expect(looksParked(real)).toBe(false);
  });

  it("keeps an ordinary short page", () => {
    expect(looksParked("جنو/لينكس مصر، مجموعة مستخدمي لينكس في مصر")).toBe(false);
  });
});
