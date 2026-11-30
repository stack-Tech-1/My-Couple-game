import { describe, expect, it } from "vitest";
import { ageFrom, isAdult } from "./age";

const now = Date.parse("2026-11-30T12:00:00Z");

describe("age check", () => {
  it("counts whole years, on the birthday itself", () => {
    expect(ageFrom({ day: 30, month: 11, year: 2008 }, now)).toBe(18);
    expect(ageFrom({ day: 1, month: 12, year: 2008 }, now)).toBe(17);
    expect(isAdult(18)).toBe(true);
    expect(isAdult(17)).toBe(false);
  });

  it("uses the Lagos day", () => {
    expect(ageFrom({ day: 1, month: 12, year: 2008 }, Date.parse("2026-11-30T23:30:00Z"))).toBe(18);
  });

  it("refuses dates that aren't real", () => {
    expect(ageFrom({ day: 31, month: 2, year: 2000 }, now)).toBeNull();
    expect(ageFrom({ day: 1, month: 1, year: 1850 }, now)).toBeNull();
    expect(ageFrom({ day: 1, month: 1, year: 2030 }, now)).toBeNull();
    expect(ageFrom(undefined, now)).toBeNull();
  });
});
