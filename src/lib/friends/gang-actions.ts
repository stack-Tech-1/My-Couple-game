"use server";

import { after } from "next/server";
import { z } from "zod";
import { friendlyError } from "@/lib/errors";
import { notify } from "@/lib/push/server";
import { getRoom } from "@/lib/room/server";
import type { ActionResult } from "@/lib/room/types";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { lagosDate } from "@/lib/engage/rotation";
import { gameMeta } from "@/games/catalog";
import { FREE_FOR } from "@/lib/together/now-types";

const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: friendlyError(e) });
const ok: ActionResult = { ok: true, data: null };

/** This friend room, if I'm in it. */
async function friendRoom(roomId: unknown) {
  const id = z.uuid().parse(roomId);
  const bundle = await getRoom(id);
  if (!bundle || bundle.room.kind !== "friends") throw new Error("not a member");
  return { bundle, roomId: id, me: bundle.me.profile.id };
}

/** Everyone else in the room who hasn't blocked me. */
function others(bundle: Awaited<ReturnType<typeof friendRoom>>["bundle"], me: string): string[] {
  return bundle.members.map((m) => m.profile.id).filter((id) => id !== me && !bundle.blocked.includes(id));
}

/** Claims a "sent" key once (see together_sent). */
async function claim(key: string): Promise<boolean> {
  const { error } = await supabaseAdmin().from("together_sent").insert({ key });
  return !error;
}

const listNames = (names: string[]) => (names.length <= 2 ? names.join(" and ") : `${names.slice(0, 2).join(", ")} and ${names.length - 2} other${names.length - 2 === 1 ? "" : "s"}`);

/**
 * "Who's free": your status in a friend room (it's the same status everywhere). When two or more of
 * you are free, the rest hear "Tolu, Bisi and 2 others are free. Start a game?" (at most every two
 * hours a room).
 */
export async function setGangStatus(roomId: unknown, status: unknown, minutes?: unknown): Promise<ActionResult> {
  try {
    const { bundle, roomId: id, me } = await friendRoom(roomId);
    const s = z.enum(["work", "free", "done"]).nullable().parse(status);
    const mins = FREE_FOR.find((m) => m === minutes) ?? 30;
    const now = Date.now();
    const until = s === null ? null : new Date(now + (s === "free" ? mins * 60_000 : (s === "work" ? 10 : 14) * 3600_000)).toISOString();
    const admin = supabaseAdmin();
    const { error } = await admin.from("profiles").update({ free_status: s, free_until: until }).eq("id", me);
    if (error) return fail(error);
    if (s === "free") {
      after(async () => {
        const ids = bundle.members.map((m) => m.profile.id);
        const { data: profs } = await admin.from("profiles").select("id, display_name, free_status, free_until").in("id", ids);
        const free = (profs ?? []).filter((p) => p.free_status === "free" && p.free_until && Date.parse(p.free_until as string) > now);
        if (free.length < 2) return;
        if (!(await claim(`gang-free:${id}:${Math.floor(now / (2 * 3600_000))}`))) return;
        const names = free.map((p) => (p.display_name as string) || "Someone");
        const freeIds = new Set(free.map((p) => p.id as string));
        for (const uid of others(bundle, me).filter((u) => !freeIds.has(u)))
          await notify(uid, "groups", { title: `${listNames(names)} are free`, body: `In ${bundle.room.name}. Start a game?`, url: `/room/${id}`, tag: `gang-free-${id}`, actions: [{ id: "open", title: "Play now" }] });
      });
    }
    return ok;
  } catch (e) {
    return fail(e);
  }
}

