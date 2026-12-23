import { describe, expect, it } from "vitest";
import { needsShots, takeShots, type Progress } from "../src/steps.ts";
import type { Snapshot } from "../src/wayback.ts";

const plan = [1999, 2005, 2011, 2002, 2008].map((y) => ({ timestamp: `${y}0601000000`, captured_at: `${y}-06-01` })) as Snapshot[];
const draft = (more: Partial<Progress> = {}): Progress => ({ at: "", result: "created", id: 7, pages: false, ...more });

describe("needsShots", () => {
  it("picks up a draft whose screenshots never finished", () => {
    expect(needsShots(draft())).toBe(true);
  });
  it("leaves finished drafts and entries it did not create alone", () => {
    expect(needsShots(draft({ pages: true }))).toBe(false);
    expect(needsShots({ at: "", result: "exists", id: 7 })).toBe(false);
    expect(needsShots(undefined)).toBe(false);
  });
});

describe("takeShots", () => {
  it("records every upload as it happens and marks the draft finished", async () => {
    const p = draft();
    const saved: number[] = [];
    await takeShots(plan, 3, p, async () => true, async () => void saved.push(p.shots?.length ?? 0));
    expect(p.shots).toEqual(plan.slice(0, 3).map((s) => s.timestamp));
    expect(p.pages).toBe(true);
    expect(saved).toEqual([1, 2, 3, 3]);
  });
  it("keeps what was done when it crashes, and continues without repeating it", async () => {
    const p = draft();
    const crash = async (s: Snapshot) => {
      if (s === plan[1]) throw new Error("browser closed");
      return true;
    };
    await expect(takeShots(plan, 3, p, crash, async () => {})).rejects.toThrow("browser closed");
    expect(p.pages).toBe(false);
    expect(p.shots).toEqual([plan[0].timestamp]);
    const tried: string[] = [];
    await takeShots(plan, 3, p, async (s) => !!tried.push(s.timestamp), async () => {});
    expect(tried).toEqual([plan[1].timestamp, plan[2].timestamp]);
    expect(p.pages).toBe(true);
  });
  it("uses the fallback years when a capture is unusable", async () => {
    const p = draft();
    await takeShots(plan, 3, p, async (s) => s !== plan[0], async () => {});
    expect(p.shots).toEqual(plan.slice(1, 4).map((s) => s.timestamp));
  });
});
