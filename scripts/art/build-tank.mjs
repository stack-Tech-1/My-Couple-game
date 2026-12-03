/**
 * Builds Tank Clash's art from the AI-made sheets in "game images/" (prompts in
 * docs/art/tank-clash-prompts.md).
 *
 *   node scripts/art/build-tank.mjs
 *
 * Sprites are cut out (cutout.mjs) and saved as WebP in public/games/tank/, at about twice the
 * size they're drawn on a phone. The ground is kept whole. The shape of every picture goes into
 * src/components/solo/games/tank-art.ts.
 */
import { mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { cutSheet } from "./cutout.mjs";

const SRC = "game images";
const OUT = "public/games/tank";
const MANIFEST = "src/components/solo/games/tank-art.ts";
const COLOURS = ["yellow", "red", "blue", "green", "purple", "cream"];

/** sheet → names in reading order, and the box to fit each in. */
const SHEETS = [
  ["t1-bodies.png", COLOURS.map((c) => `body-${c}`), 160],
  ["t2-turrets.png", COLOURS.map((c) => `turret-${c}`), 150],
  ["t3-wrecks.png", ["wreck-1", "wreck-2", "wreck-3"], 170],
  ["t4-containers.png", ["box-red", "box-blue", "box-orange", "box-green", "box-purple", "box-grey", "box-teal", "box-yellow"], 320],
  ["t5-objects.png", ["crate", "crate-broken", "barrier", "drums", "forklift", "cement", "rope", "cable", "block", "oil"], 150],
  ["t6-pickups.png", ["p-spanner", "p-bolt", "p-shells", "p-shield", "shell", "flash", "boom", "smoke"], 140],
];

mkdirSync(OUT, { recursive: true });
const ratio = {};
let total = 0;
const save = async (image, name, box, quality = 78) => {
  const out = path.join(OUT, `${name}.webp`);
  const info = await image.clone().resize({ width: box, height: box, fit: "inside", withoutEnlargement: true }).webp({ quality, alphaQuality: 84, effort: 6 }).toFile(out);
  ratio[name] = Math.round((info.width / info.height) * 1000) / 1000;
  total += statSync(out).size;
};

for (const [file, names, box] of SHEETS) {
  const items = await cutSheet(path.join(SRC, file));
  if (items.length !== names.length) throw new Error(`${file}: expected ${names.length} items, found ${items.length}`);
  for (let k = 0; k < names.length; k++) await save(items[k].image, names[k], box);
}

const whole = async (file, name, width, quality) => {
  const out = path.join(OUT, `${name}.webp`);
  const info = await sharp(path.join(SRC, file)).resize({ width }).webp({ quality, effort: 6 }).toFile(out);
  ratio[name] = Math.round((info.width / info.height) * 1000) / 1000;
  total += statSync(out).size;
};
await whole("t7-ground.png", "ground", 720, 70);
await whole("t8-hero.png", "hero", 960, 74);

const sorted = Object.fromEntries(Object.entries(ratio).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(MANIFEST, `// Made by scripts/art/build-tank.mjs: width ÷ height of every Tank Clash picture. Don't edit.\nexport const RATIO: Record<string, number> = ${JSON.stringify(sorted, null, 2).replace(/"([a-z][\w-]*)":/g, (m, k) => (k.includes("-") ? m : `${k}:`))};\n`);
console.log(`${readdirSync(OUT).length} files, ${(total / 1024).toFixed(0)} KB in ${OUT}`);
