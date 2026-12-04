import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import { displayName, notify } from "@/lib/push/server";
import { forgivingStreak } from "@/lib/progress/streak";
import { QUICK_EXPIRES_MS } from "@/lib/together/now-types";

/**
 * The hourly job (api/cron/hourly). Each part is safe to run any number of times: whatever was
 * sent is remembered, so nothing is ever sent twice.
 *  - 7pm streak nudge: one of you has shown up today and the other hasn't.
 *  - Date night: a reminder to both about an hour before.
 *  - A sealed letter that has just opened.
 *  - The countdown to the next time you meet: at 7, 3 and 1 days, and on the day (9am).
 *  - Quick games nobody moved in within ten minutes are closed.
 */
const DEFAULT_TZ = "Africa/Lagos";
const STREAK_HOUR = 19;
const MEET_HOUR = 9;
const MEET_DAYS = new Set([7, 3, 1, 0]);

function localHour(tz: string | null | undefined, at: number): number {
  try {
    return Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: tz || DEFAULT_TZ }).format(at));
  } catch {
    return Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: DEFAULT_TZ }).format(at));
  }
}

/** Claims a "sent" key. True the first time only. */
async function claim(key: string): Promise<boolean> {
  const { error } = await supabaseAdmin().from("together_sent").insert({ key });
  return !error;
}

const utc = (t: number) => new Date(t).toISOString().slice(0, 10);

export async function streakEvening(now = Date.now()): Promise<number> {
  const admin = supabaseAdmin();
  const today = utc(now);
  // Couple rooms where someone did something today.
  const since = `${today}T00:00:00Z`;
  const [chats, moves, nudges] = await Promise.all([
    admin.from("chat_messages").select("room_id").gte("created_at", since).limit(2000),
    admin.from("game_sessions").select("room_id").gte("updated_at", since).limit(2000),
    admin.from("nudges").select("room_id").gte("created_at", since).limit(2000),
  ]);
  const rooms = [...new Set([...(chats.data ?? []), ...(moves.data ?? []), ...(nudges.data ?? [])].map((r) => r.room_id as string))];
  if (!rooms.length) return 0;
  const { data: couples } = await admin.from("rooms").select("id").eq("kind", "couple").in("id", rooms);
  let sent = 0;
  for (const { id } of couples ?? []) {
    const roomId = id as string;
    const { data: members } = await admin.from("room_members").select("user_id").eq("room_id", roomId);
    const ids = (members ?? []).map((m) => m.user_id as string);
    if (ids.length !== 2) continue;
    const { data: act } = await admin.rpc("room_activity", { p_room: roomId, p_since: utc(now - 60 * 864e5) });
    const rows = (act ?? []) as { uid: string; d: string }[];
    const todayHere = new Set(rows.filter((r) => r.d === today).map((r) => r.uid));
    if (todayHere.size !== 1) continue;
    const away = ids.find((u) => !todayHere.has(u))!;
    const here = ids.find((u) => todayHere.has(u))!;
    // Days you were both here, for the streak so far.
    const byDay = new Map<string, Set<string>>();
    for (const r of rows) byDay.set(r.d, (byDay.get(r.d) ?? new Set()).add(r.uid));
    const shared = [...byDay.entries()].filter(([, s]) => ids.every((u) => s.has(u))).map(([d]) => d);
    const { streak } = forgivingStreak(shared, today);
    if (streak < 2) continue;
    const { data: prof } = await admin.from("profiles").select("time_zone").eq("id", away).maybeSingle();
    if (localHour(prof?.time_zone as string | null, now) !== STREAK_HOUR) continue;
    if (!(await claim(`streak:${roomId}:${today}`))) continue;
    const name = await displayName(here);
    sent += await notify(away, "reminders", {
      title: `Keep your ${streak} days going`,
      body: `${name} showed up today. Your turn: one tap is enough.`,
      url: `/room/${roomId}`,
      tag: `streak-${roomId}`,
      room: roomId,
      actions: [{ id: "heart", title: "Send a heart" }, { id: "open", title: "Open Amah" }],
    });
  }
  return sent;
}

