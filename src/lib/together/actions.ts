"use server";

import { after } from "next/server";
import { z } from "zod";
import { challengeById } from "@/content/challenges";
import { friendlyError } from "@/lib/errors";
import { notifyPartner } from "@/lib/push/server";
import { getMyRoom } from "@/lib/room/server";
import type { ActionResult } from "@/lib/room/types";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { createSession } from "@/lib/games/server";
import { gameMeta } from "@/games/catalog";
import { MOODS } from "./types";
import { FREE_FOR, QUICK_GAMES, freeLabel } from "./now-types";

const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: friendlyError(e) });
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(s)), "That date doesn't exist.");

async function room() {
  const bundle = await getMyRoom();
  if (!bundle) throw new Error("not signed in");
  return { bundle, roomId: bundle.room.id, me: bundle.me.profile.id, supabase: await supabaseServer() };
}
/**
 * No revalidatePath here on purpose: that makes the reply carry a re-render of the whole room,
 * which on a slow connection can be cut off, and then the save never returns and the card
 * freezes. The card refreshes the page itself once the (now tiny) reply is back.
 */
const done = (_roomId: string): ActionResult => ({ ok: true, data: null });

export async function setTogetherSince(date: unknown): Promise<ActionResult> {
  try {
    const { roomId, supabase } = await room();
    const value = date === null || date === "" ? null : isoDate.parse(date);
    if (value && Date.parse(value) > Date.now()) return { ok: false, error: "That's in the future. When did it start?" };
    const { error } = await supabase.from("rooms").update({ together_since: value }).eq("id", roomId);
    return error ? fail(error) : done(roomId);
  } catch (e) {
    return fail(e);
  }
}

export async function addCountdown(title: unknown, date: unknown, meet?: unknown): Promise<ActionResult> {
  try {
    const t = z.string().trim().min(1, "Give it a name.").max(60, "Keep it under 60 characters.").safeParse(title);
    if (!t.success) return { ok: false, error: t.error.issues[0]!.message };
    const d = isoDate.safeParse(date);
    if (!d.success) return { ok: false, error: "Pick a date." };
    if (Date.parse(d.data) < Date.now() - 86_400_000) return { ok: false, error: "Pick a date that hasn't passed yet." };
    const { roomId, me, supabase } = await room();
    // Only one "next time we meet" at a time: a new one replaces the old.
    if (meet === true) await supabase.from("countdowns").update({ meet: false }).eq("room_id", roomId).eq("meet", true);
    const { error } = await supabase.from("countdowns").insert({ room_id: roomId, title: t.data, on_date: d.data, created_by: me, meet: meet === true });
    return error ? fail(error) : done(roomId);
  } catch (e) {
    return fail(e);
  }
}

export async function removeCountdown(id: unknown): Promise<ActionResult> {
  try {
    const { roomId, supabase } = await room();
    const { error } = await supabase.from("countdowns").delete().eq("id", z.uuid().parse(id)).eq("room_id", roomId);
    return error ? fail(error) : done(roomId);
  } catch (e) {
    return fail(e);
  }
}

export async function setMood(mood: unknown, note: unknown): Promise<ActionResult> {
  try {
    const m = z.enum(MOODS.map((x) => x.key) as [string, ...string[]]).safeParse(mood);
    if (!m.success) return { ok: false, error: "Pick a mood." };
    const n = z.string().trim().max(140, "Keep it under 140 characters.").safeParse(note ?? "");
    if (!n.success) return { ok: false, error: n.error.issues[0]!.message };
    const { bundle, roomId, me, supabase } = await room();
    const { error } = await supabase
      .from("moods")
      .upsert({ room_id: roomId, user_id: me, day: new Date().toISOString().slice(0, 10), mood: m.data, note: n.data || null, updated_at: new Date().toISOString() });
    if (error) return fail(error);
    if (m.data === "missing_you" || m.data === "sad") {
      const name = bundle.me.profile.display_name || "Your partner";
      after(() =>
        notifyPartner(roomId, me, "nudges", {
          title: m.data === "missing_you" ? `${name} is missing you` : `${name} is feeling low today`,
          body: m.data === "missing_you" ? "Maybe send a voice note?" : "A kind word might help.",
          url: `/room/${roomId}`,
          tag: `mood-${roomId}`,
        }),
      );
    }
    return done(roomId);
  } catch (e) {
    return fail(e);
  }
}

export async function startChallenge(challengeId: unknown): Promise<ActionResult> {
  try {
    if (typeof challengeId !== "string" || !challengeById(challengeId)) return { ok: false, error: "Pick a challenge." };
    const { roomId, me, supabase } = await room();
    const { error } = await supabase.from("room_challenges").insert({ room_id: roomId, challenge_id: challengeId, started_by: me });
    if (error) return error.code === "23505" ? { ok: false, error: "You already have a challenge running." } : fail(error);
    return done(roomId);
  } catch (e) {
    return fail(e);
  }
}

