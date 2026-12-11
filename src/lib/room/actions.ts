"use server";

import { revalidatePath } from "next/cache";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";
import { getMyRooms, getUser } from "./server";
import { displayName, notify } from "@/lib/push/server";
import { purgeRoomMedia } from "@/lib/media/purge";
import { clearPhoto, removePhotoFiles } from "@/lib/media/avatar";
import { TERMS_VERSION } from "@/lib/legal";
import { ageFrom, isAdult } from "@/lib/safety/age";
import { readDeleteReason } from "@/lib/safety/deletions";
import { countDeletion, keepEvidence, recordAgeCheck } from "@/lib/safety/server";
import { z } from "zod";
import { HOUSE_RULES } from "@/games/houseRules";
import { gameMeta } from "@/games/catalog";
import { MAX_DISPLAY_NAME } from "@/lib/config";
import { daysIn } from "@/lib/birthdays";
import { topStyles } from "@/games/love-styles/logic";
import type { LoveStyle } from "@/content/together-quizzes";
import {
  ABOUT_FIELDS,
  type AboutKey,
  inviteCodeInput,
  prefsInput,
  profileInput,
  roomNameInput,
  REPORT_REASONS,
  type ActionResult,
  type Room,
  type RoomKind,
} from "./types";

const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: friendlyError(e) });
const firstIssue = (e: { issues: { message: string }[] }) => e.issues[0]?.message ?? "That didn't look right.";

/** What gets stored when someone confirms they're 18+ and accepts the current Terms. */
const consent = () => {
  const now = new Date().toISOString();
  return { adult_confirmed_at: now, terms_version: TERMS_VERSION, terms_accepted_at: now };
};

/** Checks a date of birth on the server. Null when it passed; otherwise what to answer. */
async function failAge(userId: string, dob: unknown): Promise<ActionResult | null> {
  const age = ageFrom(dob);
  if (age === null) return { ok: false, error: "Please enter your real date of birth." };
  try {
    if (await recordAgeCheck(userId, isAdult(age))) return null;
  } catch (e) {
    return fail(e);
  }
  revalidatePath("/", "layout");
  return { ok: false, error: "You can't use Amah. It's only for adults." };
}

export async function saveProfile(input: unknown, agreed?: unknown, dob?: unknown): Promise<ActionResult> {
  const parsed = profileInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  if (agreed !== true) return { ok: false, error: "Please confirm you're 18 or older and agree to the Terms and Privacy Policy." };
  const user = await getUser();
  if (!user) return fail("not signed in");
  const stopped = await failAge(user.id, dob);
  if (stopped) return stopped;
  const supabase = await supabaseServer();
  const { error } = await supabase
    .from("profiles")
    .update({ ...parsed.data, ...consent(), onboarded_at: new Date().toISOString() })
    .eq("id", user.id);
  if (error) return fail(error);
  revalidatePath("/room", "layout");
  return { ok: true, data: null };
}

/**
 * Change your name or avatar after onboarding. One name everywhere: every room you're in gets a
 * "Tolu is now Tee" moment, which also refreshes everyone's screen live. Name changes are capped
 * at a few a day; avatar changes aren't.
 */
export async function updateProfile(input: unknown): Promise<ActionResult> {
  const parsed = profileInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const user = await getUser();
  if (!user) return fail("not signed in");
  const supabase = await supabaseServer();
  const { data: before } = await supabase.from("profiles").select("display_name").eq("id", user.id).single();
  const renamed = !!before && before.display_name !== parsed.data.display_name;
  if (renamed) {
    const { data: allowed, error: limitError } = await supabaseAdmin().rpc("server_rate_limit", { uid: user.id, action: "rename", max_hits: 3, window_seconds: 86400 });
    if (limitError) return fail(limitError);
    if (allowed !== true) return { ok: false, error: "That's a lot of new names for one day. Try again tomorrow." };
  }
  const { error } = await supabase.from("profiles").update(parsed.data).eq("id", user.id);
  if (error) return fail(error);
  if (renamed) {
    const rooms = await getMyRooms();
    if (rooms.length) {
      await supabaseAdmin()
        .from("moments")
        .insert(rooms.map((r) => ({ room_id: r.id, kind: "renamed", actor_id: user.id, payload: { from: before.display_name, to: parsed.data.display_name } })));
    }
  }
  revalidatePath("/room", "layout");
  return { ok: true, data: null };
}

