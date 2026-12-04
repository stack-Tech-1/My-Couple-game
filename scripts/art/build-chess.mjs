/**
 * Builds the painted chess set from the AI-made art in "game images/":
 *   chess_Board.jfif         the board (green and cream, gold lines, a patterned border)
 *   chess_Piecses 02.jfif    the cream set: king, queen, rook, bishop, knight, pawn, left to right
 *   chess_newwineset.jfif    the wine set, the same shapes
 *
 *   node scripts/art/build-chess.mjs
 *
 * Out: public/games/chess/board.webp (cropped to the border's outer edge, so the 8×8 grid sits
 * at a fixed inset), public/games/chess/<w|b><k|q|r|b|n|p>.webp, and src/games/chess/art.ts
 * (each piece's height next to the king's). The wine pieces get a soft cream rim, so they stand out
 * on the dark green squares; the cream ones get the same transparent margin, so both sets match.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { cutSheet } from "./cutout.mjs";

const OUT = "public/games/chess";
const MANIFEST = "src/games/chess/art.ts";
mkdirSync(OUT, { recursive: true });

// The board: measured on the 2048 px picture. Border from 166 to 1882; the grid from 232 to 1816.
const CROP = { left: 166, top: 166, width: 1716, height: 1716 };
const GRID = { inset: (232 - 166) / 1716, size: (1816 - 232) / 1716 };
await sharp("game images/chess_Board.jfif").extract(CROP).resize({ width: 1200 }).webp({ quality: 84, effort: 6 }).toFile(`${OUT}/board.webp`);

const NAMES = ["k", "q", "r", "b", "n", "p"];
const KING_H = 240; // pixels, after resizing; every piece keeps its size next to the king
const PAD = 8;
const heights = {};
for (const [file, side] of [["game images/chess_Piecses 02.jfif", "w"], ["game images/chess_newwineset.jfif", "b"]]) {
  const pieces = (await cutSheet(file, { minArea: 3000 })).sort((a, b) => a.x - b.x);
  if (pieces.length !== 6) throw new Error(`${file}: expected 6 pieces, found ${pieces.length}`);
  const k = KING_H / pieces[0].h;
  for (const [i, p] of pieces.entries()) {
    const w = Math.round(p.w * k), h = Math.round(p.h * k);
    const body = await p.image.clone().resize({ width: w, height: h }).png().toBuffer();
    const canvas = { width: w + 2 * PAD, height: h + 2 * PAD, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } };
    let layers = [{ input: body, left: PAD, top: PAD }];
    if (side === "b") {
      // The rim: the piece's own shape, blurred and lightened, under it.
      const alpha = await sharp(body).extend({ top: PAD, bottom: PAD, left: PAD, right: PAD, background: { r: 0, g: 0, b: 0, alpha: 0 } }).extractChannel(3).blur(2.6).linear(2.2, 0).toBuffer();
      const glow = await sharp({ create: { width: canvas.width, height: canvas.height, channels: 3, background: "#fbe9c4" } }).joinChannel(alpha).png().toBuffer();
      layers = [{ input: glow, left: 0, top: 0 }, ...layers];
    }
    await sharp({ create: canvas }).composite(layers).webp({ quality: 88, alphaQuality: 92, effort: 6 }).toFile(`${OUT}/${side}${NAMES[i]}.webp`);
    if (side === "w") heights[NAMES[i]] = Math.round(((h + 2 * PAD) / (KING_H + 2 * PAD)) * 1000) / 1000;
  }
}
writeFileSync(
  MANIFEST,
  `// Made by scripts/art/build-chess.mjs. Don't edit.\n/** Where the 8×8 grid sits on board.webp, as fractions of its width. */\nexport const CHESS_GRID = { inset: ${GRID.inset.toFixed(4)}, size: ${GRID.size.toFixed(4)} };\n/** Each piece's height next to the king's (the pictures include a small margin for the rim). */\nexport const PIECE_HEIGHT: Record<string, number> = ${JSON.stringify(heights)};\n`,
);
console.log("chess set built", heights);

// The game card's picture (public/games/boards/chess.webp): the real set mid-opening, black's last
// move highlighted, cropped 4:3 like the other board pictures. build-boards.mjs photographs the
// sandbox, which only ever shows the starting position, so run this after it.
const FEN = "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R";
const BOARD_W = 1200, X0 = GRID.inset * BOARD_W, SQ = (GRID.size * BOARD_W) / 8;
const layers = [];
for (const [f, r] of [[5, 0], [2, 3]]) layers.push({ input: Buffer.from(`<svg width="${Math.round(SQ)}" height="${Math.round(SQ)}"><rect width="100%" height="100%" fill="#f6d26a" opacity=".42"/></svg>`), left: Math.round(X0 + f * SQ), top: Math.round(X0 + r * SQ) });
const KING_SHOWN = SQ * 0.9;
for (const [r, row] of FEN.split("/").entries()) {
  let f = 0;
  for (const ch of row) {
    if (/\d/.test(ch)) {
      f += Number(ch);
      continue;
    }
    const code = `${ch === ch.toUpperCase() ? "w" : "b"}${ch.toLowerCase()}`;
    const h = Math.round(KING_SHOWN * heights[ch.toLowerCase()]);
    const buf = await sharp(`${OUT}/${code}.webp`).resize({ height: h }).png().toBuffer();
    const { width: w } = await sharp(buf).metadata();
    layers.push({ input: buf, left: Math.round(X0 + f * SQ + SQ / 2 - w / 2), top: Math.round(X0 + (r + 1) * SQ - SQ * 0.03 - h) });
    f++;
  }
}
const full = await sharp(`${OUT}/board.webp`).composite(layers).png().toBuffer();
await sharp(full).extract({ left: 0, top: Math.round(BOARD_W * 0.2), width: BOARD_W, height: Math.round(BOARD_W * 0.75) }).resize({ width: 480, height: 360 }).webp({ quality: 84 }).toFile("public/games/boards/chess.webp");
console.log("chess card picture drawn");