export async function endChallenge(id: unknown): Promise<ActionResult> {
  try {
    const { roomId, supabase } = await room();
    const { error } = await supabase.from("room_challenges").update({ ended_at: new Date().toISOString() }).eq("id", z.uuid().parse(id)).eq("room_id", roomId);
    return error ? fail(error) : done(roomId);
  } catch (e) {
    return fail(e);
  }
}

export async function tickChallenge(id: unknown, day: unknown, on: unknown): Promise<ActionResult> {
  try {
    const cid = z.uuid().parse(id);
    const d = z.number().int().min(1).max(30).parse(day);
    const { roomId, me, supabase } = await room();
    const { error } = on === true
      ? await supabase.from("challenge_checks").insert({ room_challenge_id: cid, day: d, user_id: me })
      : await supabase.from("challenge_checks").delete().eq("room_challenge_id", cid).eq("day", d).eq("user_id", me);
    if (error && error.code !== "23505") return error.code === "42501" ? { ok: false, error: "That day hasn't unlocked yet." } : fail(error);
    return done(roomId);
  } catch (e) {
    return fail(e);
  }
}

// ---- Right now: free now, heartbeats, good morning and good night, a quick game, date nights ----

/** How long each status lasts unless changed: "Free now" for what you picked, the others for the day. */
const STATUS_HOURS = { work: 10, done: 14 } as const;
/** Your partner hears "free now" at most this often. */
const FREE_TELL_MS = 60 * 60_000;

/** "At work", "Free now" (for 10, 30 or 60 minutes) or "Done for the day", or clear it. */
export async function setFreeStatus(status: unknown, minutes?: unknown): Promise<ActionResult> {
  try {
    const s = z.enum(["work", "free", "done"]).nullable().safeParse(status);
    if (!s.success) return { ok: false, error: "Pick one." };
    const mins = FREE_FOR.find((m) => m === minutes) ?? 30;
    const { bundle, roomId, me } = await room();
    const now = Date.now();
    const until = s.data === null ? null : new Date(now + (s.data === "free" ? mins * 60_000 : STATUS_HOURS[s.data] * 3600_000)).toISOString();
    const admin = supabaseAdmin();
    const { data: prev } = await admin.from("profiles").select("free_told_at").eq("id", me).maybeSingle();
    const tell = s.data === "free" && !!bundle.partner && (!prev?.free_told_at || now - Date.parse(prev.free_told_at as string) > FREE_TELL_MS);
    const { error } = await admin.from("profiles").update({ free_status: s.data, free_until: until, ...(tell ? { free_told_at: new Date(now).toISOString() } : {}) }).eq("id", me);
    if (error) return fail(error);
    if (tell) {
      const name = bundle.me.profile.display_name || "Your partner";
      after(() =>
        notifyPartner(roomId, me, "together", {
          title: `${name} is free now`,
          body: `${freeLabel("free", until, now)}. Quick game?`,
          url: `/room/${roomId}`,
          tag: `free-${me}`,
          room: roomId,
          actions: [{ id: "open", title: "Play now" }, { id: "heart", title: "Send a heart" }],
        }),
      );
    }
    return done(roomId);
  } catch (e) {
    return fail(e);
  }
}

/** A held heart: their phone buzzes in the same rhythm. A notification if they're away. */
export async function sendHeartbeat(): Promise<ActionResult> {
  try {
    const { bundle, roomId, me, supabase } = await room();
    if (!bundle.partner) return { ok: false, error: "Heartbeats need two." };
    const { error } = await supabase.from("nudges").insert({ room_id: roomId, from_user: me, kind: "heartbeat" });
    if (error) return error.message.includes("rate limited") ? { ok: false, error: "That's a lot of love for one hour. Save some for later." } : fail(error);
    const name = bundle.me.profile.display_name || "Your partner";
    after(() =>
      notifyPartner(roomId, me, "together", {
        title: `${name} sent you a heartbeat`,
        body: "Hold the heart in Amah to send yours back.",
        url: `/room/${roomId}`,
        tag: `heartbeat-${roomId}`,
        room: roomId,
        actions: [{ id: "heart", title: "Send one back" }],
      }),
    );
    return done(roomId);
  } catch (e) {
    return fail(e);
  }
}

