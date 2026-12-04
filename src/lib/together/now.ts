import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { RoomBundle } from "@/lib/room/types";
import { daysUntil } from "./types";
import { freeLabel, type FreeStatus, type NowState, type Ritual } from "./now-types";

const utcDay = (at: number) => new Date(at).toISOString().slice(0, 10);
const dayStart = (day: string) => `${day}T00:00:00.000Z`;

/**
 * The couple's "right now": where each of you is (at work, free, done for the day), today's good
 * morning and good night cards, who has shown up today for the streak, the next time you meet,
 * and the next date night. Couple rooms with both people only.
 */
export async function getNow(bundle: RoomBundle, at = Date.now()): Promise<NowState | null> {
  const partner = bundle.partner;
  if (!partner || bundle.room.kind !== "couple") return null;
  const admin = supabaseAdmin();
  const roomId = bundle.room.id;
  const me = bundle.me.profile.id;
  const day = utcDay(at);
  const monthStart = `${day.slice(0, 8)}01`;
  const [{ data: people }, { data: cards }, { data: shown }, { data: meet }, { data: dates }, { data: saves }] = await Promise.all([
    admin.from("profiles").select("id, free_status, free_until").in("id", [me, partner.profile.id]),
    admin.from("nudges").select("from_user, kind, note, created_at").eq("room_id", roomId).in("kind", ["morning", "night"]).gte("created_at", dayStart(day)),
    admin.rpc("room_activity", { p_room: roomId, p_since: day }),
    admin.from("countdowns").select("id, title, on_date").eq("room_id", roomId).eq("meet", true).gte("on_date", day).order("on_date").limit(1).maybeSingle(),
    admin.from("date_nights").select("id, at, note").eq("room_id", roomId).gte("at", new Date(at - 3 * 3600_000).toISOString()).order("at").limit(1),
    admin.from("streak_saves").select("day").eq("room_id", roomId).gte("day", monthStart).limit(1),
  ]);

  const status = (id: string): { status: FreeStatus | null; until: string | null; label: string | null } => {
    const p = (people ?? []).find((x) => x.id === id);
    const s = (p?.free_status as FreeStatus | null) ?? null;
    const until = (p?.free_until as string | null) ?? null;
    // "Free now" runs out on its own; "At work" and "Done for the day" last until tomorrow.
    const live = s && (!until || Date.parse(until) > at);
    return live ? { status: s, until, label: freeLabel(s, until, at) } : { status: null, until: null, label: null };
  };
  const ritual = (id: string, kind: "morning" | "night"): Ritual | null => {
    const c = (cards ?? []).find((x) => x.from_user === id && x.kind === kind);
    return c ? { note: (c.note as string | null) ?? null, at: c.created_at as string } : null;
  };
  const here = new Set(((shown ?? []) as { uid: string; d: string }[]).filter((r) => r.d === day).map((r) => r.uid));
  const next = (dates ?? [])[0];

  return {
    me: { id: me, ...status(me), here: here.has(me), morning: ritual(me, "morning"), night: ritual(me, "night") },
    partner: { id: partner.profile.id, name: partner.profile.display_name, ...status(partner.profile.id), here: here.has(partner.profile.id), morning: ritual(partner.profile.id, "morning"), night: ritual(partner.profile.id, "night") },
    meet: meet ? { id: meet.id as string, title: meet.title as string, on: meet.on_date as string, days: daysUntil(meet.on_date as string, new Date(at)) } : null,
    dateNight: next ? { id: next.id as string, at: next.at as string, note: (next.note as string | null) ?? null } : null,
    savedThisMonth: (saves ?? []).length > 0,
  };
}