/** Your About me favourites. Empty answers are dropped. */
export async function setAbout(input: unknown): Promise<ActionResult> {
  const shape = Object.fromEntries(
    (Object.keys(ABOUT_FIELDS) as AboutKey[]).map((k) => [k, z.string().trim().max(ABOUT_FIELDS[k].max, `${ABOUT_FIELDS[k].label}: a little shorter, please.`).optional()]),
  );
  const parsed = z.object(shape).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const about = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => typeof v === "string" && v.length > 0));
  const user = await getUser();
  if (!user) return fail("not signed in");
  const { error } = await (await supabaseServer()).from("profiles").update({ about }).eq("id", user.id);
  if (error) return fail(error);
  revalidatePath("/room", "layout");
  return { ok: true, data: null };
}

/**
 * Someone's love style, from the latest Love Styles game you finished together (or your own, from
 * your latest game). Read from your own view of that game, so it's only ever known to the two players.
 */
export async function loveStyleOf(targetId: unknown): Promise<ActionResult<LoveStyle | null>> {
  const target = z.uuid().safeParse(targetId);
  if (!target.success) return fail("unknown person");
  const user = await getUser();
  if (!user) return fail("not signed in");
  const supabase = await supabaseServer();
  const { data: game } = await supabase
    .from("game_sessions")
    .select("id")
    .eq("game_id", "love-styles")
    .eq("status", "finished")
    .contains("players", [user.id, target.data])
    .order("finished_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!game) return { ok: true, data: null };
  const { data: v } = await supabase.from("game_views").select("view").eq("session_id", game.id).eq("user_id", user.id).maybeSingle();
  const profile = (v?.view as { result?: { profiles?: Record<string, Record<LoveStyle, number>> } } | null)?.result?.profiles?.[target.data];
  return { ok: true, data: profile ? (topStyles(profile)[0] ?? null) : null };
}

/** Your birthday (day and month only), or null to remove it. */
export async function setBirthday(input: unknown): Promise<ActionResult> {
  const parsed = z
    .union([z.null(), z.object({ month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31) })])
    .refine((b) => !b || b.day <= daysIn(b.month), "That date doesn't exist.")
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const user = await getUser();
  if (!user) return fail("not signed in");
  const b = parsed.data;
  const { error } = await (await supabaseServer()).from("profiles").update({ birth_month: b?.month ?? null, birth_day: b?.day ?? null }).eq("id", user.id);
  if (error) return fail(error);
  revalidatePath("/room", "layout");
  return { ok: true, data: null };
}

/** Give someone you share a room with a pet name only you see. An empty name removes it. */
export async function setNickname(targetId: unknown, nickname: unknown): Promise<ActionResult> {
  const target = z.uuid().safeParse(targetId);
  const nick = z.string().trim().max(MAX_DISPLAY_NAME, "Shorter, please. It has to fit on a scoreboard.").safeParse(nickname ?? "");
  if (!target.success) return fail("unknown person");
  if (!nick.success) return { ok: false, error: firstIssue(nick.error) };
  const user = await getUser();
  if (!user) return fail("not signed in");
  if (target.data === user.id) return { ok: false, error: "Pet names are for other people. Change your own name above." };
  const supabase = await supabaseServer();
  const { error } = nick.data
    ? await supabase.from("nicknames").upsert({ owner_id: user.id, target_id: target.data, nickname: nick.data, updated_at: new Date().toISOString() })
    : await supabase.from("nicknames").delete().eq("owner_id", user.id).eq("target_id", target.data);
  if (error) return fail(error);
  revalidatePath("/room", "layout");
  return { ok: true, data: null };
}

export async function createRoom(name: unknown, kind: unknown = "couple"): Promise<ActionResult<Room>> {
  const k = kind === "friends" ? "friends" : "couple";
  const parsed = roomNameInput.safeParse(name ?? (k === "couple" ? "Our room" : "Our crew"));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("create_room", { room_name: parsed.data, p_kind: k });
  if (error) return fail(error);
  revalidatePath("/room", "layout");
  return { ok: true, data: data as Room };
}

export type InvitePeek = { room_id: string; room_name: string; inviter_name: string; is_full: boolean; kind: RoomKind; member_count: number };
export async function peekInvite(code: unknown): Promise<ActionResult<InvitePeek | null>> {
  const parsed = inviteCodeInput.safeParse(code);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("peek_invite", { code: parsed.data });
  if (error) return fail(error);
  const row = (data as InvitePeek[] | null)?.[0];
  return { ok: true, data: row ?? null };
}

