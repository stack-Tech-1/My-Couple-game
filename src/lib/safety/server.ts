import "server-only";
import { cache } from "react";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { getUser } from "@/lib/room/server";
import { TERMS_VERSION } from "@/lib/legal";
import { tallyDeletions, type DeleteReason, type Deletions } from "./deletions";

/** My age check: passed, failed, or not done yet. */
export const myAgeCheck = cache(async (): Promise<"passed" | "failed" | "none"> => {
  const user = await getUser();
  if (!user) return "none";
  const { data } = await (await supabaseServer()).from("age_checks").select("passed").eq("user_id", user.id).maybeSingle();
  return data ? (data.passed ? "passed" : "failed") : "none";
});

/** Has this person accepted the current Terms and passed the age check? */
export async function termsStatus(userId: string): Promise<"ok" | "first" | "updated"> {
  const [{ data }, age] = await Promise.all([(await supabaseServer()).from("profiles").select("terms_version").eq("id", userId).maybeSingle(), myAgeCheck()]);
  const v = data?.terms_version as string | null | undefined;
  return v === TERMS_VERSION && age === "passed" ? "ok" : v ? "updated" : "first";
}

/**
 * Saves the result of an age check (never the date of birth). A failed one is flagged for the team,
 * closes After Dark, and stands until the team clears it.
 */
export async function recordAgeCheck(userId: string, passed: boolean): Promise<boolean> {
  const admin = supabaseAdmin();
  const { data, error } = await admin.rpc("record_age_check", { p_user: userId, p_passed: passed });
  if (error) throw new Error(error.message);
  if (!passed) {
    const { data: open } = await admin.from("reports").select("id").eq("reported_id", userId).eq("reason", "underage").is("reporter_id", null).limit(1);
    if (!open?.length) await admin.from("reports").insert({ reported_id: userId, reason: "underage", details: "Automatic: the date of birth entered was under 18. The account is blocked from Amah." });
  }
  return data === true;
}

/** Adds one to the count of deleted accounts. No id, email or room. Never throws: a count can't stop a deletion. */
export async function countDeletion(d: { byTeam: boolean; reason: DeleteReason | null }): Promise<void> {
  try {
    await supabaseAdmin().from("account_deletions").insert({ by_team: d.byTeam, reason: d.reason });
  } catch {
    // The account is already gone; the count is best effort.
  }
}

export async function deletionTotals(days: number): Promise<Deletions> {
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const { data } = await supabaseAdmin().from("account_deletions").select("by_team, reason, deleted_at").gte("deleted_at", since).limit(20000);
  return tallyDeletions((data ?? []) as Parameters<typeof tallyDeletions>[0], days);
}

const EVIDENCE = "report-evidence";

/**
 * Keeps a copy of the photo, voice note or sticker that was reported, so it can be reviewed even if
 * the sender deletes it. Best effort: the report itself is already filed.
 */
export async function keepEvidence(reportId: string): Promise<void> {
  try {
    const admin = supabaseAdmin();
    const { data: r } = await admin.from("reports").select("room_id, message_snapshot").eq("id", reportId).single();
    const snap = r?.message_snapshot as { kind?: string; media?: { path?: string; scope?: string } | null } | null;
    const path = snap?.media?.path;
    if (!r || !path || snap?.media?.scope === "starter") return;
    // The path came from a member's message: only ever this room's own files.
    if (!path.startsWith(`${r.room_id}/`) || path.includes("..")) return;
    const { data: file } = await admin.storage.from(snap?.kind === "photo" ? "memories" : "chat-media").download(path);
    if (!file) return;
    const to = `${reportId}/${path.split("/").pop()}`;
    const { error } = await admin.storage.from(EVIDENCE).upload(to, file, { contentType: file.type || undefined, upsert: true });
    if (!error) await admin.from("reports").update({ evidence_path: to }).eq("id", reportId);
  } catch {
    // The report stands without its file.
  }
}

/** A five-minute link to a reported file (admins only: callers check). */
export async function evidenceUrl(path: string): Promise<string | null> {
  const { data } = await supabaseAdmin().storage.from(EVIDENCE).createSignedUrl(path, 300);
  return data?.signedUrl ?? null;
}

/** Deletes rows older than `before` from one table, and the files they point at first. */
async function purge(table: "reports" | "feedback", column: string, bucket: string, before: string): Promise<number> {
  const admin = supabaseAdmin();
  const { data, error } = await admin.from(table).select(`id, path:${column}`).lt("created_at", before).limit(200);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as { id: string; path: string | null }[];
  if (!rows.length) return 0;
  const files = rows.map((r) => r.path).filter((p): p is string => !!p);
  if (files.length) {
    const { error: e } = await admin.storage.from(bucket).remove(files);
    if (e) throw new Error(e.message);
  }
  const { error: e } = await admin.from(table).delete().in("id", rows.map((r) => r.id));
  if (e) throw new Error(e.message);
  return rows.length;
}

/** Reports and feedback are kept for two years, files included, then deleted (the Privacy Policy's promise). */
export async function purgeOldReports(now = Date.now()): Promise<{ reports: number; feedback: number }> {
  const d = new Date(now);
  d.setUTCFullYear(d.getUTCFullYear() - 2);
  const before = d.toISOString();
  return { reports: await purge("reports", "evidence_path", EVIDENCE, before), feedback: await purge("feedback", "screenshot_path", "feedback", before) };
}
