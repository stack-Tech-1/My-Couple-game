import "server-only";
import { cache } from "react";
import type { User } from "@supabase/supabase-js";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { roomPlus } from "@/lib/plus/server";
import { roomPlaysToday } from "@/lib/plus/limits";
import { photoLinks } from "@/lib/media/avatar";
import type { Member, Moment, Profile, Room, RoomBundle, RoomKind, RoomSummary } from "./types";

export const getUser = cache(async (): Promise<User | null> => {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

export const getMyProfile = cache(async (): Promise<Profile | null> => {
  const user = await getUser();
  if (!user) return null;
  const supabase = await supabaseServer();
  const { data } = await supabase.from("profiles").select("id, display_name, avatar_key, avatar_hue, photo_path, onboarded_at, theme, sound_enabled, tour, toured_games, solo_home, waiting_prompt_at").eq("id", user.id).maybeSingle();
  const me = (data as Profile | null) ?? null;
  if (!me?.photo_path) return me;
  const links = await photoLinks(supabase, [me.photo_path]);
  return { ...me, photo_url: links.get(me.photo_path) ?? null };
});

/** Every room I'm in, couple room first, then friend rooms by when I joined. */
export const getMyRooms = cache(async (): Promise<RoomSummary[]> => {
  const user = await getUser();
  if (!user) return [];
  const supabase = await supabaseServer();
  const { data: mine } = await supabase.from("room_members").select("room_id, joined_at").eq("user_id", user.id).order("joined_at");
  const ids = (mine ?? []).map((m) => m.room_id as string);
  if (!ids.length) return [];
  const [{ data: rooms }, { data: members }] = await Promise.all([
    supabase.from("rooms").select("id, name, kind").in("id", ids),
    supabase.from("room_members").select("room_id").in("room_id", ids),
  ]);
  const count = new Map<string, number>();
  for (const m of members ?? []) count.set(m.room_id as string, (count.get(m.room_id as string) ?? 0) + 1);
  const byId = new Map((rooms ?? []).map((r) => [r.id as string, r]));
  return ids
    .map((id) => byId.get(id))
    .filter((r): r is NonNullable<typeof r> => !!r)
    .map((r) => ({ id: r.id as string, name: r.name as string, kind: r.kind as RoomKind, members: count.get(r.id as string) ?? 1 }))
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "couple" ? -1 : 1));
});

/** One room I'm a member of, with everyone in it. Null if it doesn't exist or isn't mine. */
export const getRoom = cache(async (roomId: string): Promise<RoomBundle | null> => {
  const user = await getUser();
  if (!user || !/^[0-9a-f-]{36}$/i.test(roomId)) return null;
  const supabase = await supabaseServer();

  // RLS only returns rooms I'm in, so a stranger's room id simply comes back empty.
  const [{ data: room }, { data: memberRows }, rooms, { data: blocks }] = await Promise.all([
    supabase.from("rooms").select("*").eq("id", roomId).maybeSingle(),
    supabase.from("room_members").select("*").eq("room_id", roomId).order("joined_at"),
    getMyRooms(),
    supabase.from("blocks").select("blocked_id"), // RLS: only my own blocks
  ]);
  const members = (memberRows ?? []) as Member[];
  const member = members.find((m) => m.user_id === user.id);
  if (!room || !member) return null;

  const [{ data: profiles }, { data: nicks }] = await Promise.all([
    supabase.from("profiles").select("id, display_name, avatar_key, avatar_hue, photo_path, onboarded_at, theme, tour, toured_games, birth_month, birth_day, about, solo_home").in("id", members.map((m) => m.user_id)),
    supabase.from("nicknames").select("target_id, nickname"), // RLS: only the ones I wrote
  ]);
  // My pet names replace real names on my screens only.
  const nickFor = new Map((nicks ?? []).map((n) => [n.target_id as string, n.nickname as string]));
  const links = await photoLinks(supabase, ((profiles ?? []) as Profile[]).map((p) => p.photo_path));
  const byId = new Map(
    ((profiles ?? []) as Profile[]).map((raw) => {
      const p = { ...raw, photo_url: raw.photo_path ? (links.get(raw.photo_path) ?? null) : null };
      const nick = p.id === user.id ? undefined : nickFor.get(p.id);
      return [p.id, nick ? { ...p, display_name: nick, real_name: p.display_name } : p];
    }),
  );
  const people = members.flatMap((m) => {
    const profile = byId.get(m.user_id);
    return profile ? [{ profile, member: m }] : [];
  });
  const me = people.find((p) => p.profile.id === user.id);
  if (!me) return null;
  const r = room as Room;
  // Today's plays are read alongside Plus (one round trip, not two) and kept only for a free room.
  const [plus, plays, afterDark] = await Promise.all([
    roomPlus(people.map((p) => p.profile.id), user.id, r.kind === "friends" ? r.id : undefined),
    roomPlaysToday(r.id),
    r.kind === "couple" ? hasAdmin(people.map((p) => p.profile.id)) : Promise.resolve(false),
  ]);
  // Nobody here has Plus: each game is free twice a day, so the library needs today's count.
  const free = plus.live && people.every((p) => !plus.until[p.profile.id]);

  return {
    room: r,
    me,
    partner: r.kind === "couple" ? (people.find((p) => p.profile.id !== user.id) ?? null) : null,
    members: people,
    rooms,
    blocked: (blocks ?? []).map((b) => b.blocked_id as string),
    plus,
    freePlays: free ? plays : null,
    afterDark,
  };
});