export async function joinRoom(code: unknown): Promise<ActionResult<Room>> {
  const parsed = inviteCodeInput.safeParse(code);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("join_room", { code: parsed.data });
  if (error) return fail(error);
  revalidatePath("/room", "layout");
  await toldTheyJoined(data as Room).catch(() => {});
  return { ok: true, data: data as Room };
}

export async function regenerateInvite(roomId?: string): Promise<ActionResult<string>> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("regenerate_invite", roomId ? { p_room: roomId } : {});
  if (error) return fail(error);
  return { ok: true, data: data as string };
}

export async function renameRoom(roomId: string, name: unknown): Promise<ActionResult> {
  const parsed = roomNameInput.safeParse(name);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const supabase = await supabaseServer();
  const { error } = await supabase.from("rooms").update({ name: parsed.data }).eq("id", roomId);
  if (error) return fail(error);
  revalidatePath(`/room/${roomId}`, "layout");
  return { ok: true, data: null };
}

export async function updateHouseRules(roomId: string, gameId: string, input: unknown): Promise<ActionResult> {
  const def = HOUSE_RULES[gameId];
  if (!def) return { ok: false, error: "That game doesn't have house rules." };
  const parsed = def.schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Those rules didn't add up." };
  const supabase = await supabaseServer();
  const { data: room, error: readErr } = await supabase.from("rooms").select("settings").eq("id", roomId).single();
  if (readErr || !room) return fail(readErr ?? "not found");
  const settings = (room.settings ?? {}) as { houseRules?: Record<string, unknown> };
  const next = { ...settings, houseRules: { ...(settings.houseRules ?? {}), [gameId]: parsed.data } };
  const { error } = await supabase.from("rooms").update({ settings: next }).eq("id", roomId);
  if (error) return fail(error);
  revalidatePath(`/room/${roomId}`, "layout");
  return { ok: true, data: null };
}

export async function updateMyPrefs(input: unknown): Promise<ActionResult> {
  const parsed = prefsInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const user = await getUser();
  if (!user) return fail("not signed in");
  const supabase = await supabaseServer();
  const { theme, sound_enabled } = parsed.data;
  // Both live on the account; sound is also copied to every room, which the room games read.
  const mine = { ...(theme ? { theme } : {}), ...(sound_enabled !== undefined ? { sound_enabled } : {}) };
  if (Object.keys(mine).length) {
    const { error } = await supabase.from("profiles").update(mine).eq("id", user.id);
    if (error) return fail(error);
  }
  if (sound_enabled !== undefined) {
    const { error } = await supabase.from("room_members").update({ sound_enabled }).eq("user_id", user.id);
    if (error) return fail(error);
  }
  return { ok: true, data: null };
}

/** The caller's couple room id, read before leaving so its files can be tidied up afterwards. */
async function myRoomId(): Promise<string | null> {
  const { data } = await (await supabaseServer()).rpc("my_room_id");
  return (data as string | null) ?? null;
}

export async function setAnnouncementEmails(on: unknown): Promise<ActionResult> {
  if (typeof on !== "boolean") return { ok: false, error: "That didn't look right." };
  const user = await getUser();
  if (!user) return fail("not signed in");
  const { error } = await (await supabaseServer()).from("profiles").update({ announcement_emails: on }).eq("id", user.id);
  if (error) return fail(error);
  return { ok: true, data: null };
}

export async function leaveRoom(): Promise<ActionResult> {
  const supabase = await supabaseServer();
  const roomId = await myRoomId();
  const { error } = await supabase.rpc("leave_room");
  if (error) return fail(error);
  if (roomId) await purgeRoomMedia(roomId);
  revalidatePath("/room", "layout");
  return { ok: true, data: null };
}

/**
 * Permanently deletes the account. Leaves the room first (so the partner keeps a
 * working room and gets a fresh invite), then deletes the auth user; every row the
 * user owns is removed by ON DELETE CASCADE.
 */
/** Remove my profile photo: back to my mark, and the file is deleted. */
export async function removeMyPhoto(): Promise<ActionResult> {
  const user = await getUser();
  if (!user) return fail("not signed in");
  if (!(await clearPhoto(user.id))) return { ok: false, error: "That didn't work. Try again." };
  revalidatePath("/room", "layout");
  revalidatePath("/solo", "layout");
  return { ok: true, data: null };
}

