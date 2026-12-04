/** Friend rooms: shared by the server and the gang cards. */
import { MOST_LIKELY } from "@/content/most-likely";
import type { FreeStatus } from "@/lib/together/now-types";

export type GangMember = { id: string; name: string; status: FreeStatus | null; label: string | null; here: boolean };
export type GameNight = { id: string; at: string; gameId: string | null; createdBy: string | null; rsvps: Record<string, "in" | "maybe" | "cant"> };
export type GroupQuestion = {
  day: string;
  prompt: string;
  myVote: string | null;
  voted: number;
  revealed: boolean;
  /** Once revealed: votes per person, most first. */
  results: { id: string; votes: number }[];
};
export type WordRow = { id: string; guesses: number; solved: boolean; finishedAt: string | null };
export type GangState = {
  members: GangMember[];
  streak: number;
  /** How many of you need to show up for a day to count. */
  need: number;
  night: GameNight | null;
  meet: { id: string; title: string; on: string; days: number } | null;
  question: GroupQuestion;
  word: WordRow[];
  /** Game id → who holds its crown (won it last in this room). */
  crowns: Record<string, string>;
};

/** A day counts for the gang when at least half of you (and at least two) showed up. */
export const gangNeed = (members: number) => Math.max(2, Math.ceil(members / 2));

/** The group question for a room on a day: the same for everyone in it, different between rooms. */
export function groupPrompt(roomId: string, day: string): string {
  let h = 0;
  for (const c of `${roomId}:${day}`) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `Who in this group is most likely to ${MOST_LIKELY[h % MOST_LIKELY.length]}?`;
}

/** The answers are revealed at 8pm (Lagos), or as soon as everyone has voted. */
export const REVEAL_HOUR = 20;

/** Today's word, ranked: solved first, then fewest guesses, then soonest. */
export function rankWord(rows: WordRow[]): WordRow[] {
  return [...rows].sort((a, b) => Number(b.solved) - Number(a.solved) || a.guesses - b.guesses || (Date.parse(a.finishedAt ?? "9999") - Date.parse(b.finishedAt ?? "9999")));
}
