"use server";

import { after } from "next/server";
import { z } from "zod";
import { friendlyError } from "@/lib/errors";
import { notify, notifyPartner } from "@/lib/push/server";
import { getRoom } from "@/lib/room/server";
import type { ActionResult } from "@/lib/room/types";
import { supabaseAdmin } from "@/lib/supabase/server";
import { createSession } from "@/lib/games/server";
import { gameMeta, isFriendGame } from "@/games/catalog";
import { lagosDate } from "@/lib/engage/rotation";
import { bracket, draw, myMatch } from "./knockout";

const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: friendlyError(e) });
const ok: ActionResult = { ok: true, data: null };
const DAY = 864e5;
const MAX_KNOCKOUT = 8;

async function friendRoom(roomId: unknown) {
  const id = z.uuid().parse(roomId);
  const bundle = await getRoom(id);
  if (!bundle || bundle.room.kind !== "friends") throw new Error("not a member");
  return { bundle, roomId: id, me: bundle.me.profile.id };
}

// ---- The knockout ----

/** Start setting up a knockout of a game for two. Others join until the one who started it begins it. */
export async function newKnockout(roomId: unknown, gameId: unknown): Promise<ActionResult> {
  try {
    const { bundle, roomId: id, me } = await friendRoom(roomId);
    const game = z.string().max(40).parse(gameId);
    const meta = gameMeta(game);
    if (!meta || !isFriendGame(game) || (meta.minPlayers ?? 2) > 2) return { ok: false, error: "Pick a game for two." };
    const admin = supabaseAdmin();
    const { data: open } = await admin.from("knockouts").select("id").eq("room_id", id).is("finished_at", null).gte("created_at", new Date(Date.now() - 2 * DAY).toISOString()).limit(1);
    if (open?.length) return { ok: false, error: "There's already a knockout going." };
    const { error } = await admin.from("knockouts").insert({ room_id: id, game_id: game, players: [me], created_by: me });
    if (error) return fail(error);
    const name = bundle.me.profile.display_name || "Someone";
    after(() => notifyPartner(id, me, "groups", { title: `${name} started a ${meta.name} knockout`, body: "Join before it begins. Winner is champion for the week.", url: `/room/${id}`, tag: `knockout-${id}` }));
    return ok;
  } catch (e) {
    return fail(e);
  }
}

export async function joinKnockout(roomId: unknown, knockoutId: unknown): Promise<ActionResult> {
  try {
    const { roomId: id, me } = await friendRoom(roomId);
    const admin = supabaseAdmin();
    const { data: k } = await admin.from("knockouts").select("players, started_at").eq("id", z.uuid().parse(knockoutId)).eq("room_id", id).maybeSingle();
    if (!k || k.started_at) return { ok: false, error: "That knockout has already begun." };
    const players = (k.players as string[]) ?? [];
    if (players.includes(me)) return ok;
    if (players.length >= MAX_KNOCKOUT) return { ok: false, error: "It's full: eight players." };
    const { error } = await admin.from("knockouts").update({ players: [...players, me] }).eq("id", knockoutId as string).is("started_at", null);
    return error ? fail(error) : ok;
  } catch (e) {
    return fail(e);
  }
}

/** The one who started it begins it: the draw is made and everyone's first match is set. */
export async function beginKnockout(roomId: unknown, knockoutId: unknown): Promise<ActionResult> {
  try {
    const { roomId: id, me } = await friendRoom(roomId);
    const kid = z.uuid().parse(knockoutId);
    const admin = supabaseAdmin();
    const { data: k } = await admin.from("knockouts").select("players, created_by, started_at, game_id").eq("id", kid).eq("room_id", id).maybeSingle();
    if (!k || k.started_at) return { ok: false, error: "That knockout has already begun." };
    if (k.created_by !== me) return { ok: false, error: "Only the one who started it can begin it." };
    const players = (k.players as string[]) ?? [];
    if (players.length < 3) return { ok: false, error: "A knockout needs at least three players." };
    const order = draw(players, kid);
    const { error } = await admin.from("knockouts").update({ players: order, started_at: new Date().toISOString() }).eq("id", kid).is("started_at", null);
    if (error) return fail(error);
    const game = gameMeta(k.game_id as string)?.name ?? "the game";
    after(async () => {
      for (const uid of order.filter((u) => u !== me)) await notify(uid, "groups", { title: `The ${game} knockout has begun`, body: "Your first match is waiting.", url: `/room/${id}`, tag: `knockout-${kid}` }, { evenIfHere: true });
    });
    return ok;
  } catch (e) {
    return fail(e);
  }
}