export async function deleteAccount(confirmation: unknown, reason?: unknown): Promise<ActionResult> {
  if (confirmation !== "delete") return { ok: false, error: 'Type "delete" to confirm.' };
  const user = await getUser();
  if (!user) return fail("not signed in");
  const supabase = await supabaseServer();
  // Photos live in storage, which doesn't cascade with the database: remove them explicitly.
  const admin = supabaseAdmin();
  const { data: photos } = await admin.from("memories").select("path").eq("author_id", user.id);
  if (photos?.length) await admin.storage.from("memories").remove(photos.map((p) => p.path as string));
  await removePhotoFiles(user.id);
  // After Dark games and answers sit in the shared room, so they go first.
  const { error: wipeErr } = await admin.rpc("wipe_after_dark", { p_user: user.id });
  if (wipeErr) return fail(wipeErr);
  // Every room they're in: couple and friend rooms (owners hand over to the longest-standing member).
  const { data: memberships } = await admin.from("room_members").select("room_id").eq("user_id", user.id);
  const roomIds = (memberships ?? []).map((m) => m.room_id as string);
  const { error: leaveErr } = await admin.rpc("admin_remove_from_room", { p_user: user.id });
  if (leaveErr) return fail(leaveErr);
  // Clear this browser's session while the user still exists, then remove them.
  await supabase.auth.signOut({ scope: "local" });
  const { error } = await supabaseAdmin().auth.admin.deleteUser(user.id);
  if (error) return fail(error);
  await countDeletion({ byTeam: false, reason: readDeleteReason(reason) });
  // Their messages are gone now (cascade), so their voice notes and stickers can go too.
  await Promise.all(roomIds.map((id) => purgeRoomMedia(id)));
  return { ok: true, data: null };
}

export async function signOut(): Promise<ActionResult> {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  return { ok: true, data: null };
}
/** Existing accounts accepting the current Terms (and confirming 18+) when they change. */
export async function acceptTerms(agreed: unknown, dob?: unknown): Promise<ActionResult> {
  if (agreed !== true) return { ok: false, error: "Please tick the box to continue." };
  const user = await getUser();
  if (!user) return fail("not signed in");
  const stopped = await failAge(user.id, dob);
  if (stopped) return stopped;
  const { error } = await (await supabaseServer()).from("profiles").update(consent()).eq("id", user.id);
  if (error) return fail(error);
  revalidatePath("/room", "layout");
  revalidatePath("/solo", "layout");
  return { ok: true, data: null };
}

const reportInput = z.object({
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(1000, "Keep it under 1000 characters.").optional(),
  messageId: z.uuid().optional(),
  /** A Memory Lane photo. */
  memoryId: z.uuid().optional(),
});

/** Report your partner, optionally pointing at one of their messages. */
export async function reportPartner(input: unknown): Promise<ActionResult> {
  const parsed = reportInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("file_report", { p_reason: parsed.data.reason, p_details: parsed.data.details ?? null, p_message: parsed.data.messageId ?? null, ...(parsed.data.memoryId ? { p_memory: parsed.data.memoryId } : {}) });
  if (error) return fail(error);
  if (parsed.data.messageId || parsed.data.memoryId) await keepEvidence(data as string);
  return { ok: true, data: null };
}

/** Block your partner: you leave the room (they keep it) and the two of you can't pair again. */
export async function blockPartner(): Promise<ActionResult> {
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("block_partner");
  if (error) return fail(error);
  revalidatePath("/room", "layout");
  return { ok: true, data: null };
}

// ---- friend rooms --------------------------------------------------------------------------------

const uuid = z.uuid();

/** Leave a friend room. Owners may name who takes over; otherwise the longest-standing member does. */
export async function leaveFriendRoom(roomId: unknown, nextOwner?: unknown): Promise<ActionResult> {
  const rid = uuid.safeParse(roomId);
  const heir = nextOwner == null ? null : uuid.safeParse(nextOwner);
  if (!rid.success || (heir && !heir.success)) return { ok: false, error: "That didn't look right." };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("leave_room", { p_room: rid.data, p_next_owner: heir?.data ?? null });
  if (error) return fail(error);
  await purgeRoomMedia(rid.data);
  revalidatePath("/room", "layout");
  return { ok: true, data: null };
}

