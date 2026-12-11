"use server";

import { clearPhoto, removePhotoFiles } from "@/lib/media/avatar";
import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { GAMES } from "@/games/catalog";
import { SOLO_GAMES } from "@/lib/solo/catalog";
import { friendlyError } from "@/lib/errors";
import { gameFlagsSchema } from "@/lib/games/flags";
import { TICKER_GAMES, TICKER_MAX, tickerSchema } from "@/lib/engage/ticker";
import { purgeRoomMedia } from "@/lib/media/purge";
import type { ActionResult } from "@/lib/room/types";
import { supabaseAdmin } from "@/lib/supabase/server";
import { currentAdmin } from "./server";
import { audit } from "./audit";
import { countDeletion } from "@/lib/safety/server";
import { emailConfigured, emailEveryone, sendTestEmail } from "@/lib/email/send";

// Every action re-checks admin rights itself: a server action is a public endpoint.
async function guard() {
  const admin = await currentAdmin();
  if (!admin) throw new Error("Admins only.");
  return admin;
}
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error && e.message === "Admins only." ? e.message : friendlyError(e) });

// ---- users ---------------------------------------------------------------------------------------

export type AdminUser = {
  id: string;
  email: string;
  created_at: string;
  last_sign_in_at: string | null;
  banned_until: string | null;
  display_name: string | null;
  room_id: string | null;
  paired: boolean | null;
  is_admin: boolean;
};

export async function findUser(email: unknown): Promise<ActionResult<AdminUser | null>> {
  try {
    await guard();
    const parsed = z.email().safeParse(typeof email === "string" ? email.trim() : email);
    if (!parsed.success) return { ok: false, error: "That doesn't look like an email address." };
    const { data, error } = await supabaseAdmin().rpc("admin_find_user", { p_email: parsed.data });
    if (error) return fail(error);
    return { ok: true, data: ((data as AdminUser[] | null) ?? [])[0] ?? null };
  } catch (e) {
    return fail(e);
  }
}

/** For the admin search box (Ctrl K): up to 8 people whose name or email matches. */
export async function findPeople(q: unknown): Promise<ActionResult<{ email: string; name: string | null }[]>> {
  try {
    await guard();
    const s = typeof q === "string" ? q.trim().slice(0, 100) : "";
    if (s.length < 2) return { ok: true, data: [] };
    const { data, error } = await supabaseAdmin().rpc("admin_list_users", { p_search: s, p_filter: "all", p_limit: 8, p_offset: 0 });
    if (error) return fail(error);
    return { ok: true, data: ((data ?? []) as { email: string; display_name: string | null }[]).map((r) => ({ email: r.email, name: r.display_name })) };
  } catch (e) {
    return fail(e);
  }
}

