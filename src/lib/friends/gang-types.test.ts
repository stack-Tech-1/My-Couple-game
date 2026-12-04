import { describe, expect, it } from "vitest";
import { gangNeed, groupPrompt, rankWord } from "./gang-types";

describe("friend groups", () => {
  it("a gang day needs half of you, and at least two", () => {
    expect(gangNeed(2)).toBe(2);
    expect(gangNeed(3)).toBe(2);
    expect(gangNeed(5)).toBe(3);
    expect(gangNeed(8)).toBe(4);
  });

  it("the group question is the same all day for a room", () => {
    expect(groupPrompt("room-a", "2026-12-04")).toBe(groupPrompt("room-a", "2026-12-04"));
    expect(groupPrompt("room-a", "2026-12-04")).toMatch(/^Who in this group is most likely to .+\?$/);
  });

  it("today's word: solved first, then fewest guesses, then soonest", () => {
    const rows = [
      { id: "a", guesses: 4, solved: true, finishedAt: "2026-12-04T09:00:00Z" },
      { id: "b", guesses: 6, solved: false, finishedAt: "2026-12-04T08:00:00Z" },
      { id: "c", guesses: 3, solved: true, finishedAt: "2026-12-04T10:00:00Z" },
      { id: "d", guesses: 3, solved: true, finishedAt: "2026-12-04T07:00:00Z" },
    ];
    expect(rankWord(rows).map((r) => r.id)).toEqual(["d", "c", "a", "b"]);
  });
});
