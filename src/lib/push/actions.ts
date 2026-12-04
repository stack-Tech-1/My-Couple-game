"use server";

import { after } from "next/server";
import { isTimeZone } from "./quiet";
import { z } from "zod";
import { friendlyError } from "@/lib/errors";
import { getMyRoom, getUser } from "@/lib/room/server";
import type { ActionResult } from "@/lib/room/types";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { displayName, notify, notifyPartner } from "./server";
import { PUSH_KINDS } from "./types";
import { nudgeRoom } from "./nudge";

const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: friendlyError(e) });

const subscription = z.object({
  endpoint: z.url().startsWith("https://").max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(4).max(100) }),
});

/** Remember this device for notifications. A device moving to another account moves with it. */
export async function savePushSubscription(sub: unknown, device: unknown): Promise<ActionResult> {
  const parsed = subscription.safeParse(sub);
  if (!parsed.success) return { ok: false, error: "This browser gave us an unusable subscription." };
  const user = await getUser();
  if (!user) return fail("not signed in");
  const admin = supabaseAdmin();
  await admin.from("push_subscriptions").delete().eq("endpoint", parsed.data.endpoint);
  const { error } = await admin.from("push_subscriptions").insert({
    user_id: user.id,
    endpoint: parsed.data.endpoint,
    p256dh: parsed.data.keys.p256dh,
    auth: parsed.data.keys.auth,
    device: typeof device === "string" ? device.slice(0, 120) : null,
  });
  return error ? fail(error) : { ok: true, data: null };
}

export async function removePushSubscription(endpoint: unknown): Promise<ActionResult> {
  const user = await getUser();
  if (!user || typeof endpoint !== "string") return { ok: true, data: null };
  await (await supabaseServer()).from("push_subscriptions").delete().eq("endpoint", endpoint).eq("user_id", user.id);
  return { ok: true, data: null };
}

export async function setPushPrefs(prefs: unknown): Promise<ActionResult> {
  // Partial: an older app version doesn't know the newer kinds, and a missing kind counts as on.
  const parsed = z.object(Object.fromEntries(PUSH_KINDS.map((k) => [k, z.boolean().optional()]))).safeParse(prefs);
  if (!parsed.success) return { ok: false, error: "Those settings didn't add up." };
  const user = await getUser();
  if (!user) return fail("not signed in");
  const { error } = await (await supabaseServer()).from("profiles").update({ push_prefs: parsed.data }).eq("id", user.id);
  return error ? fail(error) : { ok: true, data: null };
}

/** Quiet hours (whole hours, in the phone's time zone), or null to turn them off. */
export async function setQuietHours(input: unknown): Promise<ActionResult> {
  const hour = z.number().int().min(0).max(23);
  const parsed = z.union([z.null(), z.object({ start: hour, end: hour, timeZone: z.string().max(64).refine(isTimeZone, "Unknown time zone.") })]).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Those hours didn't add up." };
  const user = await getUser();
  if (!user) return fail("not signed in");
  const q = parsed.data;
  const { error } = await (await supabaseServer())
    .from("profiles")
    .update(q ? { quiet_start: q.start, quiet_end: q.end, time_zone: q.timeZone } : { quiet_start: null, quiet_end: null })
    .eq("id", user.id);
  return error ? fail(error) : { ok: true, data: null };
}

/** A test notification to all of the caller's own devices, to check it works. */
export async function sendTestPush(): Promise<ActionResult<{ sent: number }>> {
  const user = await getUser();
  if (!user) return fail("not signed in");
  const sent = await notify(user.id, "nudges", { title: "Notifications are on", body: "This is how Amah will let you know it's your turn.", url: "/room", tag: "test" }, { evenIfHere: true, evenIfQuiet: true });
  return { ok: true, data: { sent } };
}

