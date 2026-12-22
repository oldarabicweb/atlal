export const VIEW_WINDOW_MS = 6 * 60 * 60 * 1000;

export function viewDue(last: number | null, now: number): boolean {
  if (last === null || !Number.isFinite(last) || last > now) return true;
  return now - last >= VIEW_WINDOW_MS;
}

export type Reaction = { kind: "like" | "fav"; on: boolean };

const ACTIONS: Record<string, Reaction> = {
  like: { kind: "like", on: true },
  unlike: { kind: "like", on: false },
  fav: { kind: "fav", on: true },
  unfav: { kind: "fav", on: false },
};

export function parseReaction(action: string): Reaction | null {
  return Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : null;
}

export function sameSite(requestUrl: string, origin: string | null): boolean {
  if (!origin || origin === "null") return false;
  try {
    return new URL(origin).origin === new URL(requestUrl).origin;
  } catch {
    return false;
  }
}
