import "server-only";
import { after } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { RoomBundle } from "@/lib/room/types";
import { lagosDate } from "@/lib/engage/rotation";
import { notifyPartner } from "@/lib/push/server";
import { gameMeta } from "@/games/catalog";
import { bracket } from "./knockout";
import { pickAwards, type BirthdayState, type DoubleDate, type DuelState, type Extras, type KnockoutState } from "./extras-types";

const DAY = 864e5;

/** Last month's awards, for the first five days of a month. */
async function awards(roomId: string, ids: string[], now: Date): Promise<Extras["awards"]> {
  if (now.getUTCDate() > 5 || ids.length < 2) return null;
  const admin = supabaseAdmin();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const before = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1));
  const [{ data: games }, { data: prev }, { data: chats }, { data: act }] = await Promise.all([
    admin.from("game_sessions").select("winner").eq("room_id", roomId).eq("status", "finished").gte("finished_at", start.toISOString()).lt("finished_at", end.toISOString()).limit(5000),
    admin.from("game_sessions").select("winner").eq("room_id", roomId).eq("status", "finished").gte("finished_at", before.toISOString()).lt("finished_at", start.toISOString()).limit(5000),
    admin.from("chat_messages").select("sender_id").eq("room_id", roomId).gte("created_at", start.toISOString()).lt("created_at", end.toISOString()).limit(20000),
    admin.rpc("room_activity", { p_room: roomId, p_since: start.toISOString().slice(0, 10) }),
  ]);
  const tally = (rows: { [k: string]: unknown }[] | null, key: string) => {
    const m = new Map<string, number>();
    for (const r of rows ?? []) if (typeof r[key] === "string") m.set(r[key] as string, (m.get(r[key] as string) ?? 0) + 1);
    return m;
  };
  const days = new Map<string, number>();
  const endDay = end.toISOString().slice(0, 10);
  for (const r of (act ?? []) as { uid: string; d: string }[]) if (r.d < endDay) days.set(r.uid, (days.get(r.uid) ?? 0) + 1);
  const items = pickAwards(ids, { wins: tally(games, "winner"), chats: tally(chats, "sender_id"), days, winsBefore: tally(prev, "winner") });
  return items.length ? { month: start.toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" }), items } : null;
}

/** The latest knockout in this room: being set up, being played, or won in the last week. */
async function knockout(roomId: string, now: number): Promise<KnockoutState | null> {
  const admin = supabaseAdmin();
  const { data: k } = await admin.from("knockouts").select("*").eq("room_id", roomId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!k) return null;
  if (k.finished_at && now - Date.parse(k.finished_at as string) > 7 * DAY) return null;
  if (!k.started_at && now - Date.parse(k.created_at as string) > 2 * DAY) return null;
  const players = (k.players as string[]) ?? [];
  let rounds: KnockoutState["rounds"] = [];
  let champion = (k.champion as string | null) ?? null;
  if (k.started_at) {
    // Results: finished games of this game, in this room, since the start, between the two players.
    const { data: games } = await admin
      .from("game_sessions")
      .select("players, winner, outcome")
      .eq("room_id", roomId)
      .eq("game_id", k.game_id)
      .eq("status", "finished")
      .gte("created_at", k.started_at)
      .order("finished_at", { ascending: true })
      .limit(200);
    const winnerOf = (a: string, b: string) => {
      const g = (games ?? []).find((x) => {
        const p = x.players as string[];
        return p.length === 2 && p.includes(a) && p.includes(b) && x.outcome === "win" && (x.winner === a || x.winner === b);
      });
      return (g?.winner as string | undefined) ?? null;
    };
    const b = bracket(players, winnerOf);
    rounds = b.rounds;
    if (b.champion && !champion) {
      champion = b.champion;
      const { error } = await admin.from("knockouts").update({ champion, finished_at: new Date(now).toISOString() }).eq("id", k.id).is("champion", null);
      if (!error) {
        const { data: p } = await admin.from("profiles").select("display_name").eq("id", champion).maybeSingle();
        const game = gameMeta(k.game_id as string)?.name ?? "the knockout";
        after(() => notifyPartner(roomId, champion!, "groups", { title: `${(p?.display_name as string) || "Someone"} won the ${game} knockout`, body: "Champion for the week. Who's taking the title next time?", url: `/room/${roomId}`, tag: `knockout-${k.id}` }));
      }
    }
  }
  return { id: k.id as string, gameId: k.game_id as string, players, createdBy: (k.created_by as string | null) ?? null, started: !!k.started_at, rounds, champion, finishedAt: (k.finished_at as string | null) ?? (champion ? new Date(now).toISOString() : null) };
}