/** "Game night, 9pm": everyone hears about it and says whether they're in. You're in already. */
export async function planGameNight(roomId: unknown, at: unknown, gameId: unknown): Promise<ActionResult> {
  try {
    const { bundle, roomId: id, me } = await friendRoom(roomId);
    const when = z.iso.datetime({ offset: true }).parse(at);
    const t = Date.parse(when);
    if (t < Date.now() + 5 * 60_000) return { ok: false, error: "Pick a time that hasn't passed yet." };
    if (t > Date.now() + 30 * 864e5) return { ok: false, error: "Plan it within the next month." };
    const game = gameId ? z.string().max(40).parse(gameId) : null;
    if (game && !gameMeta(game)) return { ok: false, error: "We don't have that game." };
    const supabase = await supabaseServer();
    const { data: night, error } = await supabase.from("game_nights").insert({ room_id: id, at: new Date(t).toISOString(), game_id: game, created_by: me }).select("id").single();
    if (error || !night) return fail(error);
    await supabase.from("game_night_rsvps").insert({ night_id: night.id, user_id: me, answer: "in" });
    const name = bundle.me.profile.display_name || "Someone";
    after(async () => {
      const day = new Intl.DateTimeFormat("en-GB", { weekday: "long", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" }).format(t);
      for (const uid of others(bundle, me))
        await notify(uid, "groups", { title: `Game night: ${day}`, body: `${name} called it in ${bundle.room.name}${game ? `, playing ${gameMeta(game)!.name}` : ""}. Are you in?`, url: `/room/${id}`, tag: `night-${night.id}`, actions: [{ id: "open", title: "Answer" }] }, { evenIfHere: true });
    });
    return ok;
  } catch (e) {
    return fail(e);
  }
}

export async function answerGameNight(nightId: unknown, answer: unknown): Promise<ActionResult> {
  try {
    const id = z.uuid().parse(nightId);
    const a = z.enum(["in", "maybe", "cant"]).parse(answer);
    const supabase = await supabaseServer();
    const { data: me } = await supabase.auth.getUser();
    if (!me.user) return fail("not signed in");
    const { error } = await supabase.from("game_night_rsvps").upsert({ night_id: id, user_id: me.user.id, answer: a, updated_at: new Date().toISOString() });
    return error ? fail(error) : ok;
  } catch (e) {
    return fail(e);
  }
}

export async function cancelGameNight(nightId: unknown): Promise<ActionResult> {
  try {
    const { error } = await (await supabaseServer()).from("game_nights").delete().eq("id", z.uuid().parse(nightId));
    return error ? fail(error) : ok;
  } catch (e) {
    return fail(e);
  }
}

/** Today's group question: one vote each, for anyone in the room (yourself included). */
export async function voteGroupQuestion(roomId: unknown, choice: unknown): Promise<ActionResult> {
  try {
    const { bundle, roomId: id, me } = await friendRoom(roomId);
    const c = z.uuid().parse(choice);
    if (!bundle.members.some((m) => m.profile.id === c)) return { ok: false, error: "They're not in this room." };
    const { error } = await (await supabaseServer()).from("group_votes").insert({ room_id: id, day: lagosDate(), voter: me, choice: c });
    if (error) return error.code === "23505" ? { ok: false, error: "You've already voted today." } : fail(error);
    return ok;
  } catch (e) {
    return fail(e);
  }
}

/** The gang's next link-up: one at a time, shown on the room home. */
export async function setLinkUp(roomId: unknown, title: unknown, date: unknown): Promise<ActionResult> {
  try {
    const { roomId: id, me } = await friendRoom(roomId);
    const t = z.string().trim().min(1, "Give it a name.").max(60, "Keep it under 60 characters.").parse(title);
    const d = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(date);
    if (Date.parse(d) < Date.now() - 864e5) return { ok: false, error: "Pick a date that hasn't passed yet." };
    const supabase = await supabaseServer();
    await supabase.from("countdowns").update({ meet: false }).eq("room_id", id).eq("meet", true);
    const { error } = await supabase.from("countdowns").insert({ room_id: id, title: t, on_date: d, created_by: me, meet: true });
    return error ? fail(error) : ok;
  } catch (e) {
    return fail(e);
  }
}

export async function clearLinkUp(roomId: unknown, countdownId: unknown): Promise<ActionResult> {
  try {
    const { roomId: id } = await friendRoom(roomId);
    const { error } = await (await supabaseServer()).from("countdowns").delete().eq("id", z.uuid().parse(countdownId)).eq("room_id", id);
    return error ? fail(error) : ok;
  } catch (e) {
    return fail(e);
  }
}
