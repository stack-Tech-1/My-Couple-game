import { describe, expect, it } from "vitest";
import { isOnline, lastActiveLabel } from "./when";

// 11 Dec 2026, 15:40 in Lagos (UTC+1).
const now = Date.parse("2026-12-11T14:40:00Z");
const ago = (ms: number) => new Date(now - ms).toISOString();

describe("lastActiveLabel", () => {
  it("covers never, now, minutes, today, yesterday and older", () => {
    expect(lastActiveLabel(null, now)).toBe("–");
    expect(lastActiveLabel(ago(30_000), now)).toBe("On now");
    expect(lastActiveLabel(ago(12 * 60_000), now)).toBe("12 min ago");
    expect(lastActiveLabel("2026-12-11T08:05:00Z", now)).toBe("Today, 9:05 AM");
    expect(lastActiveLabel("2026-12-10T20:12:00Z", now)).toBe("Yesterday, 9:12 PM");
    expect(lastActiveLabel("2026-12-03T20:12:00Z", now)).toBe("3 Dec, 9:12 PM");
    expect(lastActiveLabel("2025-12-03T20:12:00Z", now)).toBe("3 Dec 2025, 9:12 PM");
  });

  it("uses the Lagos day, not the UTC day", () => {
    // 23:30 UTC on the 10th is 00:30 on the 11th in Lagos: today.
    expect(lastActiveLabel("2026-12-10T23:30:00Z", now)).toBe("Today, 12:30 AM");
  });

  it("online means the last 2 minutes", () => {
    expect(isOnline(ago(90_000), now)).toBe(true);
    expect(isOnline(ago(3 * 60_000), now)).toBe(false);
    expect(isOnline(null, now)).toBe(false);
  });
});
