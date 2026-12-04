import { describe, expect, it } from "vitest";
import { PUSH_KINDS, PUSH_LABEL, PUSH_LIMITED, pushOn } from "./types";

describe("notification kinds", () => {
  it("most kinds are on unless switched off", () => {
    expect(pushOn({}, "messages")).toBe(true);
    expect(pushOn({ messages: false }, "messages")).toBe(false);
  });

  it("'they just opened Amah' is off until someone turns it on", () => {
    expect(pushOn({}, "presence")).toBe(false);
    expect(pushOn({ presence: true }, "presence")).toBe(true);
  });

  it("only reminders count towards the daily allowance, never what a person just did", () => {
    for (const k of ["messages", "turns", "invites", "nudges", "notes"] as const) expect(PUSH_LIMITED.has(k)).toBe(false);
    expect(PUSH_LIMITED.has("presence")).toBe(true);
  });

  it("every kind has a label for Settings", () => {
    for (const k of PUSH_KINDS) expect(PUSH_LABEL[k].label.length).toBeGreaterThan(0);
  });
});
