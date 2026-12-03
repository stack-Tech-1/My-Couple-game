/**
 * Builds the painted game icons from the AI-made sheets in "game images/" (prompts in
 * docs/art/game-icon-prompts.md).
 *
 *   node scripts/art/build-icons.mjs
 *
 * Each sheet is cut into pieces; every piece joins the icon whose anchor (the middle of its main
 * object, measured on the sheet) is nearest, so a pencil or a key stays with its book or box.
 * Saved as WebP in public/games/icons/<game id>.webp; their shapes go into src/games/icon-art.ts.
 */
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cutSheet, joinItems } from "./cutout.mjs";

const SRC = "game images";
const OUT = "public/games/icons";
const MANIFEST = "src/games/icon-art.ts";

/** sheet → [game id, anchor x, anchor y]. */
const SHEETS = {
  "g1-icons.jfif": [["know-me-trivia", 376, 545], ["word-duel", 967, 549], ["reflex-duel", 1558, 543], ["tic-tac-toe", 2047, 545], ["box-am", 449, 1221], ["draw-guess", 1200, 1214], ["riddles", 1930, 1191]],
  "g2-icons.jfif": [["naija-trivia", 366, 518], ["pidgin-palava", 921, 514], ["dont-laugh", 1490, 521], ["emoji-guess", 2012, 518], ["split-clues", 469, 1244], ["in-sync", 1222, 1249], ["beat-the-clock", 1953, 1231]],
  "g3-icons.jfif": [["how-well", 398, 576], ["daily-question", 950, 552], ["story-chain", 1497, 552], ["love-styles", 2064, 561], ["same-page", 532, 1236], ["most-likely", 1229, 1226], ["deep-questions", 1893, 1215]],
  "g4-icons.jfif": [["love-notes", 474, 524], ["memory-lane", 1217, 502], ["date-night", 1929, 515], ["compliment-battle", 482, 1260], ["bucket-list", 1242, 1261]],
};

mkdirSync(OUT, { recursive: true });
const ratio = {};
let total = 0;
for (const [file, icons] of Object.entries(SHEETS)) {
  const pieces = await cutSheet(path.join(SRC, file), { minArea: 1500 });
  const groups = icons.map(() => []);
  for (const p of pieces) {
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    let best = 0, bestD = Infinity;
    icons.forEach(([, ax, ay], i) => {
      const d = Math.hypot(ax - cx, ay - cy);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    groups[best].push(p);
  }
  for (const [i, [id]] of icons.entries()) {
    if (!groups[i].length) throw new Error(`${file}: nothing for ${id}`);
    const one = groups[i].length === 1 ? groups[i][0] : await joinItems(groups[i]);
    const out = path.join(OUT, `${id}.webp`);
    const info = await one.image.clone().resize({ width: 320, height: 320, fit: "inside", withoutEnlargement: true }).webp({ quality: 82, alphaQuality: 88, effort: 6 }).toFile(out);
    ratio[id] = Math.round((info.width / info.height) * 1000) / 1000;
    total += statSync(out).size;
  }
}
const sorted = Object.fromEntries(Object.entries(ratio).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(MANIFEST, `// Made by scripts/art/build-icons.mjs: games with a painted icon, and each icon's width ÷ height. Don't edit.\nexport const ICON_RATIO: Record<string, number> = ${JSON.stringify(sorted, null, 2).replace(/"([a-z][\w-]*)":/g, (m, k) => (k.includes("-") ? m : `${k}:`))};\n`);
console.log(`${Object.keys(ratio).length} icons, ${(total / 1024).toFixed(0)} KB`);
