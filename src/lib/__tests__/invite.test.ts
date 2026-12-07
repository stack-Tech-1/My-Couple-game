import { describe, expect, it } from "vitest";
import { INVITE_TONES, inviteMessage, inviteUrl, whatsappLink } from "@/lib/invite/messages";
import { day1Push, inReminderHours, reminderEmail, stepFor } from "@/lib/invite/reminder-copy";

const H = 3600e3;
const D = 24 * H;

describe("invite reminders", () => {
  it("is quiet on the first day and after ten days", () => {
    expect(stepFor(23 * H, "couple")).toBeNull();
    expect(stepFor(10 * D, "couple")).toBeNull();
    expect(stepFor(40 * D, "friends")).toBeNull();
  });
  it("sends day 1, 3 and 7 at the right ages", () => {
    expect(stepFor(D, "couple")).toBe("day1");
    expect(stepFor(2.9 * D, "couple")).toBe("day1");
    expect(stepFor(3 * D, "couple")).toBe("day3");
    expect(stepFor(6.9 * D, "friends")).toBe("day3");
    expect(stepFor(7 * D, "couple")).toBe("day7");
    expect(stepFor(9.9 * D, "couple")).toBe("day7");
  });
  it("never tells a friend room to start a friend room", () => {
    expect(stepFor(8 * D, "friends")).toBeNull();
  });
  it("only goes out in the afternoon and evening", () => {
    expect(inReminderHours(11)).toBe(false);
    expect(inReminderHours(12)).toBe(true);
    expect(inReminderHours(20)).toBe(true);
    expect(inReminderHours(21)).toBe(false);
  });
  it("says so when the link was opened", () => {
    expect(day1Push("couple", true).title).toMatch(/opened/);
    expect(day1Push("couple", false).title).not.toMatch(/opened/);
  });
});

describe("invite copy", () => {
  const all = [
    ...INVITE_TONES.flatMap((t) => [inviteMessage(t.id, "couple", "U"), inviteMessage(t.id, "friends", "U")]),
    ...(["day3", "day7", "catchup"] as const).flatMap((s) => [reminderEmail(s, "couple"), reminderEmail(s, "friends")].flatMap((e) => [e.title, e.body, e.label])),
    ...[true, false].flatMap((o) => [day1Push("couple", o), day1Push("friends", o)].flatMap((p) => [p.title, p.body])),
  ];
  it("uses no em or en dashes and no emojis", () => {
    for (const s of all) {
      expect(s).not.toMatch(/[–—]/);
      expect(s).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
  it("ends every message with the link", () => {
    for (const t of INVITE_TONES) expect(inviteMessage(t.id, "couple", "https://x/join/ABC234").endsWith("https://x/join/ABC234")).toBe(true);
  });
  it("builds links", () => {
    expect(inviteUrl("https://playamah.app", "ABC234")).toBe("https://playamah.app/join/ABC234");
    expect(inviteUrl("https://playamah.app", "ABC234", "tok_1")).toBe("https://playamah.app/join/ABC234?dare=tok_1");
    expect(whatsappLink("a b")).toBe("https://wa.me/?text=a%20b");
  });
});
