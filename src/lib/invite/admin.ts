import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import { catchupCount } from "./reminders";
import { membersOf } from "./server";

export type InviteWeek = { week: string; made: number; sent: number; opened: number; joined: number };
export type InviteFunnel = { weeks: InviteWeek[]; waitingNow: number; catchup: number };

/** Monday of the week (Lagos), as YYYY-MM-DD. */
function weekOf(iso: string): string {
  const d = new Date(Date.parse(iso) + 3600e3);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day);
  return d.toISOString().slice(0, 10);
}

/**
 * Rooms made each week, and how far their invite got: sent (shared from the card), opened (the
 * link was tapped) and joined (someone else came in). Counts only. Sent and opened started being
 * counted when this was added, so older weeks show them as zero.
 */
export async function inviteFunnel(weeks = 8): Promise<InviteFunnel> {
  const admin = supabaseAdmin();
  const since = new Date(Date.now() - weeks * 7 * 864e5).toISOString();
  const { data: rooms } = await admin.from("rooms").select("id, created_at, paired_at, invite_sent_at, invite_opened_at, invite_code").gte("created_at", since).limit(5000);
  const ids = (rooms ?? []).map((r) => r.id as string);
  const members = await membersOf(ids);
  const count = new Map<string, number>();
  for (const m of members) count.set(m.room_id as string, (count.get(m.room_id as string) ?? 0) + 1);
  const byWeek = new Map<string, InviteWeek>();
  for (const r of rooms ?? []) {
    const w = weekOf(r.created_at as string);
    const row = byWeek.get(w) ?? { week: w, made: 0, sent: 0, opened: 0, joined: 0 };
    const joined = !!r.paired_at || (count.get(r.id as string) ?? 0) >= 2;
    row.made++;
    if (r.invite_sent_at) row.sent++;
    if (r.invite_opened_at) row.opened++;
    if (joined) row.joined++;
    byWeek.set(w, row);
  }
  // Rooms of any age with only one person in them.
  const { data: all } = await admin.from("rooms").select("id").not("invite_code", "is", null).limit(5000);
  const allIds = (all ?? []).map((r) => r.id as string);
  const allMembers = await membersOf(allIds);
  const allCount = new Map<string, number>();
  for (const m of allMembers) allCount.set(m.room_id as string, (allCount.get(m.room_id as string) ?? 0) + 1);
  const waitingNow = allIds.filter((id) => (allCount.get(id) ?? 0) === 1).length;
  return { weeks: [...byWeek.values()].sort((a, b) => b.week.localeCompare(a.week)), waitingNow, catchup: await catchupCount() };
}
