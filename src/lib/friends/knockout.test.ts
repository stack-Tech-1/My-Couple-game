import { describe, expect, it } from "vitest";
import { bracket, draw, myMatch } from "./knockout";
import { pickAwards } from "./extras-types";
import { forfeitFor, FORFEITS } from "@/content/forfeits";

describe("the knockout", () => {
  const beats = (winners: Record<string, string>) => (a: string, b: string) => winners[[a, b].sort().join()] ?? null;

  it("pairs players, gives the odd one out a bye, and finds the champion", () => {
    // Round two: a v d, e through. Final: d v e.
    const w = beats({ "a,b": "a", "c,d": "d", "a,d": "d", "d,e": "e" });
    const b = bracket(["a", "b", "c", "d", "e"], w);
    expect(b.rounds[0]).toEqual([{ a: "a", b: "b", winner: "a" }, { a: "c", b: "d", winner: "d" }, { a: "e", b: null, winner: "e" }]);
    expect(b.champion).toBe("e");
  });

  it("waits for unplayed matches, and knows whose turn it is", () => {
    const b = bracket(["a", "b", "c", "d"], beats({ "a,b": "b" }));
    expect(b.champion).toBeNull();
    expect(myMatch(b, "c")).toEqual({ a: "c", b: "d", winner: null });
    expect(myMatch(b, "b")).toBeNull();
  });

  it("the draw is fixed by its seed and keeps everyone", () => {
    const p = ["a", "b", "c", "d", "e", "f"];
    expect(draw(p, "k1")).toEqual(draw(p, "k1"));
    expect([...draw(p, "k1")].sort()).toEqual(p);
  });
});

describe("monthly awards", () => {
  const m = (o: Record<string, number>) => new Map(Object.entries(o));
  it("needs a clear winner, and only names the snail when others did better", () => {
    const items = pickAwards(["a", "b", "c"], { wins: m({ a: 5, b: 2 }), chats: m({ b: 40, c: 40 }), days: m({ a: 20, b: 18, c: 3 }), winsBefore: m({ a: 4, b: 0 }) });
    expect(items.find((i) => i.id === "wins")?.who).toBe("a");
    expect(items.find((i) => i.id === "chatty")).toBeUndefined(); // a tie
    expect(items.find((i) => i.id === "comeback")?.who).toBe("b");
    expect(items.find((i) => i.id === "snail")?.who).toBe("c");
  });
});

describe("forfeits", () => {
  it("are the same for everyone in a game, and never about money", () => {
    expect(forfeitFor("abc")).toBe(forfeitFor("abc"));
    for (const f of FORFEITS) expect(f).not.toMatch(/₦|naira|money|pay|buy|transfer/i);
  });
});