export async function dateNightSoon(now = Date.now()): Promise<number> {
  const admin = supabaseAdmin();
  const { data: due } = await admin
    .from("date_nights")
    .select("id, room_id, at, note")
    .is("reminded_at", null)
    .gte("at", new Date(now).toISOString())
    .lte("at", new Date(now + 75 * 60_000).toISOString())
    .limit(200);
  let sent = 0;
  for (const d of due ?? []) {
    const { error } = await admin.from("date_nights").update({ reminded_at: new Date(now).toISOString() }).eq("id", d.id).is("reminded_at", null);
    if (error) continue;
    const { data: members } = await admin.from("room_members").select("user_id").eq("room_id", d.room_id);
    for (const m of members ?? [])
      sent += await notify(m.user_id as string, "reminders", {
        title: "Date night in about an hour",
        body: (d.note as string | null) || "Your games are ready in Amah.",
        url: `/room/${d.room_id}`,
        tag: `date-${d.id}`,
      }, { evenIfHere: true });
  }
  return sent;
}

export async function lettersUnsealed(now = Date.now()): Promise<number> {
  const admin = supabaseAdmin();
  const { data: due } = await admin
    .from("love_notes")
    .select("id, room_id, author_id, recipient_id")
    .is("unlock_told_at", null)
    .is("opened_at", null)
    .not("unlock_at", "is", null)
    .lte("unlock_at", new Date(now).toISOString())
    .gte("unlock_at", new Date(now - 2 * 864e5).toISOString())
    .limit(200);
  let sent = 0;
  for (const n of due ?? []) {
    const { error } = await admin.from("love_notes").update({ unlock_told_at: new Date(now).toISOString() }).eq("id", n.id).is("unlock_told_at", null);
    if (error) continue;
    const name = await displayName(n.author_id as string);
    sent += await notify(n.recipient_id as string, "notes", {
      title: `${name}'s letter just unsealed`,
      body: "It's ready to open.",
      url: `/room/${n.room_id}/games/love-notes`,
      tag: `note-${n.room_id}`,
    }, { evenIfHere: true });
  }
  return sent;
}

