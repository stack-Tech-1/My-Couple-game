import { describe, expect, it } from "vitest";
import { readDeleteReason, tallyDeletions } from "./deletions";

const now = Date.parse("2026-11-30T12:00:00Z");
const row = (deleted_at: string, reason: string | null = null, by_team = false) => ({ deleted_at, reason, by_team });

describe("account deletions", () => {
  it("counts people's own deletions by day and reason, apart from the team's", () => {
    const t = tallyDeletions([row("2026-11-30T01:00:00+00:00", "cost"), row("2026-11-29T23:00:00+00:00"), row("2026-11-30T02:00:00+00:00", null, true), row("2026-11-01T00:00:00+00:00", "cost")], 7, now);
    expect(t.total).toBe(2);
    expect(t.byTeam).toBe(1);
    expect(t.skipped).toBe(1);
    expect(t.daily).toHaveLength(7);
    expect(t.daily.at(-1)).toEqual({ d: "2026-11-30", v: 1 });
    expect(t.reasons.find((r) => r.reason === "cost")!.n).toBe(1);
  });

  it("only accepts known reasons", () => {
    expect(readDeleteReason("limits")).toBe("limits");
    expect(readDeleteReason("toString")).toBeNull();
    expect(readDeleteReason(undefined)).toBeNull();
  });
});
