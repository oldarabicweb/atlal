import { describe, expect, it } from "vitest";
import { parseShotEdits } from "../src/lib/forms";

const form = (pairs: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of pairs) f.append(k, v);
  return f;
};

describe("parseShotEdits", () => {
  it("reads captions, years and ticked boxes", () => {
    const f = form([["shot_id", "4"], ["caption_4", " الصفحة الرئيسية "], ["year_4", "2005"], ["shot_id", "5"], ["caption_5", ""], ["year_5", ""], ["remove_5", "on"]]);
    expect(parseShotEdits(f)).toEqual([
      { id: 4, caption: "الصفحة الرئيسية", year: 2005, remove: false },
      { id: 5, caption: "", year: null, remove: true },
    ]);
  });

  it("removes the shot whose delete now button was pressed and keeps the other edits", () => {
    const f = form([["shot_id", "4"], ["caption_4", "قديمة"], ["year_4", "2003"], ["shot_id", "5"], ["caption_5", ""], ["year_5", "2026"], ["delete_now", "5"]]);
    expect(parseShotEdits(f)).toEqual([
      { id: 4, caption: "قديمة", year: 2003, remove: false },
      { id: 5, caption: "", year: 2026, remove: true },
    ]);
  });

  it("ignores years outside the plausible range and ids that are not numbers", () => {
    const f = form([["shot_id", "x"], ["shot_id", "6"], ["year_6", "12345"]]);
    expect(parseShotEdits(f)).toEqual([{ id: 6, caption: "", year: null, remove: false }]);
  });
});
