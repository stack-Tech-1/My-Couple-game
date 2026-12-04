import { describe, expect, it } from "vitest";
import { QUICK_GAMES, freeLabel, ritualNow } from "./now-types";
import { FREE_GAMES } from "@/lib/plus/plans";
import { gameMeta } from "@/games/catalog";

describe("right now", () => {
  it("says how long someone is free for", () => {
    const now = Date.parse("2026-12-04T12:00:00Z");
    expect(freeLabel("free", "2026-12-04T12:10:00Z", now)).toBe("Free for 10 more minutes");
    expect(freeLabel("free", "2026-12-04T12:01:00Z", now)).toBe("Free for 1 more minute");
    expect(freeLabel("free", "2026-12-04T13:00:00Z", now)).toBe("Free for the next hour");
    expect(freeLabel("work", null, now)).toBe("At work");
    expect(freeLabel("done", null, now)).toBe("Done for the day");
  });

  it("offers good morning before noon and good night from 8pm", () => {
    expect(ritualNow(7)).toBe("morning");
    expect(ritualNow(15)).toBeNull();
    expect(ritualNow(22)).toBe("night");
    expect(ritualNow(1)).toBe("night");
  });

  it("quick games are short, for two, and free for everyone", () => {
    for (const id of QUICK_GAMES) {
      expect(FREE_GAMES.has(id)).toBe(true);
      const g = gameMeta(id)!;
      expect(g.minPlayers ?? 2).toBeLessThanOrEqual(2);
      expect(g.friendsOnly ?? false).toBe(false);
    }
  });
});
