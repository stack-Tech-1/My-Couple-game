import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { RoomBundle } from "@/lib/room/types";
import { forgivingStreak } from "@/lib/progress/streak";
import { lagosDate } from "@/lib/engage/rotation";
import { daysUntil } from "@/lib/together/types";
import { freeLabel, type FreeStatus } from "@/lib/together/now-types";
import { REVEAL_HOUR, gangNeed, groupPrompt, rankWord, type GangState } from "./gang-types";

const utc = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Votes for one room on one day, counted (the server reads them; members only see their own). */
export async function groupResults(roomId: string, day: string): Promise<{ voted: number; byChoice: Map<string, number> }> {
  const { data } = await supabaseAdmin().from("group_votes").select("choice").eq("room_id", roomId).eq("day", day);
  const byChoice = new Map<string, number>();
  for (const v of data ?? []) byChoice.set(v.choice as string, (byChoice.get(v.choice as string) ?? 0) + 1);
  return { voted: (data ?? []).length, byChoice };
}

/**
 * A friend room's "right now": who's free, the gang's streak, the next game night and link-up,
 * the group question, today's word and the crowns.
 */
export async function getGang(bundle: RoomBundle, at = Date.now()): Promise<GangState> {
  const admin = supabaseAdmin();
  const roomId = bundle.room.id;
  const me = bundle.me.profile.id;
  const people = bundle.members.filter((m) => !bundle.blocked.includes(m.profile.id));
  const ids = people.map((m) => m.profile.id);
  const today = utc(at);
  const lagosDay = lagosDate(at);
  const [{ data: profs }, { data: act }, { data: nights }, { data: meet }, { data: mine }, votes, { data: words }, { data: finished }] = await Promise.all([
    admin.from("profiles").select("id, free_status, free_until").in("id", ids),
    admin.rpc("room_activity", { p_room: roomId, p_since: utc(at - 60 * 864e5) }),
    admin.from("game_nights").select("id, at, game_id, created_by").eq("room_id", roomId).gte("at", new Date(at - 3 * 3600_000).toISOString()).order("at").limit(1),
    admin.from("countdowns").select("id, title, on_date").eq("room_id", roomId).eq("meet", true).gte("on_date", today).order("on_date").limit(1).maybeSingle(),
    admin.from("group_votes").select("choice").eq("room_id", roomId).eq("day", lagosDay).eq("voter", me).maybeSingle(),
    groupResults(roomId, lagosDay),
    admin.from("solo_word_plays").select("user_id, guesses, solved, finished_at").eq("day", lagosDay).in("user_id", ids),
    admin.from("game_sessions").select("game_id, winner").eq("room_id", roomId).eq("status", "finished").not("winner", "is", null).order("finished_at", { ascending: false }).limit(300),
  ]);

  // The gang's streak: days at least half of you showed up.
  const need = gangNeed(ids.length);
  const byDay = new Map<string, Set<string>>();
  for (const r of (act ?? []) as { uid: string; d: string }[]) if (ids.includes(r.uid)) byDay.set(r.d, (byDay.get(r.d) ?? new Set()).add(r.uid));
  const shared = [...byDay.entries()].filter(([, s]) => s.size >= need).map(([d]) => d);
  const { streak } = forgivingStreak(shared, today);
  const here = byDay.get(today) ?? new Set<string>();

  let night: GangState["night"] = null;
  const n = (nights ?? [])[0];
  if (n) {
    const { data: rsvps } = await admin.from("game_night_rsvps").select("user_id, answer").eq("night_id", n.id);
    night = { id: n.id as string, at: n.at as string, gameId: (n.game_id as string | null) ?? null, createdBy: (n.created_by as string | null) ?? null, rsvps: Object.fromEntries((rsvps ?? []).map((r) => [r.user_id as string, r.answer as "in" | "maybe" | "cant"])) };
  }

  const lagosHour = new Date(at + 3600_000).getUTCHours();
  const revealed = lagosHour >= REVEAL_HOUR || (ids.length > 1 && votes.voted >= ids.length);
  const crowns: Record<string, string> = {};
  for (const f of finished ?? []) if (!(f.game_id in crowns) && ids.includes(f.winner as string)) crowns[f.game_id as string] = f.winner as string;

  return {
    members: people.map((m) => {
      const p = (profs ?? []).find((x) => x.id === m.profile.id);
      const s = (p?.free_status as FreeStatus | null) ?? null;
      const until = (p?.free_until as string | null) ?? null;
      const live = !!s && (!until || Date.parse(until) > at);
      return { id: m.profile.id, name: m.profile.display_name, status: live ? s : null, label: live ? freeLabel(s!, until, at) : null, here: here.has(m.profile.id) };
    }),
    streak,
    need,
    night,
    meet: meet ? { id: meet.id as string, title: meet.title as string, on: meet.on_date as string, days: daysUntil(meet.on_date as string, new Date(at)) } : null,
    question: {
      day: lagosDay,
      prompt: groupPrompt(roomId, lagosDay),
      myVote: (mine?.choice as string | undefined) ?? null,
      voted: votes.voted,
      revealed,
      results: revealed ? [...votes.byChoice.entries()].map(([id, v]) => ({ id, votes: v })).sort((a, b) => b.votes - a.votes) : [],
    },
    word: rankWord((words ?? []).map((w) => ({ id: w.user_id as string, guesses: ((w.guesses as string[] | null) ?? []).length, solved: !!w.solved, finishedAt: (w.finished_at as string | null) ?? null }))),
    crowns,
  };
}
