import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { handle } from "@/lib/games/http";
import { ApiError } from "@/lib/games/server";
import { cleanAvatar, cleanPhoto, cleanSticker, sniffAudio } from "@/lib/media/clean";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 30;

const DAY = 86_400;
// Most files one person can send a day, and the biggest each may be (Vercel stops at 4.5 MB).
const LIMITS = {
  memory: { perDay: 60, bytes: 4_200_000 },
  voice: { perDay: 200, bytes: 4_200_000 },
  sticker: { perDay: 100, bytes: 1_200_000 },
  feedback: { perDay: 10, bytes: 3_200_000 },
  starter: { perDay: 500, bytes: 1_200_000 },
  avatar: { perDay: 10, bytes: 4_200_000 },
} as const;

const fields = z.object({
  kind: z.enum(["memory", "voice", "sticker", "feedback", "starter", "avatar"]),
  room: z.uuid().nullish(),
  id: z.uuid().nullish(),
  ext: z.enum(["m4a", "webm", "ogg", "mp3", "aac", "audio"]).nullish(),
});

/**
 * The only way in for members' files. Storage itself accepts nothing from the browser
 * (0039_uploads_server_only.sql), so every file passes the checks here.
 */
export async function POST(req: Request) {
  return handle(async () => {
    if (Number(req.headers.get("content-length") ?? 0) > 4_500_000) throw new ApiError(413, "That file is too big.");
    const supabase = await supabaseServer();
    const { data: auth } = await supabase.auth.getUser();
    const me = auth.user?.id;
    if (!me) throw new ApiError(401, "You've been signed out. Sign back in and try again.");

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new ApiError(400, "That upload was garbled.");
    }
    const f = fields.safeParse({ kind: form.get("kind"), room: form.get("room"), id: form.get("id"), ext: form.get("ext") });
    const file = form.get("file");
    if (!f.success || !(file instanceof Blob) || !file.size) throw new ApiError(400, "That upload was garbled.");
    const { kind, room, id, ext } = f.data;
    const limit = LIMITS[kind];
    if (file.size > limit.bytes) throw new ApiError(413, "That file is too big.");

    if (kind === "memory" || kind === "voice" || kind === "sticker") {
      if (!room) throw new ApiError(400, "That upload was garbled.");
      const { data: member } = await supabase.rpc("is_room_member", { rid: room });
      if (member !== true) throw new ApiError(403, "You're not in that room.");
    }
    if (kind === "starter") {
      const { data: isAdmin } = await supabase.rpc("is_admin");
      if (isAdmin !== true) throw new ApiError(403, "Only the Amah team can do that.");
    }

    const db = supabaseAdmin();
    const { data: ok, error: limitError } = await db.rpc("server_rate_limit", { uid: me, action: `upload:${kind}`, max_hits: limit.perDay, window_seconds: DAY });
    if (limitError) throw new ApiError(500, "That didn't upload. Try again.");
    if (ok !== true) throw new ApiError(429, "That's the most you can upload in one day. Try again tomorrow.");

    const bytes = new Uint8Array(await file.arrayBuffer());
    const store = async (bucket: string, path: string, data: Uint8Array, type: string, cacheControl?: string) => {
      const { error } = await db.storage.from(bucket).upload(path, data, { contentType: type, upsert: false, ...(cacheControl ? { cacheControl } : {}) });
      // Already there: an earlier try got through.
      if (error && !/exists|duplicate/i.test(error.message)) throw new ApiError(502, "That didn't upload. Try again.");
      return path;
    };

    if (kind === "voice") {
      const type = sniffAudio(bytes);
      if (!type || !id || !ext) throw new ApiError(415, "That isn't a voice note.");
      return { path: await store("chat-media", `${room}/voice/${id}.${ext}`, bytes, type) };
    }
    if (kind === "avatar") {
      const photo = await cleanAvatar(bytes);
      if (!photo) throw new ApiError(415, "That isn't a photo we can read. JPEG, PNG or WebP, please.");
      const path = await store("avatars", `${me}/${randomUUID()}.jpg`, photo, "image/jpeg");
      // Point the profile at the new photo, then delete the one it replaces.
      const { data: before } = await db.from("profiles").select("photo_path").eq("id", me).single();
      const { error: setError } = await db.from("profiles").update({ photo_path: path }).eq("id", me);
      if (setError) {
        await db.storage.from("avatars").remove([path]);
        throw new ApiError(500, "That didn't upload. Try again.");
      }
      const old = before?.photo_path as string | null | undefined;
      if (old && old !== path) await db.storage.from("avatars").remove([old]);
      return { path };
    }
    if (kind === "memory" || kind === "feedback") {
      const photo = await cleanPhoto(bytes, 1600);
      if (!photo) throw new ApiError(415, "That isn't a photo we can read. JPEG, PNG or WebP, please.");
      const folder = kind === "memory" ? room! : me;
      return { path: await store(kind === "memory" ? "memories" : "feedback", `${folder}/${randomUUID()}.jpg`, photo, "image/jpeg") };
    }
    const sticker = await cleanSticker(bytes);
    if (!sticker) throw new ApiError(415, "That isn't a picture we can read.");
    if (kind === "sticker") {
      return { path: await store("chat-media", `${room}/stickers/${randomUUID()}.webp`, sticker.data, "image/webp"), animated: sticker.animated };
    }
    // Named by content, so the same starter sticker uploaded twice is only stored once.
    const name = createHash("sha256").update(sticker.data).digest("hex").slice(0, 32);
    return { path: await store("stickers", `starter/${name}.webp`, sticker.data, "image/webp", "31536000"), animated: sticker.animated };
  });
}