export async function meetCountdown(now = Date.now()): Promise<number> {
  const admin = supabaseAdmin();
  const today = utc(now);
  const { data: cds } = await admin.from("countdowns").select("id, room_id, title, on_date").eq("meet", true).gte("on_date", today).lte("on_date", utc(now + 8 * 864e5)).limit(500);
  let sent = 0;
  for (const c of cds ?? []) {
    const days = Math.round((Date.parse(`${c.on_date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 864e5);
    if (!MEET_DAYS.has(days)) continue;
    const { data: members } = await admin.from("room_members").select("user_id").eq("room_id", c.room_id);
    for (const m of members ?? []) {
      const uid = m.user_id as string;
      const { data: prof } = await admin.from("profiles").select("time_zone").eq("id", uid).maybeSingle();
      if (localHour(prof?.time_zone as string | null, now) !== MEET_HOUR) continue;
      if (!(await claim(`meet:${c.id}:${days}:${uid}`))) continue;
      const title = String(c.title);
      sent += await notify(uid, "reminders", {
        title: days === 0 ? "Today's the day" : `${days} ${days === 1 ? "day" : "days"} until ${title.toLowerCase()}`,
        body: days === 0 ? `${title}. Enjoy every minute.` : "Counting down with you.",
        url: `/room/${c.room_id}`,
        tag: `meet-${c.id}`,
      });
    }
  }
  return sent;
}

export async function closeQuickGames(now = Date.now()): Promise<number> {
  const admin = supabaseAdmin();
  const { data: stale } = await admin.from("game_sessions").select("id").eq("quick", true).eq("status", "active").lt("created_at", new Date(now - QUICK_EXPIRES_MS).toISOString()).limit(500);
  let closed = 0;
  for (const g of stale ?? []) {
    const { count } = await admin.from("game_moves").select("id", { count: "exact", head: true }).eq("session_id", g.id);
    if (count) continue;
    const { error } = await admin.from("game_sessions").update({ status: "abandoned", outcome: "abandoned", finished_at: new Date(now).toISOString() }).eq("id", g.id).eq("status", "active");
    if (!error) closed++;
  }
  return closed;
}

/** Old "sent" keys are only needed for a day or two. */
export async function forgetSent(now = Date.now()): Promise<void> {
  await supabaseAdmin().from("together_sent").delete().lt("sent_at", new Date(now - 10 * 864e5).toISOString());
}

/** Game night in a friend room: everyone hears about it about an hour before, with who's in. */
export async function gameNightSoon(now = Date.now()): Promise<number> {
  const admin = supabaseAdmin();
  const { data: due } = await admin
    .from("game_nights")
    .select("id, room_id, at")
    .is("reminded_at", null)
    .gte("at", new Date(now).toISOString())
    .lte("at", new Date(now + 70 * 60_000).toISOString())
    .limit(200);
  let sent = 0;
  for (const n of due ?? []) {
    const { error } = await admin.from("game_nights").update({ reminded_at: new Date(now).toISOString() }).eq("id", n.id).is("reminded_at", null);
    if (error) continue;
    const [{ data: members }, { data: rsvps }, { data: room }] = await Promise.all([
      admin.from("room_members").select("user_id").eq("room_id", n.room_id),
      admin.from("game_night_rsvps").select("user_id, answer").eq("night_id", n.id),
      admin.from("rooms").select("name").eq("id", n.room_id).maybeSingle(),
    ]);
    const ins = (rsvps ?? []).filter((r) => r.answer === "in").length;
    const cant = new Set((rsvps ?? []).filter((r) => r.answer === "cant").map((r) => r.user_id as string));
    const mins = Math.max(5, Math.round((Date.parse(n.at as string) - now) / 60_000));
    for (const m of members ?? []) {
      if (cant.has(m.user_id as string)) continue;
      sent += await notify(m.user_id as string, "groups", {
        title: `Game night in ${mins >= 55 ? "about an hour" : `${mins} minutes`}`,
        body: `${room?.name ?? "Your friend room"}: ${ins} ${ins === 1 ? "person is" : "people are"} in so far.`,
        url: `/room/${n.room_id}`,
        tag: `night-${n.id}`,
        actions: [{ id: "open", title: "Open the room" }],
      }, { evenIfHere: true });
    }
  }
  return sent;
}

/**
 * 7pm (Lagos) in a friend room: the gang's streak needs one more person today. Those who haven't
 * shown up yet hear about it, once a day a room.
 */
export async function gangEvening(now = Date.now()): Promise<number> {
  if (localHour(DEFAULT_TZ, now) !== STREAK_HOUR) return 0;
  const admin = supabaseAdmin();
  const today = utc(now);
  const since = `${today}T00:00:00Z`;
  const [chats, moves] = await Promise.all([
    admin.from("chat_messages").select("room_id").gte("created_at", since).limit(2000),
    admin.from("game_sessions").select("room_id").gte("updated_at", since).limit(2000),
  ]);
  const rooms = [...new Set([...(chats.data ?? []), ...(moves.data ?? [])].map((r) => r.room_id as string))];
  if (!rooms.length) return 0;
  const { data: friends } = await admin.from("rooms").select("id, name").eq("kind", "friends").in("id", rooms);
  let sent = 0;
  for (const r of friends ?? []) {
    const roomId = r.id as string;
    const { data: members } = await admin.from("room_members").select("user_id").eq("room_id", roomId);
    const ids = (members ?? []).map((m) => m.user_id as string);
    if (ids.length < 3) continue;
    const need = Math.max(2, Math.ceil(ids.length / 2));
    const { data: act } = await admin.rpc("room_activity", { p_room: roomId, p_since: utc(now - 60 * 864e5) });
    const byDay = new Map<string, Set<string>>();
    for (const a of (act ?? []) as { uid: string; d: string }[]) if (ids.includes(a.uid)) byDay.set(a.d, (byDay.get(a.d) ?? new Set()).add(a.uid));
    const here = byDay.get(today) ?? new Set<string>();
    if (here.size !== need - 1) continue;
    const shared = [...byDay.entries()].filter(([, s]) => s.size >= need).map(([d]) => d);
    const { streak } = forgivingStreak(shared, today);
    if (streak < 2) continue;
    if (!(await claim(`gang-streak:${roomId}:${today}`))) continue;
    for (const uid of ids.filter((u) => !here.has(u)))
      sent += await notify(uid, "groups", {
        title: `One more keeps the gang's ${streak} days going`,
        body: `${r.name}: just one of you needs to show up today.`,
        url: `/room/${roomId}`,
        tag: `gang-streak-${roomId}`,
      });
  }
  return sent;
}
