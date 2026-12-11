import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/server";

/** Profile photo links last half a day; pages are reloaded long before that matters. */
const LINK_SECONDS = 12 * 3600;

/**
 * Short-lived links to people's profile photos, signed as the viewer: storage only signs photos of
 * people who share a room with them (or their own), so nobody else's photo can leak this way.
 */
export async function photoLinks(viewer: SupabaseClient, paths: (string | null | undefined)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(paths.filter((p): p is string => !!p))];
  const out = new Map<string, string>();
  if (!wanted.length) return out;
  const { data } = await viewer.storage.from("avatars").createSignedUrls(wanted, LINK_SECONDS);
  for (const row of data ?? []) if (row.path && row.signedUrl && !row.error) out.set(row.path, row.signedUrl);
  return out;
}

/** Deletes every photo file in a person's folder (their current one and any strays). */
export async function removePhotoFiles(userId: string): Promise<void> {
  const db = supabaseAdmin();
  const { data } = await db.storage.from("avatars").list(userId, { limit: 100 });
  const files = (data ?? []).map((f) => `${userId}/${f.name}`);
  if (files.length) await db.storage.from("avatars").remove(files);
}

/** Takes a person's photo down: back to their mark, file deleted. */
export async function clearPhoto(userId: string): Promise<boolean> {
  const { error } = await supabaseAdmin().from("profiles").update({ photo_path: null }).eq("id", userId);
  if (error) return false;
  await removePhotoFiles(userId);
  return true;
}