/** "Thinking of you": a heart to your partner. Instant if they're in the app, a notification if not. */
export async function sendNudge(): Promise<ActionResult> {
  const bundle = await getMyRoom();
  if (!bundle?.partner) return { ok: false, error: "Nudges need two." };
  return nudgeRoom(bundle.room.id, bundle.me.profile.id);
}

/** Called by the sender's app after a chat message is saved. */
export async function notifyChatMessage(messageId: unknown): Promise<ActionResult> {
  const id = z.uuid().safeParse(messageId);
  const user = await getUser();
  if (!id.success || !user) return { ok: true, data: null };
  const { data: m } = await (await supabaseServer()).from("chat_messages").select("room_id, sender_id, kind, body, mentions").eq("id", id.data).maybeSingle();
  if (!m || m.sender_id !== user.id) return { ok: true, data: null };
  after(async () => {
    const [name, { data: room }] = await Promise.all([displayName(user.id), supabaseAdmin().from("rooms").select("kind, name").eq("id", m.room_id).maybeSingle()]);
    const title = room?.kind === "friends" ? `${name} in ${room.name}` : name;
    const body = m.kind === "voice" ? "🎤 Voice message" : m.kind === "sticker" ? "Sent a sticker" : m.kind === "poll" ? `Poll: ${String(m.body ?? "")}`.slice(0, 120) : String(m.body ?? "").slice(0, 120);
    // Buttons: reply (opens the chat), and in a couple room a heart back without opening Amah.
    const actions = [{ id: "open" as const, title: "Reply" }, ...(room?.kind === "couple" ? [{ id: "heart" as const, title: "Send a heart" }] : [])];
    await notifyPartner(m.room_id as string, user.id, "messages", { title, body, url: `/room/${m.room_id}?chat=1`, tag: `chat-${m.room_id}`, room: m.room_id as string, actions });
    // People tagged with @ get "mentioned you" instead: same tag, so it replaces the general one.
    const tagged = ((m.mentions as string[] | null) ?? []).filter((u) => u !== user.id);
    if (tagged.length)
      await notifyPartner(m.room_id as string, user.id, "messages", { title: `${name} mentioned you${room?.kind === "friends" ? ` in ${room.name}` : ""}`, body, url: `/room/${m.room_id}?chat=1`, tag: `chat-${m.room_id}`, room: m.room_id as string, actions }, tagged);
  });
  return { ok: true, data: null };
}

/** Partners hear "just opened Amah" at most this often. */
const TELL_EVERY_MS = 4 * 3600_000;

/**
 * Called by the app when it opens after a few hours away (the app keeps track of that). Their
 * partner, if they turned it on, hears "Ada just opened Amah". Couple rooms only: in a friend room
 * it would be noise.
 */
export async function sayArrived(): Promise<ActionResult> {
  const user = await getUser();
  if (!user) return { ok: true, data: null };
  const admin = supabaseAdmin();
  const { data: p } = await admin.from("user_presence").select("seen_at, arrived_told_at").eq("user_id", user.id).maybeSingle();
  const now = Date.now();
  const told = p?.arrived_told_at ? Date.parse(p.arrived_told_at as string) : 0;
  if (now - told < TELL_EVERY_MS) return { ok: true, data: null };
  const bundle = await getMyRoom();
  if (!bundle?.partner) return { ok: true, data: null };
  const { error } = await admin.from("user_presence").upsert({ user_id: user.id, seen_at: p?.seen_at ?? new Date(0).toISOString(), arrived_told_at: new Date(now).toISOString() });
  if (error) return { ok: true, data: null };
  const name = bundle.me.profile.display_name || "Your partner";
  after(() =>
    notifyPartner(bundle.room.id, user.id, "presence", {
      title: `${name} just opened Amah`,
      body: "Say hi, or start a quick game.",
      url: `/room/${bundle.room.id}`,
      tag: `presence-${user.id}`,
      room: bundle.room.id,
      actions: [{ id: "open", title: "Say hi" }, { id: "heart", title: "Send a heart" }],
    }),
  );
  return { ok: true, data: null };
}
