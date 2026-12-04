import type { Match } from "./knockout";

export type AwardId = "wins" | "chatty" | "comeback" | "snail";
export const AWARD_INFO: Record<AwardId, { name: string; art: string; say: (n: number) => string }> = {
  wins: { name: "Most wins", art: "/together/award-wins.webp", say: (n) => `${n} ${n === 1 ? "win" : "wins"}` },
  chatty: { name: "The chattiest", art: "/together/award-chatty.webp", say: (n) => `${n} ${n === 1 ? "message" : "messages"}` },
  comeback: { name: "The comeback", art: "/together/award-comeback.webp", say: (n) => `${n} more ${n === 1 ? "win" : "wins"} than the month before` },
  snail: { name: "Never shows up", art: "/together/award-snail.webp", say: (n) => `here on ${n} ${n === 1 ? "day" : "days"}` },
};
export type Awards = { month: string; items: { id: AwardId; who: string; value: number }[] };

export type KnockoutState = {
  id: string;
  gameId: string;
  players: string[];
  createdBy: string | null;
  started: boolean;
  rounds: Match[][];
  champion: string | null;
  finishedAt: string | null;
};

export type DuelState = {
  id: string;
  /** Shown to the room that made it, until another gang joins. */
  code: string | null;
  pending: boolean;
  mine: { name: string; score: number };
  theirs: { name: string; score: number } | null;
  endsAt: string | null;
  over: boolean;
};

export type BirthdayState =
  | { kind: "sign"; forUser: string; name: string; when: "today" | "tomorrow" | "soon"; signed: boolean; count: number }
  | { kind: "mine"; messages: { by: string; message: string }[] };

export type DoubleDate = { teams: { ids: [string, string]; wins: number }[] };

export type Extras = { awards: Awards | null; knockout: KnockoutState | null; duel: DuelState | null; birthday: BirthdayState | null; doubleDate: DoubleDate | null };

/**
 * Last month's awards from per-person numbers. Each needs a clear winner (no ties), and nobody
 * gets "never shows up" unless someone else was here more often.
 */
export function pickAwards(ids: string[], m: { wins: Map<string, number>; chats: Map<string, number>; days: Map<string, number>; winsBefore: Map<string, number> }): Awards["items"] {
  const top = (score: (id: string) => number, min: number) => {
    const sorted = [...ids].map((id) => ({ id, v: score(id) })).sort((a, b) => b.v - a.v);
    const [a, b] = sorted;
    return a && a.v >= min && (!b || a.v > b.v) ? a : null;
  };
  const items: Awards["items"] = [];
  const w = top((id) => m.wins.get(id) ?? 0, 1);
  if (w) items.push({ id: "wins", who: w.id, value: w.v });
  const c = top((id) => m.chats.get(id) ?? 0, 5);
  if (c) items.push({ id: "chatty", who: c.id, value: c.v });
  const cb = top((id) => (m.wins.get(id) ?? 0) - (m.winsBefore.get(id) ?? 0), 2);
  if (cb && cb.id !== w?.id) items.push({ id: "comeback", who: cb.id, value: cb.v });
  const least = [...ids].map((id) => ({ id, v: m.days.get(id) ?? 0 })).sort((a, b) => a.v - b.v);
  const [s, next] = least;
  if (s && next && s.v < next.v && ids.length >= 3) items.push({ id: "snail", who: s.id, value: s.v });
  return items;
}
