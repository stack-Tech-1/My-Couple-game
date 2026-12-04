import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getProgress } from "@/lib/progress/server";

const DAY = 864e5;
const utc = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * Can this couple save yesterday? Only if missing it ended their streak (the weekly rest day was
 * already used), and they haven't saved a day yet this month.
 */
export async function canSaveStreak(roomId: string, now = Date.now()): Promise<string | null> {
  const yesterday = utc(now - DAY);
  const admin = supabaseAdmin();
  const { data: saved } = await admin.from("streak_saves").select("day").eq("room_id", roomId).gte("day", `${utc(now).slice(0, 8)}01`).limit(1);
  if (saved?.length) return null;
  const stats = await getProgress(roomId);
  const y = stats.week?.find((d) => d.day === yesterday);
  return y?.status === "missed" ? yesterday : null;
}

/**
 * Saves yesterday for the streak: it counts as a day you were both here. Stored as a "save"
 * nudge from each of you dated yesterday, which the streak already counts. Once a month.
 */
export async function saveStreak(roomId: string, by: string, now = Date.now()): Promise<boolean> {
  const day = await canSaveStreak(roomId, now);
  if (!day) return false;
  const admin = supabaseAdmin();
  const { error } = await admin.from("streak_saves").insert({ room_id: roomId, day, by_user: by });
  if (error) return false; // already saved (a race): fine
  const { data: members } = await admin.from("room_members").select("user_id").eq("room_id", roomId);
  const at = `${day}T12:00:00.000Z`;
  await admin.from("nudges").insert((members ?? []).map((m) => ({ room_id: roomId, from_user: m.user_id as string, kind: "save", created_at: at })));
  return true;
}
