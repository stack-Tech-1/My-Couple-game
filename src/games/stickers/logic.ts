import { z } from "zod";
import type { GameLogic, Outcome, PlayerId, PlayerList } from "@/games/_engine/types";
import { makeRng, shuffle } from "@/games/_engine/rng";
import { stickerMediaSchema, type StickerMedia } from "@/lib/chat/types";
import { STICKER_QUESTIONS, type StickerQuestion } from "@/content/stickers";

/**
 * Stickers (couple and friend rooms, 2 to 8, Plus). A question lands on the table; everyone picks a
 * sticker in secret; then the stickers drop onto the table one by one, each with its owner's name.
 * Nobody wins. Picks stay hidden from everyone else until the reveal starts. The reveal plays on
 * the server's clock, so everyone sees the same drop at the same moment, and Next question only
 * opens a few seconds after the pile is complete.
 */
export const ROUNDS = 10;
export const PICK_MS = 30_000;
/** A moment before the first sticker drops. */
export const LEAD_MS = 800;
/** Between one sticker landing and the next. */
export const STEP_MS = 2_000;
/** How long the finished pile (and the share button) shows before Next question appears. */
export const NEXT_AFTER_MS = 4_500;
/** Late picks and ticks that crossed the deadline in flight. */
const GRACE_MS = 1_500;

export type StickerRound = {
  question: string;
  /** Reveal order: everyone who picked, in a shuffled order that changes each question. */
  order: PlayerId[];
  picks: Record<PlayerId, StickerMedia>;
  /** Who each person laughed at (one each, changeable). */
  laughs: Record<PlayerId, PlayerId>;
  revealAt: number | null;
};

export type StickersState = {
  players: PlayerList;
  roomId: string | null;
  questions: string[];
  orders: PlayerId[][];
  round: number;
  phase: "pick" | "reveal" | "done";
  /** Picking closes this long after the first pick of the question (null until someone picks). */
  deadline: number | null;
  rounds: StickerRound[];
};

export type StickersMove =
  | { type: "pick"; round: number; sticker: StickerMedia }
  | { type: "tick"; round: number }
  | { type: "laugh"; round: number; at: PlayerId }
  | { type: "next"; round: number };

export type PileView = {
  question: string;
  order: PlayerId[];
  picks: Record<PlayerId, StickerMedia>;
  laughs: Record<PlayerId, number>;
};

export type StickersView = {
  players: PlayerList;
  me: PlayerId;
  total: number;
  index: number;
  question: string;
  phase: StickersState["phase"];
  deadline: number | null;
  /** While picking: who has picked. Never what. */
  picked: PlayerId[];
  myPick: StickerMedia | null;
  reveal: (PileView & { revealAt: number; pileAt: number; nextAt: number; myLaugh: PlayerId | null }) | null;
  /** Finished questions, for the end of the game. */
  history: PileView[];
  finished: boolean;
};

const round = z.number().int().min(0).max(ROUNDS - 1);
const moveSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("pick"), round, sticker: stickerMediaSchema }),
  z.object({ type: z.literal("tick"), round }),
  z.object({ type: z.literal("laugh"), round, at: z.uuid() }),
  z.object({ type: z.literal("next"), round }),
]) as z.ZodType<StickersMove>;

/** Questions for this room: its own kind plus the ones for both. */
export function questionsFor(all: StickerQuestion[], kind: "couple" | "friends"): string[] {
  return all.filter((q) => q.for === kind || q.for === "both").map((q) => q.text);
}

/** Starter stickers live under starter/; a room's own under <room id>/stickers/. */
export function stickerAllowed(s: Pick<StickersState, "roomId">, m: StickerMedia): boolean {
  if (m.path.includes("..") || m.path.startsWith("/")) return false;
  if (m.scope === "starter") return /^starter\/[\w.-]+$/.test(m.path);
  return s.roomId ? m.path.startsWith(`${s.roomId}/stickers/`) : true;
}

export const pileAt = (r: StickerRound) => (r.revealAt ?? 0) + r.order.length * STEP_MS;
export const nextAt = (r: StickerRound) => pileAt(r) + NEXT_AFTER_MS;

function reveal(s: StickersState, now: number): StickersState {
  const cur = s.rounds[s.round]!;
  const order = s.orders[s.round]!.filter((p) => p in cur.picks);
  const rounds = s.rounds.map((r, i) => (i === s.round ? { ...r, order, revealAt: now + LEAD_MS } : r));
  return { ...s, phase: "reveal", rounds };
}

const counts = (r: StickerRound): Record<PlayerId, number> => {
  const out: Record<PlayerId, number> = Object.fromEntries(r.order.map((p) => [p, 0]));
  for (const at of Object.values(r.laughs)) if (at in out) out[at]!++;
  return out;
};
const pile = (r: StickerRound): PileView => ({ question: r.question, order: r.order, picks: Object.fromEntries(r.order.map((p) => [p, r.picks[p]!])), laughs: counts(r) });

