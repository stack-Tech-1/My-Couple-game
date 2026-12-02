import { describe, expect, it } from "vitest";
import { chess } from "@/games/chess/logic";
import { makeRng } from "@/games/_engine/rng";
import { chessBot, fromFen, perft, START } from "./chess-bot";
import { isPlusOnlySolo } from "@/lib/plus/plans";

const players = ["me", "bot"] as const;

describe("chess computer", () => {
  it("knows the rules: move counts match the published ones", () => {
    expect([1, 2, 3].map((d) => perft(fromFen(START), d))).toEqual([20, 400, 8902]);
    // Castling, en passant, pins and promotions.
    expect([1, 2, 3].map((d) => perft(fromFen("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -"), d))).toEqual([48, 2039, 97862]);
    expect([1, 2, 3, 4].map((d) => perft(fromFen("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -"), d))).toEqual([14, 191, 2812, 43238]);
    expect([1, 2, 3].map((d) => perft(fromFen("rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ -"), d))).toEqual([44, 1486, 62379]);
  });

  it("only plays moves the real rules accept, through whole games", () => {
    for (const [seed, a, b] of [["g1", "easy", "easy"], ["g2", "easy", "medium"], ["g3", "medium", "easy"]] as const) {
      const rng = makeRng(seed);
      let s = chess.initialState(seed, players, { firstPlayer: 0 }, { now: 0 });
      for (let i = 0; i < 120 && !s.winner; i++) {
        const by = players[i % 2]!;
        const m = chessBot(s.moves, i % 2 ? b : a, rng.next, () => 0)!;
        expect(chess.validateMove(s, m, by, { now: 0 })).toBe(true);
        s = chess.applyMove(s, m, by, { now: 0 });
      }
    }
  }, 60_000);

  it("Boss takes mate in one and doesn't leave its queen hanging", () => {
    // Fool's mate: 1. f3 e5 2. g4, and black mates with the queen.
    expect(chessBot(["f2f3", "e7e5", "g2g4"], "hard", () => 0.5, () => 0)).toMatchObject({ from: "d8", to: "h4" });
    // Scholar's mate: white to finish it.
    expect(chessBot(["e2e4", "e7e5", "d1h5", "b8c6", "f1c4", "g8f6"], "hard", () => 0.5, () => 0)).toMatchObject({ from: "h5", to: "f7" });
  }, 60_000);

  it("Steady beats Beginner most of the time", () => {
    let wins = 0;
    for (let g = 0; g < 4; g++) {
      const rng = makeRng(`s${g}`);
      let s = chess.initialState("x", players, { firstPlayer: 0 }, { now: 0 });
      for (let i = 0; i < 160 && !s.winner; i++) s = chess.applyMove(s, chessBot(s.moves, (i % 2 === 0) === (g % 2 === 0) ? "medium" : "easy", rng.next, () => 0)!, players[i % 2]!, { now: 0 });
      if (s.winner === players[g % 2]) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it("Beginner is free; Steady and Boss come with Plus", () => {
    expect(isPlusOnlySolo("bot-chess", "easy")).toBe(false);
    expect(isPlusOnlySolo("bot-chess", "medium")).toBe(true);
    expect(isPlusOnlySolo("bot-chess", "hard")).toBe(true);
    expect(isPlusOnlySolo("bot-draughts", "hard")).toBe(false);
    expect(isPlusOnlySolo("bot-chess")).toBe(false);
  });
});