/** Is one of these people an Amah admin? (After Dark is only kept for the owners' own room.) */
export async function hasAdmin(userIds: string[]): Promise<boolean> {
  if (!userIds.length) return false;
  const { data } = await supabaseAdmin().from("app_admins").select("user_id").in("user_id", userIds).limit(1);
  return (data ?? []).length > 0;
}

/** My couple room (After Dark, notes, moods and other couple-only features). Null if I don't have one. */
export const getMyRoom = cache(async (): Promise<RoomBundle | null> => {
  const couple = (await getMyRooms()).find((r) => r.kind === "couple");
  return couple ? getRoom(couple.id) : null;
});

/** Where to send someone with no room in the URL: the room they opened last, else their couple room, else any. */
export async function homeRoomId(): Promise<string | null> {
  const user = await getUser();
  const rooms = await getMyRooms();
  if (!user || !rooms.length) return null;
  const { data } = await (await supabaseServer()).from("profiles").select("last_room_id").eq("id", user.id).maybeSingle();
  const last = data?.last_room_id as string | null | undefined;
  return rooms.find((r) => r.id === last)?.id ?? rooms[0]!.id;
}

export async function getRecentMoments(roomId: string, limit = 12): Promise<Moment[]> {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("moments").select("*").eq("room_id", roomId).order("created_at", { ascending: false }).limit(limit);
  return (data ?? []) as Moment[];
}

/** The Getting started list for a room home: what this person has done here so far. */
export async function startChecklist(bundle: RoomBundle): Promise<{ label: string; done: boolean; href: string }[]> {
  const supabase = await supabaseServer();
  const roomId = bundle.room.id;
  const me = bundle.me.profile.id;
  const count = async (q: PromiseLike<{ count: number | null }>) => ((await q).count ?? 0) > 0;
  const [played, chatted, answered] = await Promise.all([
    count(supabase.from("game_sessions").select("id", { count: "exact", head: true }).eq("room_id", roomId).contains("players", [me])),
    count(supabase.from("chat_messages").select("id", { count: "exact", head: true }).eq("room_id", roomId).eq("sender_id", me)),
    bundle.room.kind === "couple"
      ? count(supabase.from("daily_answers").select("user_id", { count: "exact", head: true }).eq("room_id", roomId).eq("user_id", me))
      : Promise.resolve(true),
  ]);
  if (bundle.room.kind === "friends") {
    return [
      { label: "Invite your friends", done: bundle.members.length > 1, href: bundle.room.owner_id === me ? "#invite-h" : "#people-h" },
      { label: "Play a game with someone", done: played, href: "#library-h" },
      { label: "Say hi in the group chat", done: chatted, href: "#chat" },
    ];
  }
  return [
    { label: "Invite your person", done: !!bundle.partner, href: "#invite-h" },
    { label: "Play your first game", done: played, href: "#library-h" },
    { label: "Answer the Daily Question", done: answered, href: "#daily-h" },
    { label: "Send them a message", done: chatted, href: "#chat" },
  ];
}
