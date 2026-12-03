import { describe, expect, it } from "vitest";
import { runMove, MoveRejected } from "@/games/_engine/runner";
import { readPass, signPass, tankRoster, type RoundResult } from "@/lib/tank/net";
import { newTank, step } from "@/lib/solo/games/tank";
import { tankYard, type TankYardState } from "./logic";
import type { Players } from "@/games/_engine/types";

const P = ["00000000-0000-4000-8000-00000000000a", "00000000-0000-4000-8000-00000000000b"] as const;
const ctx = (verified?: RoundResult) => ({ now: 0, ...(verified ? { verified } : {}) });
const st = [
  { hits: 1, kos: 0, hp: 2 },
  { hits: 0, kos: 0, hp: 1 },
];
const result = (s: TankYardState, w: number | null): RoundResult => ({ k: s.key, r: s.round, w, st });
const play = (s: TankYardState, w: number | null) => runMove(tankYard, s, { type: "round", result: "signed-elsewhere" }, P[0], ctx(result(s, w))).next as TankYardState;

describe("Tank Clash for two", () => {
  it("head to head: first to three rounds wins, draws count for nobody", () => {
    let s = tankYard.initialState("key", P, { mode: "versus" }, ctx());
    s = play(s, 1);
    s = play(s, null);
    s = play(s, 0);
    s = play(s, 0);
    expect(tankYard.isOver(s).over).toBe(false);
    s = play(s, 0);
    expect(s.wins).toEqual([3, 1]);
    expect(s.rounds.map((r) => r.won)).toEqual([P[1], null, P[0], P[0], P[0]]);
    expect(tankYard.isOver(s)).toEqual({ over: true, winner: P[0] });
  });

  it("same side: you two against the computer", () => {
    let s = tankYard.initialState("key", P, { mode: "team" }, ctx());
    for (let i = 0; i < 3; i++) s = play(s, 1);
    expect(tankYard.isOver(s)).toEqual({ over: true, coop: "loss" });
    let t = tankYard.initialState("key", P, { mode: "team" }, ctx());
    for (let i = 0; i < 3; i++) t = play(t, 0);
    expect(tankYard.isOver(t)).toEqual({ over: true, coop: "win" });
  });

  it("stops after seven rounds", () => {
    let s = tankYard.initialState("key", P, { mode: "versus" }, ctx());
    for (let i = 0; i < 7; i++) s = play(s, null);
    expect(tankYard.isOver(s)).toEqual({ over: true, winner: "tie" });
  });

  it("only counts a result the server checked, for this match and this round", () => {
    const s = tankYard.initialState("key", P, { mode: "versus" }, ctx());
    const move = { type: "round", result: "signed-elsewhere" };
    expect(() => runMove(tankYard, s, move, P[0], ctx())).toThrow(MoveRejected);
    expect(() => runMove(tankYard, s, move, P[0], ctx({ ...result(s, 0), k: "other" }))).toThrow(MoveRejected);
    expect(() => runMove(tankYard, s, move, P[0], ctx({ ...result(s, 0), r: 2 }))).toThrow(MoveRejected);
    expect(() => runMove(tankYard, s, move, "someone-else", ctx(result(s, 0)))).toThrow(MoveRejected);
    // The second phone's copy of the same result is turned away once the round has moved on.
    const next = runMove(tankYard, s, move, P[0], ctx(result(s, 0))).next as TankYardState;
    expect(() => runMove(tankYard, next, move, P[1], ctx(result(s, 0)))).toThrow(MoveRejected);
  });

  it("never shows the match key", () => {
    const s = tankYard.initialState("secret-key", P, { mode: "versus" }, ctx());
    expect(JSON.stringify(tankYard.viewFor(s, P[0]))).not.toContain("secret-key");
  });
});

describe("passes", () => {
  it("a signed pass reads back, and a changed one doesn't", async () => {
    const pass = await signPass("s3cret", { a: 1 });
    expect(await readPass("s3cret", pass)).toEqual({ a: 1 });
    expect(await readPass("other", pass)).toBeNull();
    const [data, sig] = pass.split(".");
    const forged = Buffer.from(JSON.stringify({ a: 2 })).toString("base64url");
    expect(await readPass("s3cret", `${forged}.${sig}`)).toBeNull();
    expect(data).toBeTruthy();
  });
});

