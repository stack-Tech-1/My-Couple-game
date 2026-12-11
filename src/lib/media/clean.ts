import sharp from "sharp";

/**
 * Uploads are never trusted by their name or stated type. Pictures are recognised by their own
 * bytes, decoded, and drawn again from scratch, so nothing hidden in the file survives.
 */
export type ImageKind = "jpeg" | "png" | "webp" | "gif";

const ascii = (b: Uint8Array, at: number, len: number) => String.fromCharCode(...b.subarray(at, at + len));

export function sniffImage(b: Uint8Array): ImageKind | null {
  if (b.length < 16) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b[0] === 0x89 && ascii(b, 1, 7) === "PNG\r\n\x1a\n") return "png";
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "webp";
  if (ascii(b, 0, 6) === "GIF87a" || ascii(b, 0, 6) === "GIF89a") return "gif";
  return null;
}

/** The sound type a recording really is, by its first bytes. */
export function sniffAudio(b: Uint8Array): string | null {
  if (b.length < 16) return null;
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "audio/webm";
  if (ascii(b, 0, 4) === "OggS") return "audio/ogg";
  if (ascii(b, 4, 4) === "ftyp") return "audio/mp4";
  if (ascii(b, 0, 3) === "ID3") return "audio/mpeg";
  if (b[0] === 0xff && (b[1]! & 0xf6) === 0xf0) return "audio/aac";
  if (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0 && (b[1]! & 0x06) !== 0) return "audio/mpeg";
  return null;
}

// A small file can unpack into a huge picture; refuse those before decoding them.
const MAX_PIXELS = 40_000_000;
const MAX_FRAMES = 150;

/** A photo, drawn again as a JPEG with no metadata. Null if it isn't a picture. */
export async function cleanPhoto(file: Uint8Array, edge: number): Promise<Buffer | null> {
  const kind = sniffImage(file);
  if (!kind || kind === "gif") return null;
  try {
    return await sharp(file, { limitInputPixels: MAX_PIXELS, failOn: "error" })
      .timeout({ seconds: 10 })
      .rotate()
      .resize(edge, edge, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 84 })
      .toBuffer();
  } catch {
    return null;
  }
}

/**
 * A profile photo: a still picture, drawn again as a small square JPEG with no metadata (no
 * location, date or camera). GIFs are refused. Null if it isn't a picture.
 */
export async function cleanAvatar(file: Uint8Array): Promise<Buffer | null> {
  const kind = sniffImage(file);
  if (!kind || kind === "gif") return null;
  try {
    return await sharp(file, { limitInputPixels: MAX_PIXELS, failOn: "error", animated: false })
      .timeout({ seconds: 10 })
      .rotate()
      .resize(AVATAR_EDGE, AVATAR_EDGE, { fit: "cover", position: "centre" })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 82 })
      .toBuffer();
  } catch {
    return null;
  }
}
export const AVATAR_EDGE = 384;

/** A sticker, drawn again as a WebP (moving ones stay moving). Null if it isn't a picture. */
export async function cleanSticker(file: Uint8Array): Promise<{ data: Buffer; animated: boolean } | null> {
  const kind = sniffImage(file);
  if (!kind) return null;
  try {
    const meta = await sharp(file, { limitInputPixels: MAX_PIXELS }).metadata();
    const frames = kind === "gif" || kind === "webp" ? (meta.pages ?? 1) : 1;
    if (frames > MAX_FRAMES || (meta.width ?? 0) * (meta.pageHeight ?? meta.height ?? 0) * frames > MAX_PIXELS) return null;
    const data = await sharp(file, { limitInputPixels: MAX_PIXELS, animated: frames > 1, failOn: "error" })
      .timeout({ seconds: 15 })
      .resize(512, 512, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer();
    return { data, animated: frames > 1 };
  } catch {
    return null;
  }
}
