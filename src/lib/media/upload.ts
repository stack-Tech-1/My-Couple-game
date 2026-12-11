/** Sends a file to the server, which checks it and stores a clean copy. */
export type UploadKind = "memory" | "voice" | "sticker" | "feedback" | "starter" | "avatar";
export type Uploaded = { path: string; animated?: boolean };

export async function uploadFile(kind: UploadKind, file: Blob, opts: { roomId?: string; id?: string; ext?: string } = {}): Promise<Uploaded> {
  const form = new FormData();
  form.set("kind", kind);
  if (opts.roomId) form.set("room", opts.roomId);
  if (opts.id) form.set("id", opts.id);
  if (opts.ext) form.set("ext", opts.ext);
  form.set("file", file, "file");
  const res = await fetch("/api/upload", { method: "POST", body: form });
  const body = (await res.json().catch(() => null)) as (Uploaded & { error?: string }) | null;
  if (!res.ok || !body?.path) throw new Error(body?.error ?? "That didn't upload. Try again.");
  return body;
}
