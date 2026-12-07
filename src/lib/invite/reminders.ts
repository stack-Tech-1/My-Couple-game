import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import { notify } from "@/lib/push/server";
import { sendReminderEmail, EMAIL_BATCH } from "@/lib/email/send";
import { siteUrl } from "@/lib/config";
import { inviteMessage, inviteUrl, whatsappLink } from "./messages";
import { membersOf } from "./server";
import { REMINDER_WINDOW_DAYS, day1Push, inReminderHours, reminderEmail, stepFor, type ReminderStep } from "./reminder-copy";

type WaitingRoom = { id: string; kind: "couple" | "friends"; code: string; createdAt: number; opened: boolean; owner: string };

const lagosHour = (t: number) => Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Africa/Lagos" }).format(t));

/** Rooms made in [from, to) that still have only the person who made them. */
async function waitingRooms(from: string | null, to: string): Promise<WaitingRoom[]> {
  const admin = supabaseAdmin();
  let q = admin.from("rooms").select("id, kind, invite_code, created_at, invite_opened_at, owner_id, created_by").not("invite_code", "is", null).lt("created_at", to).limit(1000);
  if (from) q = q.gte("created_at", from);
  const { data: rooms } = await q;
  if (!rooms?.length) return [];
  const members = await membersOf(rooms.map((r) => r.id as string));
  const byRoom = new Map<string, string[]>();
  for (const m of members) byRoom.set(m.room_id as string, [...(byRoom.get(m.room_id as string) ?? []), m.user_id as string]);
  return rooms.flatMap((r) => {
    const people = byRoom.get(r.id as string) ?? [];
    const owner = (r.owner_id ?? r.created_by) as string | null;
    if (people.length !== 1 || !owner || people[0] !== owner) return [];
    return [{ id: r.id as string, kind: r.kind as "couple" | "friends", code: r.invite_code as string, createdAt: Date.parse(r.created_at as string), opened: !!r.invite_opened_at, owner }];
  });
}

/** Each step once per room, ever: true the first time only. */
async function claim(roomId: string, step: ReminderStep): Promise<boolean> {
  const { error } = await supabaseAdmin().from("invite_reminders").insert({ room_id: roomId, step });
  return !error;
}

/** Someone who still wants emails from Amah, with a confirmed address. */
async function emailable(userId: string): Promise<{ id: string; email: string; display_name: string } | null> {
  const admin = supabaseAdmin();
  const [{ data: p }, { data: u }] = await Promise.all([admin.from("profiles").select("display_name, announcement_emails").eq("id", userId).maybeSingle(), admin.auth.admin.getUserById(userId)]);
  const user = u?.user;
  if (!p?.announcement_emails || !user?.email || !user.email_confirmed_at) return null;
  if (user.banned_until && Date.parse(user.banned_until) > Date.now()) return null;
  return { id: userId, email: user.email, display_name: (p.display_name as string) || "there" };
}

async function sendEmail(room: WaitingRoom, step: Exclude<ReminderStep, "day1">): Promise<boolean> {
  const to = await emailable(room.owner);
  if (!to) return false;
  const copy = reminderEmail(step, room.kind);
  const site = siteUrl();
  const link =
    copy.to === "whatsapp"
      ? { url: whatsappLink(inviteMessage("sweet", room.kind, inviteUrl(site, room.code))), label: copy.label }
      : { url: `${site}/room/new`, label: copy.label };
  return sendReminderEmail(to, { title: copy.title, body: copy.body, link }).catch(() => false);
}

/**
 * The hourly part: rooms made in the last ten days, still waiting, get the reminder their age
 * is due (day 1 as a notification, days 3 and 7 by email). Afternoons and evenings only.
 */
export async function inviteReminders(now = Date.now()): Promise<number> {
  if (!inReminderHours(lagosHour(now))) return 0;
  const rooms = await waitingRooms(new Date(now - REMINDER_WINDOW_DAYS * 864e5).toISOString(), new Date(now - 864e5).toISOString());
  let sent = 0;
  for (const room of rooms) {
    const step = stepFor(now - room.createdAt, room.kind);
    if (!step || !(await claim(room.id, step))) continue;
    if (step === "day1") {
      const p = day1Push(room.kind, room.opened);
      if ((await notify(room.owner, "reminders", { ...p, url: `/room/${room.id}`, tag: `invite-${room.id}` })) > 0) sent++;
    } else if (await sendEmail(room, step)) sent++;
  }
  return sent;
}

/** Older rooms (past the ten days) still waiting that haven't had the catch-up email. */
async function catchupRooms(now: number): Promise<WaitingRoom[]> {
  const rooms = await waitingRooms(null, new Date(now - REMINDER_WINDOW_DAYS * 864e5).toISOString());
  if (!rooms.length) return [];
  const { data: done } = await supabaseAdmin().from("invite_reminders").select("room_id").eq("step", "catchup").in("room_id", rooms.map((r) => r.id));
  const had = new Set((done ?? []).map((d) => d.room_id as string));
  return rooms.filter((r) => !had.has(r.id));
}

export async function catchupCount(now = Date.now()): Promise<number> {
  return (await catchupRooms(now)).length;
}

/** The admin's one-off: the catch-up email to older waiting rooms, a batch at a time. */
export async function sendCatchup(now = Date.now()): Promise<{ sent: number; skipped: number; left: number }> {
  const rooms = await catchupRooms(now);
  const batch = rooms.slice(0, EMAIL_BATCH);
  let sent = 0;
  let skipped = 0;
  for (const room of batch) {
    if (!(await claim(room.id, "catchup"))) continue;
    if (await sendEmail(room, "catchup")) sent++;
    else skipped++;
  }
  return { sent, skipped, left: rooms.length - batch.length };
}
