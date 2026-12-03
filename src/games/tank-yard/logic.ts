import { z } from "zod";
import type { GameLogic, Outcome, PlayerId, PlayerList } from "@/games/_engine/types";
import { TANK_MAX_ROUNDS, TANK_WINS, teamOfSlot, type RoundResult, type RoundStat, type TankMode } from "@/lib/tank/net";

/**
 * Tank Clash for two: the match, kept by Amah. The rounds themselves run on the game server
 * (workers/tank), which signs how each one ended; a round only counts here once Amah has
 * checked that signature (see submitMove), so the logic just keeps score.
 *
 * Against each other: you against your partner, first to three rounds.
 * Same side: you two against two computer tanks, first side to three rounds.
 */
export type TankYardConfig = { mode: TankMode };
export type TankRound = { n: number; /** Against each other: who won; Same side: "us" or "them"; null: a draw. */ won: PlayerId | "us" | "them" | null; st: RoundStat[] };
export type TankYardState = {
  players: PlayerList;
  mode: TankMode;
  /** Secret: names this match on the game server and goes into every pass. Never in a view. */
  key: string;
  round: number;
  /** Against each other: each player's rounds won. Same side: [yours, the computer's]. */
  wins: number[];
  rounds: TankRound[];
  done: boolean;
};
export type TankYardView = Omit<TankYardState, "key">;
export type TankYardMove = { type: "round"; result: string };

const moveSchema = z.object({ type: z.literal("round"), result: z.string().min(10).max(4000) });
const configSchema = z.object({ mode: z.enum(["versus", "team"]).default("versus") });

/** The signed result, checked by the server before the move gets here. */
const checked = (ctx: { verified?: unknown }) => (ctx.verified ?? null) as RoundResult | null;

export const tankYard: GameLogic<TankYardState, TankYardMove, TankYardView, TankYardConfig> = {
  id: "tank-yard",
  category: "competitive",
  minPlayers: 2,
  maxPlayers: 2,
  estimatedMinutes: 8,
  rules: {
    summary: "Live tank battles in the Apapa container yard. First to three rounds.",
    sections: [
      {
        title: "Modes",
        body: ["Against each other: just you two in the yard.", "Same side: you two against two computer tanks."],
      },
      {
        title: "A round",
        body: [
          "Drag the left pad to drive. Tap the right pad to fire at the nearest tank, or drag it to aim a bounce.",
          "Three hits and a tank is out. The last side rolling wins the round. If the 90 seconds run out, the side with the most armour left wins.",
          "Shells bounce off the containers twice. Barriers and crates break. Pick up spanners, bolts, shells and shields.",
        ],
      },
      { title: "Winning", body: [`First to ${TANK_WINS} rounds wins. After ${TANK_MAX_ROUNDS} rounds, whoever is ahead wins.`] },
    ],
  },
  moveSchema,
  configSchema: configSchema as unknown as z.ZodType<TankYardConfig>,
  rematchKeeps: ["mode"],

  initialState(seed: string, players: PlayerList, config: TankYardConfig): TankYardState {
    const mode = config?.mode === "team" ? "team" : "versus";
    return { players, mode, key: seed, round: 1, wins: [0, 0], rounds: [], done: false };
  },

  validateMove(s, move, by, ctx) {
    if (s.done || !s.players.includes(by) || move.type !== "round") return false;
    const r = checked(ctx);
    return !!r && r.k === s.key && r.r === s.round && r.st.length === s.players.length;
  },

  applyMove(s, _move, _by, ctx) {
    const r = checked(ctx)!;
    const wins = [...s.wins];
    let won: TankRound["won"] = null;
    if (r.w !== null) {
      if (s.mode === "versus") {
        const slot = s.players.findIndex((_, i) => teamOfSlot("versus", i) === r.w);
        if (slot >= 0) {
          wins[slot]! += 1;
          won = s.players[slot]!;
        }
      } else {
        const ours = r.w === teamOfSlot("team", 0);
        wins[ours ? 0 : 1]! += 1;
        won = ours ? "us" : "them";
      }
    }
    const rounds = [...s.rounds, { n: s.round, won, st: r.st }];
    const done = wins.some((w) => w >= TANK_WINS) || s.round >= TANK_MAX_ROUNDS;
    return { ...s, wins, rounds, done, round: done ? s.round : s.round + 1 };
  },

  isOver(s): Outcome {
    if (!s.done) return { over: false };
    const [a = 0, b = 0] = s.wins;
    if (s.mode === "team") return { over: true, coop: a > b ? "win" : "loss" };
    if (a === b) return { over: true, winner: "tie" };
    return { over: true, winner: s.players[a > b ? 0 : 1]! };
  },

  viewFor(s): TankYardView {
    const { key: _key, ...view } = s;
    return view;
  },
};