/** Owner only: remove someone from the friend room. */
export async function removeFriend(roomId: unknown, userId: unknown): Promise<ActionResult> {
  const rid = uuid.safeParse(roomId);
  const who = uuid.safeParse(userId);
  if (!rid.success || !who.success) return { ok: false, error: "That didn't look right." };
  const { error } = await (await supabaseServer()).rpc("kick_room_member", { p_room: rid.data, p_user: who.data });
  if (error) return fail(error);
  await purgeRoomMedia(rid.data);
  revalidatePath(`/room/${rid.data}`, "layout");
  return { ok: true, data: null };
}

/** Owner only: hand the room to another member. */
export async function makeOwner(roomId: unknown, userId: unknown): Promise<ActionResult> {
  const rid = uuid.safeParse(roomId);
  const who = uuid.safeParse(userId);
  if (!rid.success || !who.success) return { ok: false, error: "That didn't look right." };
  const { error } = await (await supabaseServer()).rpc("transfer_room_owner", { p_room: rid.data, p_user: who.data });
  if (error) return fail(error);
  revalidatePath(`/room/${rid.data}`, "layout");
  return { ok: true, data: null };
}

const friendReportInput = reportInput.extend({ roomId: z.uuid(), reportedId: z.uuid() });

/** Report someone in a friend room, optionally pointing at one of their messages. */
export async function reportMember(input: unknown): Promise<ActionResult> {
  const parsed = friendReportInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const { data, error } = await (await supabaseServer()).rpc("file_report", {
    p_reason: parsed.data.reason,
    p_details: parsed.data.details ?? null,
    p_message: parsed.data.messageId ?? null,
    p_room: parsed.data.roomId,
    p_reported: parsed.data.reportedId,
  });
  if (error) return fail(error);
  if (parsed.data.messageId) await keepEvidence(data as string);
  return { ok: true, data: null };
}

/** Block or unblock someone you share a friend room with: their messages and invites are hidden from you. */
export async function setBlocked(userId: unknown, blocked: boolean): Promise<ActionResult> {
  const who = uuid.safeParse(userId);
  if (!who.success) return { ok: false, error: "That didn't look right." };
  const { error } = await (await supabaseServer()).rpc(blocked ? "block_member" : "unblock_member", { p_user: who.data });
  if (error) return fail(error);
  revalidatePath("/room", "layout");
  return { ok: true, data: null };
}

/** The welcome tour was finished, skipped or declined: don't show it again (Settings can replay it). */
/** Records that this person has been through a game's how-to-play tour (finished or skipped). */
export async function markGameToured(gameId: string): Promise<ActionResult> {
  if (!gameMeta(gameId)) return fail("unknown game");
  const user = await getUser();
  if (!user) return fail("not signed in");
  const supabase = await supabaseServer();
  const { data } = await supabase.from("profiles").select("toured_games").eq("id", user.id).single();
  const seen = (data?.toured_games as string[] | null) ?? [];
  if (seen.includes(gameId)) return { ok: true, data: null };
  const { error } = await supabase.from("profiles").update({ toured_games: [...seen, gameId] }).eq("id", user.id);
  if (error) return fail(error);
  return { ok: true, data: null };
}

export async function finishTour(): Promise<ActionResult> {
  const user = await getUser();
  if (!user) return fail("not signed in");
  const { error } = await (await supabaseServer()).from("profiles").update({ tour: "done" }).eq("id", user.id);
  if (error) return fail(error);
  return { ok: true, data: null };
}

/** Whoever was waiting hears the moment someone takes the seat. */
async function toldTheyJoined(room: Room): Promise<void> {
  const user = await getUser();
  if (!user) return;
  const { data: members } = await supabaseAdmin().from("room_members").select("user_id").eq("room_id", room.id);
  const others = (members ?? []).map((m) => m.user_id as string).filter((id) => id !== user.id);
  if (!others.length) return;
  const name = (await displayName(user.id)) || "Someone";
  const couple = room.kind === "couple";
  await Promise.all(
    others.map((id) =>
      notify(id, "invites", {
        title: couple ? `${name} is in!` : `${name} joined ${room.name}`,
        body: couple ? "Your room is complete. Pick the first game." : "Say hello, then pick a game.",
        url: `/room/${room.id}`,
        tag: `joined-${room.id}-${user.id}`,
      }, { evenIfHere: true }),
    ),
  );
}