describe("the yard for two", () => {
  it("same side puts you two together against two computer tanks, and a round ends", () => {
    const { players, slots } = tankRoster(["Ada", "Obi"], "team");
    const s = newTank("k:1", "medium", players);
    expect(slots.map((i) => s.tanks[i]!.team)).toEqual([0, 0]);
    expect(s.tanks.filter((k) => k.bot).map((k) => k.team)).toEqual([1, 1]);
    for (let i = 0; i < 90 * 30 && !s.over; i++) step(s, {}, 1 / 30);
    expect(s.over).toBe(true);
  });
  it("head to head is just the two of you", () => {
    const { players } = tankRoster(["Ada", "Obi"], "versus");
    expect(players.map((p) => [p.team, p.bot])).toEqual([
      [0, false],
      [1, false],
    ]);
  });
});

describe("Tank Clash with friends", () => {
  const six = ["a", "b", "c", "d", "e", "f"].map((c) => `00000000-0000-4000-8000-00000000000${c}`);
  const st6 = (n: number) => Array.from({ length: n }, () => ({ hits: 0, kos: 0, hp: 3 }));
  const playN = (s: TankYardState, w: number | null) => runMove(tankYard, s, { type: "round", result: "x".repeat(12) }, s.players[0]!, ctx({ k: s.key, r: s.round, w, st: st6(s.players.length) })).next as TankYardState;

  it("everyone for themselves: each player's wins, first to three", () => {
    let s = tankYard.initialState("key", six.slice(0, 4) as unknown as Players, { mode: "versus" }, ctx());
    expect(s.wins).toEqual([0, 0, 0, 0]);
    for (const w of [2, 1, 2, null, 2]) s = playN(s, w);
    expect(s.wins).toEqual([0, 1, 3, 0]);
    expect(tankYard.isOver(s)).toEqual({ over: true, winner: six[2] });
  });

  it("two teams: Gold against Blue, and the match ends without a single winner", () => {
    let s = tankYard.initialState("key", six.slice(0, 5) as unknown as Players, { mode: "team" }, ctx());
    for (const w of [1, 1, 0, 1]) s = playN(s, w);
    expect(s.wins).toEqual([1, 3]);
    expect(s.rounds.map((r) => r.won)).toEqual(["Blue team", "Blue team", "Gold team", "Blue team"]);
    expect(tankYard.isOver(s)).toEqual({ over: true, complete: true });
  });

  it("line-ups: odd teams get a computer tank, sides alternate, everyone spawns on their own side", () => {
    const names = ["A", "B", "C", "D", "E"];
    const { players, slots } = tankRoster(names, "team");
    expect(players).toHaveLength(6);
    expect(players.filter((p) => p.bot)).toHaveLength(1);
    expect(players.filter((p) => p.team === 0)).toHaveLength(3);
    // Player i is on side i % 2, and their tank says so.
    slots.forEach((tank, i) => expect(players[tank]!.team).toBe(i % 2));
    // Gold tanks start low in the yard, Blue tanks high.
    const s = newTank("k:1", "medium", players);
    for (const t of s.tanks) expect(t.team === 0 ? t.y > 330 : t.y < 330).toBe(true);
    // Four friends: two against two, no computer.
    expect(tankRoster(["A", "B", "C", "D"], "team").players.some((p) => p.bot)).toBe(false);
    // Everyone for themselves with six: six sides.
    expect(new Set(tankRoster(["A", "B", "C", "D", "E", "F"], "versus").players.map((p) => p.team)).size).toBe(6);
  });

  it("a six-tank round ends", () => {
    for (const mode of ["versus", "team"] as const) {
      const s = newTank("k:2", "medium", tankRoster(["A", "B", "C", "D", "E", "F"], mode).players);
      for (let i = 0; i < 95 * 30 && !s.over; i++) step(s, {}, 1 / 30);
      expect(s.over).toBe(true);
    }
  });
});
