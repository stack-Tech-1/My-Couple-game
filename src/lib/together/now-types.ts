/** Shared by the server and the "Right now" card. */

export type FreeStatus = "work" | "free" | "done";
export type Ritual = { note: string | null; at: string };
export type NowPerson = {
  id: string;
  status: FreeStatus | null;
  until: string | null;
  /** "At work", "Free for 10 more minutes", "Done for the day". */
  label: string | null;
  /** Has done something in Amah today (counts for the streak). */
  here: boolean;
  morning: Ritual | null;
  night: Ritual | null;
};
export type NowState = {
  me: NowPerson;
  partner: NowPerson & { name: string };
  /** The countdown to the next time you see each other. */
  meet: { id: string; title: string; on: string; days: number } | null;
  dateNight: { id: string; at: string; note: string | null } | null;
  /** The once-a-month saved streak day is used up. */
  savedThisMonth: boolean;
};

/** How long "Free now" lasts, in minutes, by choice. */
export const FREE_FOR = [10, 30, 60] as const;

export function freeLabel(s: FreeStatus, until: string | null, now = Date.now()): string {
  if (s === "work") return "At work";
  if (s === "done") return "Done for the day";
  if (!until) return "Free now";
  const mins = Math.max(1, Math.round((Date.parse(until) - now) / 60_000));
  return mins >= 60 ? "Free for the next hour" : `Free for ${mins} more minute${mins === 1 ? "" : "s"}`;
}

/** Morning until noon, night from 8pm: when each card is offered (local time). */
export function ritualNow(hour: number): "morning" | "night" | null {
  if (hour >= 4 && hour < 12) return "morning";
  if (hour >= 20 || hour < 4) return "night";
  return null;
}

/** The streak days worth celebrating. */
export const STREAK_MILESTONES = [7, 30, 100, 365] as const;

/** Games short enough for a break, for two, and free for everyone. */
export const QUICK_GAMES = ["tic-tac-toe", "connect-four", "box-am"] as const;
/** A quick game nobody has moved in after this long is closed. */
export const QUICK_EXPIRES_MS = 10 * 60_000;
