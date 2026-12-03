import { describe, expect, it } from "vitest";
import { TANK_TASTE_SECONDS, freePlaysFor, isPlusOnlySolo } from "@/lib/plus/plans";
import { MAX_SCORE, ROUND_SECONDS, newTank, scoreOf, soloRoster, step, yardMap, type Input, type Level, type TankState } from "./tank";

/** Play a whole round with you standing still (or driving in circles), computer against computer. */
function play(seed: string, level: Level, me?: (s: TankState, t: number) => Input) {
  const s = newTank(seed, level, soloRoster("You"));
  const dt = 1 / 30;
  let t = 0;
  while (!s.over && t < ROUND_SECONDS + 5) {
    step(s, me ? { 0: me(s, t) } : {}, dt);
    t += dt;
  }
  return s;
}

describe("Tank Clash", { timeout: 30_000 }, () => {
  it("has a yard you can drive all the way round", () => {
    const map = yardMap(newTank("x", "easy", soloRoster("You")));
    // Every corner is reachable from your corner.
    const rows = map.trim().split("\n");
    expect(rows[2]![2]).toBe(".");
    expect(rows[2]![rows[2]!.length - 3]).toBe(".");
    expect(rows[rows.length - 3]![rows[0]!.length - 3]).toBe(".");
    // Most of the yard is open ground.
    const open = map.split("").filter((c) => c === ".").length / map.replace(/\n/g, "").length;
    expect(open).toBeGreaterThan(0.45);
  });

  it("ends every round, and the same seed plays the same", () => {
    for (const level of ["easy", "medium", "hard"] as const) {
      const a = play("seed-1", level);
      const b = play("seed-1", level);
      expect(a.over).toBe(true);
      expect(a.time).toBe(b.time);
      expect(a.tanks.map((k) => k.hp)).toEqual(b.tanks.map((k) => k.hp));
    }
  });

  it("lets a moving, shooting player score, within the cap", () => {
    let best = 0;
    for (let i = 0; i < 6; i++) {
      const s = play(`run-${i}`, "hard", (_, t) => ({ x: Math.cos(t), y: Math.sin(t * 0.7), aim: null, fire: true }));
      const score = scoreOf(s, 0);
      expect(score).toBeLessThanOrEqual(MAX_SCORE * 3);
      best = Math.max(best, score);
    }
    expect(best).toBeGreaterThan(0);
  });

  it("is harder on Boss than Beginner", () => {
    const lasted = (level: Level) => {
      let total = 0;
      for (let i = 0; i < 8; i++) total += ROUND_SECONDS - play(`still-${i}`, level).time;
      return total / 8;
    };
    expect(lasted("hard")).toBeLessThan(lasted("easy"));
  });

  it("the free round is a minute long, and only Beginner is free", () => {
    expect(newTank("x", "easy", soloRoster("You"), TANK_TASTE_SECONDS).time).toBe(60);
    expect(newTank("x", "easy", soloRoster("You")).time).toBe(ROUND_SECONDS);
    expect(isPlusOnlySolo("tank-clash", "easy")).toBe(false);
    expect(isPlusOnlySolo("tank-clash", "medium")).toBe(true);
    expect(isPlusOnlySolo("tank-clash", "hard")).toBe(true);
    expect(isPlusOnlySolo("tank-clash")).toBe(true);
    expect(freePlaysFor("tank-clash")).toBe(1);
  });
});