export const stickers: GameLogic<StickersState, StickersMove, StickersView, Record<string, never>, PlayerList> = {
  id: "stickers",
  category: "personal",
  minPlayers: 2,
  maxPlayers: 8,
  estimatedMinutes: 8,
  moveSchema,
  rules: {
    summary: "A question lands on the table. Everyone answers with a sticker, in secret. Then the stickers drop one by one. No winners.",
    sections: [
      { title: "Picking", body: [`${ROUNDS} questions. Pick a sticker: one from the starter pack, or one your room made. Once the first person picks, everyone else has ${PICK_MS / 1000} seconds.`, "Nobody sees your pick until the reveal. Anyone who doesn't pick in time sits that question out."] },
      { title: "The reveal", body: ["The stickers drop onto the table one at a time, each with its owner's name, in a new order every question.", "Tap the one that got you. It only adds laughs; nobody wins."] },
      { title: "Next", body: ["Share the pile as a picture, then anyone can go to the next question."] },
    ],
  },

  initialState(seed, players, _config, ctx) {
    const rng = makeRng(seed);
    const kind = ctx.roomKind ?? (players.length > 2 ? "friends" : "couple");
    let pool = questionsFor(ctx.content?.sticker_question ?? STICKER_QUESTIONS, kind);
    if (!pool.length) pool = questionsFor(STICKER_QUESTIONS, kind);
    const questions = shuffle(pool, rng).slice(0, ROUNDS);
    const orders = questions.map(() => shuffle([...players], rng));
    return {
      players: [...players],
      roomId: ctx.roomId ?? null,
      questions,
      orders,
      round: 0,
      phase: "pick",
      deadline: null,
      rounds: [{ question: questions[0]!, order: [], picks: {}, laughs: {}, revealAt: null }],
    };
  },

  validateMove(s, move, by, ctx) {
    if (!s.players.includes(by) || move.round !== s.round || s.phase === "done") return false;
    const cur = s.rounds[s.round]!;
    switch (move.type) {
      case "pick":
        return s.phase === "pick" && (s.deadline === null || ctx.now <= s.deadline + GRACE_MS) && stickerAllowed(s, move.sticker);
      case "tick":
        return s.phase === "pick" && s.deadline !== null && ctx.now >= s.deadline;
      case "laugh":
        return s.phase === "reveal" && move.at !== by && cur.order.includes(move.at) && ctx.now >= pileAt(cur) - GRACE_MS;
      case "next":
        return s.phase === "reveal" && ctx.now >= nextAt(cur) - 500;
    }
  },

  applyMove(s, move, by, ctx) {
    const cur = s.rounds[s.round]!;
    const put = (r: StickerRound): StickersState => ({ ...s, rounds: s.rounds.map((x, i) => (i === s.round ? r : x)) });
    switch (move.type) {
      case "pick": {
        const next = { ...put({ ...cur, picks: { ...cur.picks, [by]: move.sticker } }), deadline: s.deadline ?? ctx.now + PICK_MS };
        const all = s.players.every((p) => p in next.rounds[s.round]!.picks);
        return all ? reveal(next, ctx.now) : next;
      }
      case "tick":
        return reveal(s, ctx.now);
      case "laugh":
        return put({ ...cur, laughs: { ...cur.laughs, [by]: move.at } });
      case "next": {
        const i = s.round + 1;
        if (i >= s.questions.length) return { ...s, phase: "done" };
        return { ...s, round: i, phase: "pick", deadline: null, rounds: [...s.rounds, { question: s.questions[i]!, order: [], picks: {}, laughs: {}, revealAt: null }] };
      }
    }
  },

  isOver(s): Outcome {
    return s.phase === "done" ? { over: true, complete: true } : { over: false };
  },

  viewFor(s, player) {
    const cur = s.rounds[s.round]!;
    const showing = s.phase === "reveal" && cur.revealAt !== null;
    const finishedRounds = s.phase === "done" ? s.rounds : s.rounds.slice(0, s.round);
    return {
      players: s.players,
      me: player,
      total: s.questions.length,
      index: s.round,
      question: cur.question,
      phase: s.phase,
      deadline: s.deadline,
      picked: s.phase === "pick" ? s.players.filter((p) => p in cur.picks) : [],
      myPick: cur.picks[player] ?? null,
      reveal: showing ? { ...pile(cur), revealAt: cur.revealAt!, pileAt: pileAt(cur), nextAt: nextAt(cur), myLaugh: cur.laughs[player] ?? null } : null,
      history: finishedRounds.map(pile),
      finished: s.phase === "done",
    };
  },
};