/** Play your next match: an ordinary game against your opponent in this round. */
export async function playKnockoutMatch(roomId: unknown, knockoutId: unknown): Promise<ActionResult<{ url: string }>> {
  try {
    const { roomId: id, me } = await friendRoom(roomId);
    const kid = z.uuid().parse(knockoutId);
    const admin = supabaseAdmin();
    const { data: k } = await admin.from("knockouts").select("players, started_at, game_id").eq("id", kid).eq("room_id", id).maybeSingle();
    if (!k?.started_at) return { ok: false, error: "It hasn't begun yet." };
    const { data: games } = await admin.from("game_sessions").select("players, winner, outcome").eq("room_id", id).eq("game_id", k.game_id).eq("status", "finished").gte("created_at", k.started_at).limit(200);
    const winnerOf = (a: string, b: string) => ((games ?? []).find((g) => (g.players as string[]).length === 2 && (g.players as string[]).includes(a) && (g.players as string[]).includes(b) && g.outcome === "win")?.winner as string | undefined) ?? null;
    const m = myMatch(bracket(k.players as string[], winnerOf), me);
    if (!m || !m.b) return { ok: false, error: "No match for you right now." };
    const opponent = m.a === me ? m.b : m.a;
    const session = await createSession(k.game_id as string, {}, undefined, id, opponent);
    return { ok: true, data: { url: `/room/${id}/play/${session.id}` } };
  } catch (e) {
    return fail(e);
  }
}

// ---- Gang vs gang ----

const code = () => Array.from({ length: 8 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");

/** Challenge another gang: a code to send them. */
export async function newDuel(roomId: unknown): Promise<ActionResult<{ code: string }>> {
  try {
    const { roomId: id, me } = await friendRoom(roomId);
    const admin = supabaseAdmin();
    const { data: live } = await admin.from("room_duels").select("id").or(`room_a.eq.${id},room_b.eq.${id}`).or(`ends_at.gt.${new Date().toISOString()},room_b.is.null`).gte("created_at", new Date(Date.now() - 10 * DAY).toISOString()).limit(1);
    if (live?.length) return { ok: false, error: "Your gang already has a challenge going." };
    const c = code();
    const { error } = await admin.from("room_duels").insert({ room_a: id, code: c, created_by: me });
    return error ? fail(error) : { ok: true, data: { code: c } };
  } catch (e) {
    return fail(e);
  }
}

/** Accept another gang's challenge with their code: a week of games starts now. */
export async function joinDuel(roomId: unknown, raw: unknown): Promise<ActionResult> {
  try {
    const { bundle, roomId: id } = await friendRoom(roomId);
    const c = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6,12}$/, "That code doesn't look right.").parse(raw);
    const admin = supabaseAdmin();
    const { data: d } = await admin.from("room_duels").select("id, room_a, room_b, created_at").eq("code", c).maybeSingle();
    if (!d || d.room_b || Date.now() - Date.parse(d.created_at as string) > 3 * DAY) return { ok: false, error: "That code isn't open any more." };
    if (d.room_a === id) return { ok: false, error: "That's your own gang's code. Send it to another gang." };
    const start = new Date();
    const { error } = await admin.from("room_duels").update({ room_b: id, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 7 * DAY).toISOString() }).eq("id", d.id).is("room_b", null);
    if (error) return fail(error);
    after(async () => {
      const { data: a } = await admin.from("rooms").select("name").eq("id", d.room_a).maybeSingle();
      const tellRoom = async (rid: string, other: string) => {
        const { data: ms } = await admin.from("room_members").select("user_id").eq("room_id", rid);
        for (const m of ms ?? []) await notify(m.user_id as string, "groups", { title: `Gang vs gang: you're on against ${other}`, body: "A week of games. The gang that finishes the most wins.", url: `/room/${rid}`, tag: `duel-${d.id}` });
      };
      await tellRoom(d.room_a as string, bundle.room.name);
      await tellRoom(id, (a?.name as string) || "another gang");
    });
    return ok;
  } catch (e) {
    return fail(e);
  }
}

export async function cancelDuel(roomId: unknown, duelId: unknown): Promise<ActionResult> {
  try {
    const { roomId: id } = await friendRoom(roomId);
    const { error } = await supabaseAdmin().from("room_duels").delete().eq("id", z.uuid().parse(duelId)).eq("room_a", id).is("room_b", null);
    return error ? fail(error) : ok;
  } catch (e) {
    return fail(e);
  }
}

// ---- The birthday card ----

/** Sign the room's card for someone whose birthday is in the next three days. */
export async function signBirthdayCard(roomId: unknown, forUser: unknown, message: unknown): Promise<ActionResult> {
  try {
    const { bundle, roomId: id, me } = await friendRoom(roomId);
    const who = z.uuid().parse(forUser);
    const text = z.string().trim().min(1, "Write something.").max(280, "Keep it under 280 characters.").parse(message);
    if (who === me || !bundle.members.some((m) => m.profile.id === who)) return { ok: false, error: "You can't sign that one." };
    const admin = supabaseAdmin();
    const { data: p } = await admin.from("profiles").select("birth_month, birth_day").eq("id", who).maybeSingle();
    let year: number | null = null;
    for (let k = 0; k <= 3 && p?.birth_month; k++) {
      const t = lagosDate(Date.now() + k * DAY);
      if (Number(t.slice(5, 7)) === p.birth_month && Number(t.slice(8, 10)) === p.birth_day) year = Number(t.slice(0, 4));
    }
    if (!year) return { ok: false, error: "Their birthday isn't coming up." };
    const { error } = await admin.from("birthday_signatures").upsert({ room_id: id, for_user: who, year, by_user: me, message: text });
    if (error) return fail(error);
    return ok;
  } catch (e) {
    return fail(e);
  }
}
