import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import { GAMES, gameMeta } from "@/games/catalog";

/**
 * Admin room records: facts and counts only. Never messages, answers, notes, photos, voice
 * notes, scores or winners, and nothing at all from After Dark (not even a count).
 */
export const COUNTED_GAMES = GAMES.filter((g) => g.category !== "spicy").map((g) => g.id);

export type RoomRow = {
  id: string;
  name: string;
  kind: "couple" | "friends";
  created_at: string;
  paired_at: string | null;
  owner_id: string | null;
  members: number;
  member_names: string;
  games_30: number;
  last_game: string | null;
  total: number;
};

export type RoomSort = "recent" | "games" | "newest" | "quiet";
export const ROOM_SORTS: { id: RoomSort; label: string }[] = [
  { id: "recent", label: "Most recent" },
  { id: "games", label: "Most games" },
  { id: "newest", label: "Newest" },
  { id: "quiet", label: "Quiet longest" },
];

export async function listRooms(o: { kind: "all" | "couple" | "friends"; q?: string; sort: RoomSort; page: number; per: number }): Promise<RoomRow[]> {
  const q = o.q?.trim().replace(/[%_\\]/g, "").slice(0, 80) || null;
  const { data, error } = await supabaseAdmin().rpc("admin_list_rooms", {
    p_kind: o.kind,
    p_search: q,
    p_sort: o.sort,
    p_games: COUNTED_GAMES,
    p_limit: o.per,
    p_offset: o.page * o.per,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as RoomRow[];
}

export async function roomCounts(): Promise<{ all: number; couple: number; friends: number }> {
  const admin = supabaseAdmin();
  const [{ count: couple }, { count: friends }] = await Promise.all([
    admin.from("rooms").select("id", { count: "exact", head: true }).eq("kind", "couple"),
    admin.from("rooms").select("id", { count: "exact", head: true }).eq("kind", "friends"),
  ]);
  return { all: (couple ?? 0) + (friends ?? 0), couple: couple ?? 0, friends: friends ?? 0 };
}

const WEEK = 7 * 86_400_000;
const lagosDay = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });

export type RoomRecord = {
  id: string;
  name: string;
  kind: "couple" | "friends";
  createdAt: string;
  pairedAt: string | null;
  ownerId: string | null;
  members: { id: string; name: string; email: string; joinedAt: string; lastActive: string | null; avatarHue: number | null }[];
  games: number;
  daysPlayed: number;
  perGame: { id: string; name: string; plays: number }[];
  weeks: number[];
  lastGame: { name: string; at: string; players: number } | null;
  playersPerGame: number | null;
  chat: number;
  reports: number;
  streak: number | null;
  bestStreak: number | null;
  dailyTogether: number | null;
  loveNotes: number | null;
  roomStickers: number | null;
};

export async function roomRecord(id: string, now = Date.now()): Promise<RoomRecord | null> {
  const admin = supabaseAdmin();
  const { data: room } = await admin.from("rooms").select("id, name, kind, created_at, paired_at, owner_id").eq("id", id).maybeSingle();
  if (!room) return null;
  const couple = room.kind === "couple";
  const [{ data: mem }, { data: sessions }, { count: chat }, { count: reports }, streaks, daily, notes, stickers] = await Promise.all([
    admin.from("room_members").select("user_id, joined_at").eq("room_id", id).order("joined_at"),
    admin.from("game_sessions").select("game_id, created_at, players").eq("room_id", id).in("game_id", COUNTED_GAMES).order("created_at", { ascending: false }).limit(20000),
    admin.from("chat_messages").select("id", { count: "exact", head: true }).eq("room_id", id),
    admin.from("reports").select("id", { count: "exact", head: true }).eq("room_id", id),
    couple ? admin.rpc("room_streaks", { p_room: id }) : Promise.resolve({ data: null }),
    couple ? admin.from("daily_answers").select("day").eq("room_id", id).limit(20000) : Promise.resolve({ data: null }),
    couple ? admin.from("love_notes").select("id", { count: "exact", head: true }).eq("room_id", id) : Promise.resolve({ count: null }),
    couple ? Promise.resolve({ count: null }) : admin.from("stickers").select("id", { count: "exact", head: true }).eq("room_id", id),
  ]);
  const ids = (mem ?? []).map((m) => m.user_id as string);
  const [{ data: profiles }, { data: active }, emails] = await Promise.all([
    ids.length ? admin.from("profiles").select("id, display_name, avatar_hue").in("id", ids) : Promise.resolve({ data: [] }),
    ids.length ? admin.from("user_active_days").select("user_id, last_at").in("user_id", ids).order("last_at", { ascending: false }).limit(200) : Promise.resolve({ data: [] }),
    Promise.all(ids.map(async (u) => [u, (await admin.auth.admin.getUserById(u)).data.user?.email ?? ""] as const)),
  ]);

  const list = (sessions ?? []) as { game_id: string; created_at: string; players: string[] | null }[];
  const counts = new Map<string, number>();
  const days = new Set<string>();
  const weeks = Array.from({ length: 8 }, () => 0);
  for (const s of list) {
    counts.set(s.game_id, (counts.get(s.game_id) ?? 0) + 1);
    const t = Date.parse(s.created_at);
    days.add(lagosDay(t));
    const w = Math.floor((now - t) / WEEK);
    if (w >= 0 && w < 8) weeks[7 - w]!++;
  }
  const perGame = [...counts.entries()]
    .map(([g, plays]) => ({ id: g, name: gameMeta(g)?.name ?? g, plays }))
    .sort((a, b) => b.plays - a.plays || a.name.localeCompare(b.name));
  const last = list[0];
  const dayCounts = new Map<string, number>();
  for (const d of (daily.data ?? []) as { day: string }[]) dayCounts.set(d.day, (dayCounts.get(d.day) ?? 0) + 1);
  const s = (streaks.data ?? null) as { streak?: number; best_streak?: number } | null;

  return {
    id: room.id as string,
    name: room.name as string,
    kind: couple ? "couple" : "friends",
    createdAt: room.created_at as string,
    pairedAt: (room.paired_at as string | null) ?? null,
    ownerId: (room.owner_id as string | null) ?? null,
    members: (mem ?? []).map((m) => {
      const p = (profiles ?? []).find((x) => x.id === m.user_id);
      return {
        id: m.user_id as string,
        name: (p?.display_name as string | undefined) || "Someone",
        email: emails.find((e) => e[0] === m.user_id)?.[1] ?? "",
        joinedAt: m.joined_at as string,
        lastActive: ((active ?? []).find((a) => a.user_id === m.user_id)?.last_at as string | undefined) ?? null,
        avatarHue: (p?.avatar_hue as number | null | undefined) ?? null,
      };
    }),
    games: list.length,
    daysPlayed: days.size,
    perGame,
    weeks,
    lastGame: last ? { name: gameMeta(last.game_id)?.name ?? last.game_id, at: last.created_at, players: last.players?.length ?? 0 } : null,
    playersPerGame: !couple && list.length ? Math.round((list.reduce((a, x) => a + (x.players?.length ?? 0), 0) / list.length) * 10) / 10 : null,
    chat: chat ?? 0,
    reports: reports ?? 0,
    streak: couple ? (s?.streak ?? 0) : null,
    bestStreak: couple ? (s?.best_streak ?? 0) : null,
    dailyTogether: couple ? [...dayCounts.values()].filter((n) => n >= 2).length : null,
    loveNotes: couple ? (notes.count ?? 0) : null,
    roomStickers: couple ? null : (stickers.count ?? 0),
  };
}
