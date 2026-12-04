import "server-only";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { EMPTY_STATS, type Stats } from "./model";

export async function getProgress(roomId: string): Promise<Stats> {
  const supabase = await supabaseServer();
  const now = new Date().toISOString();
  const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
  const [{ data }, rituals, meets, openLetters, dateNights] = await Promise.all([
    supabase.rpc("room_progress", { p_room: roomId }),
    // The together features (0041). Each is 0 until that database change is in place.
    count(supabase.from("nudges").select("id", { count: "exact", head: true }).eq("room_id", roomId).in("kind", ["morning", "night"])),
    count(supabase.from("countdowns").select("id", { count: "exact", head: true }).eq("room_id", roomId).eq("meet", true).lte("on_date", now.slice(0, 10))),
    count(supabase.from("love_notes").select("id", { count: "exact", head: true }).eq("room_id", roomId).not("open_when", "is", null)),
    count(supabase.from("date_nights").select("id", { count: "exact", head: true }).eq("room_id", roomId).lte("at", now)),
  ]);
  return { ...EMPTY_STATS, ...((data ?? {}) as Partial<Stats>), rituals, meets, open_letters: openLetters, date_nights: dateNights };
}

export type Week = {
  start: string;
  games: number;
  wins: Record<string, number>;
  top_game: string | null;
  dailies: number;
  messages: number;
  voice: number;
  nudges: number;
  shared_days: number;
};

/** Monday (UTC) of the week before this one. */
export function lastWeekStart(now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const sinceMonday = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - sinceMonday - 7);
  return d.toISOString().slice(0, 10);
}

export async function getLastWeek(roomId: string): Promise<Week | null> {
  const { data } = await (await supabaseServer()).rpc("room_week", { p_room: roomId, p_start: lastWeekStart() });
  const w = data as Week | null;
  // Nothing happened: no card (a recap of zeros helps nobody).
  return w && (w.games || w.dailies || w.messages || w.nudges) ? w : null;
}

export type Month = { start: string; label: string; games: number; notes: number; hearts: number; messages: number; shared_days: number; days: number };

/**
 * Last month, together: shown for the first five days of a month. Counts this room's own things
 * (the page has already checked the viewer is in the room).
 */
export async function getLastMonth(roomId: string, now = new Date()): Promise<Month | null> {
  if (now.getUTCDate() > 5) return null;
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const s = start.toISOString();
  const e = end.toISOString();
  const admin = supabaseAdmin();
  const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
  const [games, notes, hearts, messages, { data: act }, { data: members }] = await Promise.all([
    count(admin.from("game_sessions").select("id", { count: "exact", head: true }).eq("room_id", roomId).eq("status", "finished").gte("finished_at", s).lt("finished_at", e)),
    count(admin.from("love_notes").select("id", { count: "exact", head: true }).eq("room_id", roomId).gte("created_at", s).lt("created_at", e)),
    count(admin.from("nudges").select("id", { count: "exact", head: true }).eq("room_id", roomId).neq("kind", "save").gte("created_at", s).lt("created_at", e)),
    count(admin.from("chat_messages").select("id", { count: "exact", head: true }).eq("room_id", roomId).gte("created_at", s).lt("created_at", e)),
    admin.rpc("room_activity", { p_room: roomId, p_since: s.slice(0, 10) }),
    admin.from("room_members").select("user_id").eq("room_id", roomId),
  ]);
  const ids = (members ?? []).map((m) => m.user_id as string);
  const byDay = new Map<string, Set<string>>();
  for (const r of (act ?? []) as { uid: string; d: string }[]) if (r.d < e.slice(0, 10)) byDay.set(r.d, (byDay.get(r.d) ?? new Set()).add(r.uid));
  const shared = [...byDay.values()].filter((set) => ids.length > 1 && ids.every((u) => set.has(u))).length;
  if (!games && !notes && !hearts && !messages) return null;
  return {
    start: s.slice(0, 10),
    label: start.toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" }),
    games,
    notes,
    hearts,
    messages,
    shared_days: shared,
    days: Math.round((end.getTime() - start.getTime()) / 864e5),
  };
}
