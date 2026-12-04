/**
 * Pictures of the real game boards for the game cards, taken from the dev sandbox
 * (/dev/play/<id>), so a card shows what the game really looks like inside.
 *
 *   (dev server on port 3100) node scripts/art/build-boards.mjs [id ...]
 *
 * Each board is photographed at phone width (Ada's seat), cropped to the box below (in pixels of
 * the 2× screenshot, 776 wide), and saved as public/games/boards/<id>.webp. Games that are mostly
 * words (question cards) aren't here: their cards keep the drawing. The list of games with a board
 * picture goes into src/games/boards.ts.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const OUT = "public/games/boards";
const LIST = "src/games/boards.ts";
/** id → [left, top, width, height] */
const CROPS = {
  ayo: [30, 330, 716, 400],
  // Redrawn mid-game by build-chess.mjs: run that after this.
  chess: [30, 380, 710, 532],
  "connect-four": [36, 272, 704, 528],
  draughts: [30, 300, 710, 532],
  ludo: [36, 150, 704, 528],
  "memory-match": [20, 337, 736, 552],
  "naija-landlord": [20, 152, 736, 552],
  "spell-am": [20, 215, 736, 552],
  whot: [0, 330, 776, 430],
  "this-or-that": [0, 170, 776, 582],
};

const only = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 1100 }, deviceScaleFactor: 2 });
for (const [id, [left, top, width, height]] of Object.entries(CROPS)) {
  if (only.length && !only.includes(id)) continue;
  await page.goto(`http://localhost:3100/dev/play/${id}`, { waitUntil: "networkidle", timeout: 60_000 });
  await page.addStyleTag({ content: "nextjs-portal{display:none}" });
  await page.waitForTimeout(2500);
  const shot = await page.locator("section[data-seat]").first().screenshot();
  // Keep the box inside the picture (a board can come out a little shorter than expected).
  const meta = await sharp(shot).metadata();
  const h = Math.min(height, meta.height);
  const t = Math.max(0, Math.min(top, meta.height - h));
  await sharp(shot).extract({ left, top: t, width: Math.min(width, meta.width - left), height: h }).resize({ width: 480 }).webp({ quality: 78, effort: 6 }).toFile(`${OUT}/${id}.webp`);
  console.log("saved", id);
}
await browser.close();

writeFileSync(LIST, `// Made by scripts/art/build-boards.mjs: games whose card shows a picture of the real board. Don't edit.\nexport const BOARD_PICTURES = new Set(${JSON.stringify(Object.keys(CROPS).sort())});\n`);
