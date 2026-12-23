import type { Snapshot } from "./wayback.ts";

export type Progress = { at: string; result: string; id?: number; slug?: string; first?: number; last?: number; pages?: boolean; shots?: string[] };

export function needsShots(p: Progress | undefined): p is Progress & { id: number } {
  return !!p && p.result === "created" && p.pages === false && !!p.id;
}

export async function takeShots(plan: Snapshot[], max: number, p: Progress, shoot: (s: Snapshot) => Promise<boolean>, save: () => Promise<void>): Promise<number> {
  const done = (p.shots ??= []);
  let added = 0;
  for (const s of plan) {
    if (done.length >= max) break;
    if (done.includes(s.timestamp)) continue;
    if (!(await shoot(s))) continue;
    done.push(s.timestamp);
    added++;
    await save();
  }
  p.pages = true;
  await save();
  return added;
}
