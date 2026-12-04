/**
 * Builds the art for the together features, friend groups, new Our place pieces and the result
 * poster backgrounds, from the AI-made sheets in "game images/" (prompts in
 * docs/art/together-prompts.md).
 *
 *   node scripts/art/build-together.mjs
 *
 * Sheets are cut like the game icons: each piece joins the item whose anchor (the middle of its
 * main object, measured on the sheet) is nearest. Glowing things lose their pale cloud.
 * Out: public/together/<name>.webp, public/place/<name>.webp, public/posters/plates/<name>.webp,
 * and src/components/together-art.ts (each picture's width ÷ height).
 */
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { cutSheet, joinItems, unglow } from "./cutout.mjs";
import { paintOver } from "./clean-text.mjs";

const SRC = "game images";
const MANIFEST = "src/components/together-art.ts";
/** The anchors were measured on a 900-wide preview; the sheets are 2400 wide. */
const K = 2400 / 900;

/** sheet → [name, anchor x, anchor y, folder]. */
const SHEETS = {
  "t1-together.jfif": [
    ["morning", 145, 210, "together"],
    ["night", 345, 205, "together"],
    ["heartbeat", 560, 200, "together"],
    ["free", 765, 205, "together"],
    ["meet", 140, 460, "together"],
    ["open-when", 345, 460, "together"],
    ["date-night", 565, 460, "together"],
    ["month", 760, 455, "together"],
  ],
  "t2-friends.jfif": [
    ["crown", 140, 140, "together"],
    ["podium", 350, 145, "together"],
    ["trophy", 555, 140, "together"],
    ["award-wins", 760, 150, "together"],
    ["award-chatty", 140, 325, "together"],
    ["award-snail", 350, 325, "together"],
    ["award-comeback", 555, 330, "together"],
    ["gang-vs-gang", 760, 330, "together"],
    ["invitation", 150, 515, "together"],
    ["birthday-card", 345, 515, "together"],
    ["link-up", 560, 515, "together"],
    ["forfeit", 765, 505, "together"],
  ],
  "t3-place.jfif": [
    ["mugs", 170, 200, "place"],
    ["suitcase", 450, 190, "place"],
    ["letters", 735, 190, "place"],
    ["candles", 280, 480, "place"],
    ["heart-gold", 620, 480, "place"],
  ],
};
const GLOWING = new Set(["morning", "night", "heartbeat", "free", "date-night", "candles"]);
const PLATES = { "t4-cards.jfif": "cards", "t4-wood.jfif": "wood", "t4-stage.jfif": "stage" };

const ratio = {};
let total = 0;
/** The invitation card came with stray words on its paper: painted over before cutting. */
const CLEAN = { "t2-friends.jfif": { x: 275, y: 1278, w: 190, h: 138 } };

for (const [file, items] of Object.entries(SHEETS)) {
  let src = path.join(SRC, file);
  if (CLEAN[file]) {
    src = path.join(tmpdir(), `amah-clean-${file}.png`);
    await (await paintOver(path.join(SRC, file), CLEAN[file])).png().toFile(src);
  }
  const pieces = await cutSheet(src, { minArea: 1500 });
  const groups = items.map(() => []);
  for (const p of pieces) {
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    let best = 0, bestD = Infinity;
    items.forEach(([, ax, ay], i) => {
      const d = Math.hypot(ax * K - cx, ay * K - cy);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    groups[best].push(p);
  }
  for (const [i, [name, , , folder]] of items.entries()) {
    if (!folder) continue;
    if (!groups[i].length) throw new Error(`${file}: nothing for ${name}`);
    const one = groups[i].length === 1 ? groups[i][0] : await joinItems(groups[i]);
    const image = GLOWING.has(name) ? await unglow(one.image) : one.image;
    const dir = `public/${folder}`;
    mkdirSync(dir, { recursive: true });
    const out = path.join(dir, `${name}.webp`);
    const info = await image.clone().resize({ width: folder === "place" ? 420 : 320, height: folder === "place" ? 420 : 320, fit: "inside", withoutEnlargement: true }).webp({ quality: 82, alphaQuality: 88, effort: 6 }).toFile(out);
    ratio[name] = Math.round((info.width / info.height) * 1000) / 1000;
    total += statSync(out).size;
  }
}
mkdirSync("public/posters/plates", { recursive: true });
for (const [file, name] of Object.entries(PLATES)) {
  const out = `public/posters/plates/${name}.webp`;
  await sharp(path.join(SRC, file)).resize({ width: 1080, height: 1920, fit: "cover" }).webp({ quality: 80, effort: 6 }).toFile(out);
  total += statSync(out).size;
}
const sorted = Object.fromEntries(Object.entries(ratio).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(MANIFEST, `// Made by scripts/art/build-together.mjs: each picture's width ÷ height. Don't edit.\nexport const TOGETHER_RATIO: Record<string, number> = ${JSON.stringify(sorted, null, 2).replace(/"([a-z][\w-]*)":/g, (m, k) => (k.includes("-") ? m : `${k}:`))};\n`);
console.log(`${Object.keys(ratio).length} pictures and 3 plates, ${(total / 1024).toFixed(0)} KB`);
