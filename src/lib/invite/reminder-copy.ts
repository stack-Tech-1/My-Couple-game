/**
 * What a person waiting for someone hears, and when. At most three reminders (day 1, 3 and 7),
 * each once, and none after their person joins. Rooms older than ten days get nothing
 * automatically; the admin can send them one "catch up" email.
 */
export type ReminderStep = "day1" | "day3" | "day7" | "catchup";
const DAY = 864e5;
export const REMINDER_WINDOW_DAYS = 10;

/** Which reminder a room of this age is due, if any. Friend rooms skip day 7. */
export function stepFor(ageMs: number, kind: "couple" | "friends"): ReminderStep | null {
  if (ageMs < DAY || ageMs >= REMINDER_WINDOW_DAYS * DAY) return null;
  if (ageMs < 3 * DAY) return "day1";
  if (ageMs < 7 * DAY) return "day3";
  return kind === "couple" ? "day7" : null;
}

/** Reminders go out in the afternoon and evening, Lagos time. */
export const inReminderHours = (lagosHour: number) => lagosHour >= 12 && lagosHour <= 20;

export function day1Push(kind: "couple" | "friends", opened: boolean): { title: string; body: string } {
  if (kind === "friends")
    return opened
      ? { title: "Someone opened your room's link", body: "Nobody's in yet. A quick message to the group might do it." }
      : { title: "Your friend room is waiting", body: "Send the link to your group on WhatsApp in one tap." };
  return opened
    ? { title: "They opened your invite", body: "They haven't joined yet. A quick message might do it." }
    : { title: "Your room is still waiting for them", body: "Send the invite on WhatsApp in one tap." };
}

export type ReminderEmail = { title: string; body: string; label: string; to: "whatsapp" | "new-room" };

export function reminderEmail(step: Exclude<ReminderStep, "day1">, kind: "couple" | "friends"): ReminderEmail {
  if (step === "day7")
    return {
      title: "Want to try it with friends instead?",
      body: "Your couple room is still waiting for your person, and it stays open for them.\n\nIf they're not ready yet, a friend room lets up to eight of you play Whot, Ludo and more together.",
      label: "Start a friend room",
      to: "new-room",
    };
  if (step === "catchup")
    return {
      title: "Your room on Amah is still waiting",
      body: `You made a room on Amah a while ago, and it's still waiting for ${kind === "couple" ? "your person" : "your people"}.\n\nAmah has changed a lot since then: a new look, more games, and new things to do together. Sending your invite takes one tap.`,
      label: "Send it on WhatsApp",
      to: "whatsapp",
    };
  return kind === "couple"
    ? {
        title: "Your seat's still saved",
        body: "Your room on Amah is ready, and it's still waiting for your person. Sending the invite again takes one tap.\n\nPlaying on your own for now? Solo games are waiting in the app, and you can dare them with your score.",
        label: "Send it on WhatsApp",
        to: "whatsapp",
      }
    : {
        title: "Your friend room is waiting",
        body: "Your room on Amah is ready for game nights, and nobody's joined yet. Sending the link to your group takes one tap.",
        label: "Send it on WhatsApp",
        to: "whatsapp",
      };
}