export async function setSuspended(userId: unknown, suspended: unknown): Promise<ActionResult> {
  try {
    const me = await guard();
    const id = z.uuid().parse(userId);
    if (id === me.id) return { ok: false, error: "You can't suspend yourself." };
    // A ban stops sign-ins and token refreshes; an open session lapses within the hour.
    const { error } = await supabaseAdmin().auth.admin.updateUserById(id, { ban_duration: suspended === true ? "876000h" : "none" });
    if (error) return fail(error);
    await audit(me, suspended === true ? "user.suspend" : "user.unsuspend", id);
    revalidatePath("/admin");
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

/** Takes someone's profile photo down (back to their mark) and deletes the file. */
export async function removeUserPhoto(userId: unknown): Promise<ActionResult> {
  try {
    const me = await guard();
    const id = z.uuid().parse(userId);
    if (!(await clearPhoto(id))) return { ok: false, error: "That didn't work. Try again." };
    await audit(me, "user.photo_removed", id);
    revalidatePath("/admin");
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

/** Same outcome as the person deleting their own account: their partner keeps the room. */
export async function deleteUserAccount(userId: unknown, typedEmail: unknown): Promise<ActionResult> {
  try {
    const me = await guard();
    const id = z.uuid().parse(userId);
    if (id === me.id) return { ok: false, error: "Delete your own account from your room's settings." };
    const admin = supabaseAdmin();
    const { data: u } = await admin.auth.admin.getUserById(id);
    if (!u.user) return { ok: false, error: "That account no longer exists." };
    if (typeof typedEmail !== "string" || typedEmail.trim().toLowerCase() !== (u.user.email ?? "").toLowerCase()) {
      return { ok: false, error: "Type the account's email exactly to confirm." };
    }
    const { data: photos } = await admin.from("memories").select("path").eq("author_id", id);
    if (photos?.length) await admin.storage.from("memories").remove(photos.map((p) => p.path as string));
    await removePhotoFiles(id);
    const { data: memberships } = await admin.from("room_members").select("room_id").eq("user_id", id);
    const { error: wipeErr } = await admin.rpc("wipe_after_dark", { p_user: id });
    if (wipeErr) return fail(wipeErr);
    const { error: leaveErr } = await admin.rpc("admin_remove_from_room", { p_user: id });
    if (leaveErr) return fail(leaveErr);
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) return fail(error);
    await Promise.all((memberships ?? []).map((m) => purgeRoomMedia(m.room_id as string)));
    await countDeletion({ byTeam: true, reason: null });
    await audit(me, "user.delete", u.user.email ?? id);
    revalidatePath("/admin");
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

// ---- games -----------------------------------------------------------------------------------------

export async function saveGameFlags(input: unknown): Promise<ActionResult> {
  try {
    const me = await guard();
    const parsed = gameFlagsSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Those switches didn't add up." };
    const known = new Set([...GAMES.map((g) => g.id), ...SOLO_GAMES.map((g) => g.id)]);
    const clean = { off: [...new Set(parsed.data.off.filter((id) => known.has(id)))], new: [...new Set(parsed.data.new.filter((id) => known.has(id)))] };
    const { error } = await supabaseAdmin().from("app_config").upsert({ key: "games", value: clean, updated_at: new Date().toISOString(), updated_by: me.id });
    if (error) return fail(error);
    await audit(me, "games.switches", null, clean);
    revalidatePath("/", "layout");
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

// ---- announcements ---------------------------------------------------------------------------------

const announcementInput = z
  .object({
    title: z.string().trim().min(1, "Give it a title.").max(80, "Keep the title under 80 characters."),
    body: z.string().trim().min(1, "Say something in the message.").max(600, "Keep it under 600 characters."),
    tone: z.enum(["info", "celebrate", "heads_up"]),
    link_url: z
      .string()
      .trim()
      .max(500)
      .refine((v) => !v || /^(https:\/\/|\/)/.test(v), "Links must start with https:// or /")
      .transform((v) => v || null),
    link_label: z
      .string()
      .trim()
      .max(30, "Keep the link text short.")
      .transform((v) => v || null),
    days: z.number().int().min(1).max(60).nullable(),
    /** Who sees it: everyone, or one group. */
    audience: z.enum(["all", "free", "plus", "waiting", "away"]).default("all"),
  })
  .refine((v) => !v.link_label || v.link_url, { message: "Add the link itself, or clear the link text.", path: ["link_url"] });

export async function createAnnouncement(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const me = await guard();
    const parsed = announcementInput.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
    const { days, ...rest } = parsed.data;
    const now = Date.now();
    const { data, error } = await supabaseAdmin()
      .from("announcements")
      .insert({ ...rest, starts_at: new Date(now).toISOString(), ends_at: days ? new Date(now + days * 86_400_000).toISOString() : null, created_by: me.id })
      .select("id")
      .single();
    if (error || !data) return fail(error);
    await audit(me, "announcement.create", rest.title, { audience: rest.audience });
    revalidatePath("/", "layout");
    return { ok: true, data: { id: data.id as string } };
  } catch (e) {
    return fail(e);
  }
}

export async function endAnnouncement(id: unknown): Promise<ActionResult> {
  try {
    const me = await guard();
    const aid = z.uuid().parse(id);
    const admin = supabaseAdmin();
    await audit(me, "announcement.end", aid);
    const { data: a } = await admin.from("announcements").select("starts_at").eq("id", aid).maybeSingle();
    if (!a) return { ok: false, error: "That announcement is gone already." };
    // Ending one that hasn't started yet just removes it.
    const { error } =
      Date.parse(a.starts_at as string) >= Date.now()
        ? await admin.from("announcements").delete().eq("id", aid)
        : await admin.from("announcements").update({ ends_at: new Date().toISOString() }).eq("id", aid);
    if (error) return fail(error);
    revalidatePath("/", "layout");
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

// ---- announcement emails ---------------------------------------------------------------------------

const NOT_SET_UP = "Email isn't set up yet: add SMTP_USER and SMTP_PASS to the server's environment.";

/** One copy to the admin's own inbox, to see it before everyone does. */
export async function sendAnnouncementTest(id: unknown): Promise<ActionResult<{ to: string }>> {
  try {
    const me = await guard();
    if (!emailConfigured()) return { ok: false, error: NOT_SET_UP };
    const aid = z.uuid().parse(id);
    const { data: p } = await supabaseAdmin().from("profiles").select("display_name").eq("id", me.id).maybeSingle();
    await sendTestEmail(aid, { id: me.id, email: me.email!, display_name: (p?.display_name as string) || "there" });
    return { ok: true, data: { to: me.email! } };
  } catch (e) {
    return fail(e);
  }
}

/** Email an announcement to its group (everyone in it who hasn't opted out), a batch at a time. */
export async function emailAnnouncement(id: unknown): Promise<ActionResult<{ sent: number; failed: number; left: number }>> {
  try {
    const me = await guard();
    if (!emailConfigured()) return { ok: false, error: NOT_SET_UP };
    const aid = z.uuid().parse(id);
    const admin = supabaseAdmin();
    // Claim it first, so a double click can't send twice.
    const { data: claimed } = await admin.from("announcements").update({ emailed_at: new Date().toISOString() }).eq("id", aid).is("emailed_at", null).select("id");
    if (!claimed?.length) return { ok: false, error: "That one has already been emailed." };
    // If nothing went out (bad password, server down), release the claim so it can be retried.
    const release = () => admin.from("announcements").update({ emailed_at: null, emailed_count: 0 }).eq("id", aid);
    let result: { sent: number; failed: number; left: number };
    try {
      result = await emailEveryone(aid);
    } catch (e) {
      await release();
      throw e;
    }
    if (!result.sent && result.failed) {
      await release();
      return { ok: false, error: "No emails could be sent. Check SMTP_USER and SMTP_PASS (a Gmail app password, not your normal password)." };
    }
    await audit(me, "announcement.email", aid, result);
    revalidatePath("/admin/announcements");
    return { ok: true, data: result };
  } catch (e) {
    return fail(e);
  }
}

/** The next batch of an announcement email, carrying on after the people already emailed. */
export async function emailAnnouncementMore(id: unknown): Promise<ActionResult<{ sent: number; failed: number; left: number }>> {
  try {
    const me = await guard();
    if (!emailConfigured()) return { ok: false, error: NOT_SET_UP };
    const aid = z.uuid().parse(id);
    const admin = supabaseAdmin();
    const { data: row } = await admin.from("announcements").select("emailed_at, emailed_count").eq("id", aid).maybeSingle();
    if (!row?.emailed_at) return { ok: false, error: "Email the group first." };
    // Claim this batch, so a double click can't send it twice.
    const { data: claimed } = await admin.from("announcements").update({ emailed_at: new Date().toISOString() }).eq("id", aid).eq("emailed_at", row.emailed_at).select("id");
    if (!claimed?.length) return { ok: false, error: "A batch is already going out." };
    const result = await emailEveryone(aid, Number(row.emailed_count) || 0);
    if (!result.sent && result.failed) return { ok: false, error: "No emails could be sent. The daily limit is probably used up; try again tomorrow." };
    await audit(me, "announcement.email_more", aid, result);
    revalidatePath("/admin/announcements");
    return { ok: true, data: result };
  } catch (e) {
    return fail(e);
  }
}

// ---- ticker ----------------------------------------------------------------------------------------

/** The news strip: the admin's message, weekly winners on or off, and which games' bests run. */
export async function saveTicker(input: unknown): Promise<ActionResult> {
  try {
    const me = await guard();
    const parsed = tickerSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: `Keep the message to ${TICKER_MAX} characters.` };
    const known = new Set(TICKER_GAMES.map((g) => g.id));
    const clean = { ...parsed.data, games: [...new Set(parsed.data.games.filter((id) => known.has(id)))] };
    const { error } = await supabaseAdmin().from("app_config").upsert({ key: "ticker", value: clean, updated_at: new Date().toISOString(), updated_by: me.id });
    if (error) return fail(error);
    await audit(me, "ticker.save", null, clean);
    revalidateTag("ticker");
    revalidatePath("/", "layout");
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

// ---- rooms still waiting -------------------------------------------------------------------------

/**
 * The one-off catch-up email to people whose room has waited more than ten days for someone.
 * Each room gets it once, ever; a batch at a time (the daily email allowance).
 */
export async function sendWaitingCatchup(): Promise<ActionResult<{ sent: number; skipped: number; left: number }>> {
  try {
    const me = await guard();
    if (!emailConfigured()) return { ok: false, error: NOT_SET_UP };
    const { sendCatchup } = await import("@/lib/invite/reminders");
    const result = await sendCatchup();
    await audit(me, "invites.catchup", null, result);
    revalidatePath("/admin");
    return { ok: true, data: result };
  } catch (e) {
    return fail(e);
  }
}