/** You both held the heart at the same moment: kept as a moment in the room. */
export async function saveTouch(): Promise<ActionResult> {
  try {
    const { bundle, roomId, me, supabase } = await room();
    if (!bundle.partner) return { ok: true, data: null };
    const admin = supabaseAdmin();
    // Both phones may report it: keep one.
    const { count } = await admin.from("moments").select("id", { count: "exact", head: true }).eq("room_id", roomId).eq("kind", "touch").gte("created_at", new Date(Date.now() - 60_000).toISOString());
    if (count) return done(roomId);
    await supabase.from("nudges").insert({ room_id: roomId, from_user: me, kind: "touch" });
    await admin.from("moments").insert({ room_id: roomId, kind: "touch", actor_id: me, payload: { with: bundle.partner.profile.id } });
    return done(roomId);
  } catch (e) {
    return fail(e);
  }
}

/** Good morning or good night, once a day each, with a line if you like. */
export async function sendRitual(kind: unknown, note: unknown): Promise<ActionResult> {
  try {
    const k = z.enum(["morning", "night"]).safeParse(kind);
    if (!k.success) return { ok: false, error: "Morning or night?" };
    const n = z.string().trim().max(140, "Keep it under 140 characters.").safeParse(note ?? "");
    if (!n.success) return { ok: false, error: n.error.issues[0]!.message };
    const { bundle, roomId, me, supabase } = await room();
    if (!bundle.partner) return { ok: false, error: "This one needs two." };
    const since = new Date(Date.now() - 16 * 3600_000).toISOString();
    const { count } = await supabase.from("nudges").select("id", { count: "exact", head: true }).eq("room_id", roomId).eq("from_user", me).eq("kind", k.data).gte("created_at", since);
    if (count) return { ok: false, error: k.data === "morning" ? "You've already said good morning." : "You've already said good night." };
    const { error } = await supabase.from("nudges").insert({ room_id: roomId, from_user: me, kind: k.data, note: n.data || null });
    if (error) return fail(error);
    const name = bundle.me.profile.display_name || "Your partner";
    after(() =>
      notifyPartner(roomId, me, "together", {
        title: k.data === "morning" ? `Good morning from ${name}` : `Good night from ${name}`,
        body: n.data || (k.data === "morning" ? "Have a lovely day." : "Sleep well."),
        url: `/room/${roomId}`,
        tag: `${k.data}-${roomId}`,
        room: roomId,
        actions: [{ id: "open", title: "Say it back" }, { id: "heart", title: "Send a heart" }],
      }),
    );
    return done(roomId);
  } catch (e) {
    return fail(e);
  }
}

/** A short game for a break: picked for you, closed if nobody moves within ten minutes. */
export async function quickGame(): Promise<ActionResult<{ url: string; name: string }>> {
  try {
    const { bundle, roomId } = await room();
    if (!bundle.partner) return { ok: false, error: "A quick game needs two." };
    const gameId = QUICK_GAMES[Math.floor(Math.random() * QUICK_GAMES.length)]!;
    const session = await createSession(gameId, {}, undefined, roomId);
    await supabaseAdmin().from("game_sessions").update({ quick: true }).eq("id", session.id);
    return { ok: true, data: { url: `/room/${roomId}/play/${session.id}`, name: gameMeta(gameId)?.name ?? "a game" } };
  } catch (e) {
    return fail(e);
  }
}

/** Plan a date night: both of you get a reminder an hour before. */
export async function addDateNight(at: unknown, note: unknown): Promise<ActionResult> {
  try {
    const when = z.iso.datetime({ offset: true }).safeParse(at);
    if (!when.success) return { ok: false, error: "Pick a day and a time." };
    const t = Date.parse(when.data);
    if (t < Date.now() + 5 * 60_000) return { ok: false, error: "Pick a time that hasn't passed yet." };
    if (t > Date.now() + 90 * 864e5) return { ok: false, error: "Plan it within the next three months." };
    const n = z.string().trim().max(80, "Keep it under 80 characters.").safeParse(note ?? "");
    if (!n.success) return { ok: false, error: n.error.issues[0]!.message };
    const { bundle, roomId, me, supabase } = await room();
    const { error } = await supabase.from("date_nights").insert({ room_id: roomId, at: new Date(t).toISOString(), note: n.data || null, created_by: me });
    if (error) return fail(error);
    const name = bundle.me.profile.display_name || "Your partner";
    after(() => notifyPartner(roomId, me, "together", { title: `${name} planned a date night`, body: n.data || "Open Amah to see when.", url: `/room/${roomId}`, tag: `date-${roomId}` }));
    return done(roomId);
  } catch (e) {
    return fail(e);
  }
}

export async function removeDateNight(id: unknown): Promise<ActionResult> {
  try {
    const { roomId, supabase } = await room();
    const { error } = await supabase.from("date_nights").delete().eq("id", z.uuid().parse(id)).eq("room_id", roomId);
    return error ? fail(error) : done(roomId);
  } catch (e) {
    return fail(e);
  }
}
