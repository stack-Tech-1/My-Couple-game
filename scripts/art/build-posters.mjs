/**
 * Builds the poster background plates, the Whot card back and the luxe Ludo board from the
 * AI-made pictures in "game images/" (prompts in docs/art/poster-prompts.md and
 * docs/art/ludo-luxe-prompts.md).
 *
 *   node scripts/art/build-posters.mjs
 *
 * Plates are cropped to the poster's shape (1080 × 1920) and saved as WebP in public/posters/.
 */
import { mkdirSync, statSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { cutSheet } from "./cutout.mjs";

const SRC = "game images";
const PLATES = {
  danfo: "poster-danfo.jfif",
  owambe: "poster-owambe.jfif",
  nollywood: "poster-nollywood.jfif",
  ourplace: "poster-ourplace.jfif",
  gamenight: "Gemini_Generated_Image_jt548ejt548ejt54.jfif",
  cloth: "Gemini_Generated_Image_jt548ejt548ejt54 (1).jfif",
};

mkdirSync("public/posters", { recursive: true });
let total = 0;
for (const [name, file] of Object.entries(PLATES)) {
  const out = `public/posters/${name}.webp`;
  await sharp(path.join(SRC, file)).resize({ width: 1080, height: 1920, fit: "cover", position: "centre" }).webp({ quality: 72, effort: 6 }).toFile(out);
  total += statSync(out).size;
}

// Whot and Memory Match: one card back from the sheet of sixteen (all the same).
mkdirSync("public/games/cards", { recursive: true });
const backs = await cutSheet(path.join(SRC, "Gemini_Generated_Image_jt548ejt548ejt54 (2).jfif"), { minArea: 20000 });
if (backs.length < 4) throw new Error(`card backs: found ${backs.length}`);
const back = backs[5] ?? backs[0];
await back.image.clone().resize({ width: 360 }).webp({ quality: 82, alphaQuality: 90, effort: 6 }).toFile("public/games/cards/back.webp");
total += statSync("public/games/cards/back.webp").size;

// Ludo: the whole luxe board, kept as a backdrop; the app draws the real squares on top.
mkdirSync("public/games/ludo", { recursive: true });
await sharp(path.join(SRC, "Gemini_Generated_Image_lbmigelbmigelbmi.jfif")).resize({ width: 1200 }).webp({ quality: 78, effort: 6 }).toFile("public/games/ludo/luxe-board.webp");
total += statSync("public/games/ludo/luxe-board.webp").size;

console.log(`${(total / 1024).toFixed(0)} KB`);
