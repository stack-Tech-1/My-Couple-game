/**
 * Builds Our place's art from the AI-made sheets in "game images/" (prompts in
 * docs/art/our-place-prompts.md).
 *
 *   node scripts/art/build-place.mjs
 *
 * The two rooms (day and night) are kept whole. Every thing in them is cut out and saved as WebP
 * in public/place/. The shape of every picture goes into src/components/place/place-art.ts.
 */
import { mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { cutSheet, joinItems, unglow } from "./cutout.mjs";

const SRC = "game images";
const OUT = "public/place";
const MANIFEST = "src/components/place/place-art.ts";

/** sheet → [name, a point inside the item on the sheet]. The photo wall is five frames joined. */
const SHEETS = {
  "p3-furniture.png": [["sofa", 260, 250], ["sofa-cushions", 780, 250], ["table", 1290, 260], ["shelf", 260, 730], ["shelf-full", 730, 730], ["tv", 1240, 760]],
  "p4-pieces.png": [["rug", 240, 390], ["curtains", 670, 290], ["lamp", 1010, 290], ["clock", 1340, 290], ["fan", 220, 790], ["lights", 640, 790], ["guitar", 960, 790], ["board", 1320, 790]],
  "p5-keepsakes.png": [["photo", 165, 285], ["certificate", 1010, 280], ["painting", 1370, 270], ["gold", 230, 745], ["trophy", 605, 745], ["radio", 945, 750], ["ludo", 1330, 760]],
  "p6-living.png": [["plant-1", 170, 530], ["plant-2", 530, 460], ["plant-3", 950, 360], ["plant-4", 1430, 360], ["cat", 1900, 560]],
};
const CLUSTER = { x0: 350, x1: 800, y0: 80, y1: 460 };

mkdirSync(OUT, { recursive: true });
const ratio = {};
let total = 0;
const save = async (image, name, box) => {
  const out = path.join(OUT, `${name}.webp`);
  const info = await image.clone().resize({ width: box, height: box, fit: "inside", withoutEnlargement: true }).webp({ quality: 80, alphaQuality: 86, effort: 6 }).toFile(out);
  ratio[name] = Math.round((info.width / info.height) * 1000) / 1000;
  total += statSync(out).size;
};
const GLOWING = new Set(["lamp", "lights"]);
const inside = (it, x, y) => x >= it.x && x <= it.x + it.w && y >= it.y && y <= it.y + it.h;

for (const [file, names] of Object.entries(SHEETS)) {
  const items = await cutSheet(path.join(SRC, file), { minArea: 1500 });
  for (const [name, x, y] of names) {
    const it = items.find((i) => inside(i, x, y));
    if (!it) throw new Error(`${file}: nothing at ${x},${y} for ${name}`);
    await save(GLOWING.has(name) ? await unglow(it.image) : it.image, name, 420);
  }
  if (file === "p5-keepsakes.png") {
    const frames = items.filter((i) => i.x >= CLUSTER.x0 && i.x + i.w <= CLUSTER.x1 && i.y >= CLUSTER.y0 && i.y + i.h <= CLUSTER.y1);
    if (frames.length !== 5) throw new Error(`photo wall: expected 5 frames, found ${frames.length}`);
    await save((await joinItems(frames)).image, "photos", 420);
  }
}

for (const [file, name] of [["p1-room.png", "room-day"], ["p2-room-night.png", "room-night"]]) {
  const out = path.join(OUT, `${name}.webp`);
  await sharp(path.join(SRC, file)).resize({ width: 1200 }).webp({ quality: 74, effort: 6 }).toFile(out);
  total += statSync(out).size;
}

const sorted = Object.fromEntries(Object.entries(ratio).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(MANIFEST, `// Made by scripts/art/build-place.mjs: width ÷ height of every Our place picture. Don't edit.\nexport const RATIO: Record<string, number> = ${JSON.stringify(sorted, null, 2).replace(/"([a-z][\w-]*)":/g, (m, k) => (k.includes("-") ? m : `${k}:`))};\n`);
console.log(`${readdirSync(OUT).length} files, ${(total / 1024).toFixed(0)} KB in ${OUT}`);