/** Gang vs gang: this room's current or most recent duel (shown for three days after it ends). */
async function duel(roomId: string, roomName: string, now: number): Promise<DuelState | null> {
  const admin = supabaseAdmin();
  const { data: d } = await admin.from("room_duels").select("*").or(`room_a.eq.${roomId},room_b.eq.${roomId}`).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!d) return null;
  if (!d.room_b) {
    if (now - Date.parse(d.created_at as string) > 3 * DAY) return null;
    return { id: d.id as string, code: d.room_a === roomId ? (d.code as string) : null, pending: true, mine: { name: roomName, score: 0 }, theirs: null, endsAt: null, over: false };
  }
  const ends = Date.parse(d.ends_at as string);
  if (now - ends > 3 * DAY) return null;
  const other = d.room_a === roomId ? (d.room_b as string) : (d.room_a as string);
  const count = async (rid: string) =>
    (await admin.from("game_sessions").select("id", { count: "exact", head: true }).eq("room_id", rid).eq("status", "finished").gte("finished_at", d.starts_at).lt("finished_at", d.ends_at)).count ?? 0;
  const [mine, theirs, { data: o }] = await Promise.all([count(roomId), count(other), admin.from("rooms").select("name").eq("id", other).maybeSingle()]);
  return { id: d.id as string, code: null, pending: false, mine: { name: roomName, score: mine }, theirs: { name: (o?.name as string) || "The other gang", score: theirs }, endsAt: d.ends_at as string, over: now >= ends };
}

/** Someone's birthday in the next three days: the others sign a card. On the day, they read it. */
async function birthday(bundle: RoomBundle, now: number): Promise<BirthdayState | null> {
  const admin = supabaseAdmin();
  const roomId = bundle.room.id;
  const me = bundle.me.profile.id;
  const ids = bundle.members.map((m) => m.profile.id);
  const { data: profs } = await admin.from("profiles").select("id, display_name, birth_month, birth_day").in("id", ids).not("birth_month", "is", null);
  const today = lagosDate(now);
  const year = Number(today.slice(0, 4));
  const inDays = (m: number, d: number) => {
    for (let k = 0; k <= 3; k++) {
      const t = lagosDate(now + k * DAY);
      if (Number(t.slice(5, 7)) === m && Number(t.slice(8, 10)) === d) return k;
    }
    return -1;
  };
  const mine = (profs ?? []).find((p) => p.id === me);
  if (mine && inDays(mine.birth_month as number, mine.birth_day as number) === 0) {
    const { data: sigs } = await admin.from("birthday_signatures").select("by_user, message").eq("room_id", roomId).eq("for_user", me).eq("year", year);
    if (sigs?.length) return { kind: "mine", messages: sigs.map((s) => ({ by: s.by_user as string, message: s.message as string })) };
  }
  const soon = (profs ?? []).filter((p) => p.id !== me).map((p) => ({ p, k: inDays(p.birth_month as number, p.birth_day as number) })).filter((x) => x.k >= 0).sort((a, b) => a.k - b.k)[0];
  if (!soon) return null;
  // The card is for this year's birthday, even if it falls in January and it's still December.
  const cardYear = Number(lagosDate(now + soon.k * DAY).slice(0, 4));
  const { data: sigs } = await admin.from("birthday_signatures").select("by_user").eq("room_id", roomId).eq("for_user", soon.p.id).eq("year", cardYear);
  return { kind: "sign", forUser: soon.p.id as string, name: (soon.p.display_name as string) || "Your friend", when: soon.k === 0 ? "today" : soon.k === 1 ? "tomorrow" : "soon", signed: (sigs ?? []).some((s) => s.by_user === me), count: (sigs ?? []).length };
}

/** Two couples in one friend room: their wins added up per couple. */
async function doubleDate(roomId: string, ids: string[]): Promise<DoubleDate | null> {
  if (ids.length !== 4) return null;
  const admin = supabaseAdmin();
  const { data: theirRooms } = await admin.from("room_members").select("room_id, user_id").in("user_id", ids);
  const roomIds = [...new Set((theirRooms ?? []).map((r) => r.room_id as string))];
  const { data: couples } = roomIds.length ? await admin.from("rooms").select("id").eq("kind", "couple").in("id", roomIds) : { data: [] };
  const coupleIds = new Set((couples ?? []).map((c) => c.id as string));
  const byCouple = new Map<string, string[]>();
  for (const r of theirRooms ?? []) if (coupleIds.has(r.room_id as string)) byCouple.set(r.room_id as string, [...(byCouple.get(r.room_id as string) ?? []), r.user_id as string]);
  const pairs = [...byCouple.values()].filter((p) => p.length === 2) as [string, string][];
  if (pairs.length !== 2) return null;
  const { data: games } = await admin.from("game_sessions").select("winner").eq("room_id", roomId).eq("status", "finished").not("winner", "is", null).limit(5000);
  const wins = (pair: [string, string]) => (games ?? []).filter((g) => pair.includes(g.winner as string)).length;
  return { teams: pairs.map((ids) => ({ ids, wins: wins(ids) })) };
}

export async function getExtras(bundle: RoomBundle, at = Date.now()): Promise<Extras> {
  const ids = bundle.members.filter((m) => !bundle.blocked.includes(m.profile.id)).map((m) => m.profile.id);
  const roomId = bundle.room.id;
  const [a, k, d, b, dd] = await Promise.all([
    awards(roomId, ids, new Date(at)),
    knockout(roomId, at),
    duel(roomId, bundle.room.name, at),
    birthday(bundle, at),
    doubleDate(roomId, ids),
  ]);
  return { awards: a, knockout: k, duel: d, birthday: b, doubleDate: dd };
}
