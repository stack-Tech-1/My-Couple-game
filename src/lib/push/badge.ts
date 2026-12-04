import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import { utcDay } from "@/lib/daily/question";

const WEEK_MS = 7 * 864e5;
const MAX = 99;

/**
 * The number on the app icon: everything waiting for this person, across all their rooms.
 * Unread messages, games waiting on their move, today's question their partner has answered,
 * letters ready to open, and challenges sent to them. Never throws (0 on any failure).
 */
export async function waitingCount(userId: string, now = Date.now()): Promise<number> {
  try {
    const admin = supabaseAdmin();
    const { data: rows } = await admin.from("room_members").select("room_id").eq("user_id", userId);
    const rooms = (rows ?? []).map((r) => r.room_id as string);
    if (!rooms.length) return 0;
    const iso = new Date(now).toISOString();
    const weekAgo = new Date(now - WEEK_MS).toISOString();
    const [reads, blocks, notes, daily, challenges, games] = await Promise.all([
      admin.from("chat_reads").select("room_id, read_at").eq("user_id", userId).in("room_id", rooms),
      admin.from("blocks").select("blocked_id").eq("blocker_id", userId),
      admin.from("love_notes").select("id", { count: "exact", head: true }).eq("recipient_id", userId).is("opened_at", null).or(`unlock_at.is.null,unlock_at.lte.${iso}`),
      admin.from("daily_answers").select("room_id, user_id").eq("day", utcDay(new Date(now))).in("room_id", rooms),
      admin.from("solo_challenges").select("id", { count: "exact", head: true }).eq("to_user", userId).eq("status", "open").gt("expires_at", iso),
      admin.from("game_sessions").select("id").eq("status", "active").contains("players", [userId]).gt("updated_at", weekAgo).limit(40),
    ]);

    // Chat: messages from others since this person last read the room (the last week, if never).
    const readAt = new Map((reads.data ?? []).map((r) => [r.room_id as string, r.read_at as string]));
    const blocked = (blocks.data ?? []).map((b) => b.blocked_id as string);
    const chats = await Promise.all(
      rooms.map(async (room) => {
        let q = admin
          .from("chat_messages")
          .select("id", { count: "exact", head: true })
          .eq("room_id", room)
          .neq("sender_id", userId)
          .is("deleted_at", null)
          .gt("created_at", readAt.get(room) ?? weekAgo);
        if (blocked.length) q = q.not("sender_id", "in", `(${blocked.join(",")})`);
        const { count } = await q;
        return Math.min(count ?? 0, MAX);
      }),
    );

    // Today's question: someone else has answered and this person hasn't.
    const answered = new Map<string, Set<string>>();
    for (const a of daily.data ?? []) answered.set(a.room_id as string, (answered.get(a.room_id as string) ?? new Set()).add(a.user_id as string));
    let dailies = 0;
    for (const who of answered.values()) if (!who.has(userId) && who.size > 0) dailies++;

    // Games: the last move was someone else's, so it's waiting on this person.
    let moves = 0;
    const ids = (games.data ?? []).map((g) => g.id as string);
    if (ids.length) {
      const { data: recent } = await admin.from("game_moves").select("session_id, by_user, created_at").in("session_id", ids).order("created_at", { ascending: false }).limit(400);
      const last = new Map<string, string | null>();
      for (const m of recent ?? []) if (!last.has(m.session_id as string)) last.set(m.session_id as string, (m.by_user as string | null) ?? null);
      for (const by of last.values()) if (by && by !== userId) moves++;
    }

    const total = chats.reduce((a, b) => a + b, 0) + dailies + moves + (notes.count ?? 0) + (challenges.count ?? 0);
    return Math.min(total, MAX);
  } catch {
    return 0;
  }
}
