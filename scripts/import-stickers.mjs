// Imports a folder of stickers into the starter pack that every room gets.
//
//   npm run stickers:import -- --test "C:\path\to\WhatsApp Stickers" [--skip excluded.json]
//   npm run stickers:import -- --live "C:\path\to\WhatsApp Stickers" [--skip excluded.json]
//
// --test uses .env.test.local (the test project), --live uses .env.local. One of them is required,
// so nothing reaches the live project by accident.
//
// Every file is drawn again as a fresh WebP with sharp, the same way the app cleans uploaded
// stickers (moving ones stay moving, at most 512 px, 150 frames). Nothing from the original file
// is stored, so anything hidden inside it is dropped. Files that don't decode as a picture are
// skipped. Stored files are named by the hash of the cleaned picture, so running it twice, or
// importing the same sticker under two names, never duplicates. --skip takes a JSON list of file
// names to leave out (the screening list).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const target = args.includes("--live") ? "live" : args.includes("--test") ? "test" : null;
const skipAt = args.indexOf("--skip");
const skipFile = skipAt >= 0 ? args[skipAt + 1] : null;
const dir = args.find((a, i) => !a.startsWith("--") && i !== skipAt + 1);
if (!target || !dir || !fs.existsSync(dir)) {
  console.error('Usage: npm run stickers:import -- --test|--live "<folder of stickers>" [--skip list.json]');
  process.exit(1);
}

function loadEnv(file) {
  if (!fs.existsSync(file)) {
    console.error(`${file} not found.`);
    process.exit(1);
  }
  const env = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}
const env = loadEnv(target === "live" ? ".env.local" : ".env.test.local");
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in the env file.");
  process.exit(1);
}
const admin = createClient(url, key, { auth: { persistSession: false } });

const MAX_BYTES = 1024 * 1024;
const MAX_PIXELS = 40_000_000;
const MAX_FRAMES = 150;
const EXT = new Set([".webp", ".png", ".gif"]);
const skip = new Set(skipFile ? JSON.parse(fs.readFileSync(skipFile, "utf8")) : []);

/** Same checks and redraw as cleanSticker() in src/lib/media/clean.ts. */
function looksLikeImage(b) {
  if (b.length < 12) return false;
  const riff = b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP";
  const png = b[0] === 0x89 && b.subarray(1, 4).toString("latin1") === "PNG";
  const gif = b.subarray(0, 4).toString("latin1") === "GIF8";
  return riff || png || gif;
}
async function clean(buf) {
  if (!looksLikeImage(buf)) return null;
  try {
    const meta = await sharp(buf, { limitInputPixels: MAX_PIXELS }).metadata();
    const frames = meta.pages ?? 1;
    if (frames > MAX_FRAMES || (meta.width ?? 0) * (meta.pageHeight ?? meta.height ?? 0) * frames > MAX_PIXELS) return null;
    // Long animations can come out over the bucket's 1 MB limit: step the quality and size down.
    for (const [edge, quality] of [[512, 84], [512, 70], [400, 62], [320, 55]]) {
      const data = await sharp(buf, { limitInputPixels: MAX_PIXELS, animated: frames > 1, failOn: "error" })
        .timeout({ seconds: 30 })
        .resize(edge, edge, { fit: "inside", withoutEnlargement: true })
        .webp({ quality })
        .toBuffer();
      if (data.length <= MAX_BYTES) return { data, animated: frames > 1 };
    }
    return null;
  } catch {
    return null;
  }
}

// Newest first (WhatsApp names carry the date), so the freshest stickers lead the tray.
const files = fs
  .readdirSync(dir)
  .filter((f) => EXT.has(path.extname(f).toLowerCase()) && !skip.has(f))
  .sort()
  .reverse();
const { count } = await admin.from("stickers").select("id", { count: "exact", head: true }).is("room_id", null);
let sort = count ?? 0;
const tally = { added: 0, already: 0, unreadable: 0, tooBig: 0, failed: 0 };
const seen = new Set();

async function one(f) {
  const buf = fs.readFileSync(path.join(dir, f));
  if (buf.length > MAX_BYTES) return void tally.tooBig++;
  const sticker = await clean(buf);
  if (!sticker) return void tally.unreadable++;
  const hash = crypto.createHash("sha256").update(sticker.data).digest("hex").slice(0, 32);
  const objectPath = `starter/${hash}.webp`;
  if (seen.has(objectPath)) return void tally.already++;
  seen.add(objectPath);
  const mySort = sort++;
  const { data: existing } = await admin.from("stickers").select("id").eq("path", objectPath).maybeSingle();
  if (existing) return void tally.already++;
  const { error: up } = await admin.storage.from("stickers").upload(objectPath, sticker.data, { contentType: "image/webp", upsert: true, cacheControl: "31536000" });
  if (up) {
    console.warn(`skip ${f}: ${up.message}`);
    return void tally.failed++;
  }
  const { error } = await admin.from("stickers").insert({ room_id: null, path: objectPath, animated: sticker.animated, sort: mySort });
  if (error) {
    console.warn(`skip ${f}: ${error.message}`);
    return void tally.failed++;
  }
  tally.added++;
}

console.log(`Importing ${files.length} file(s) into the ${target.toUpperCase()} project${skip.size ? ` (${skip.size} on the skip list)` : ""}.`);
const queue = [...files];
let done = 0;
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      await one(f);
      if (++done % 250 === 0) console.log(`  ${done}/${files.length}`);
    }
  }),
);
console.log(
  `${tally.added} added, ${tally.already} already there, ${tally.unreadable} not a readable picture, ${tally.tooBig} over 1 MB, ${tally.failed} failed.`,
);
