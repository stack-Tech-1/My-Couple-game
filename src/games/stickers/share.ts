"use client";

import type { PlayerId } from "@/games/_engine/types";
import { privateUrl, starterUrl } from "@/lib/chat/media";
import type { StickerMedia } from "@/lib/chat/types";
import type { PileView } from "./logic";

/**
 * The pile as a picture to share: the question on its card, every sticker with its owner's name,
 * on the indigo cloth and green table. 1080 by 1350, like the other share posters.
 */
const W = 1080;
const H = 1350;
const TILT = [-9, 7, -4, 11, -13, 6, -7, 10];

async function load(m: StickerMedia): Promise<HTMLImageElement | null> {
  const src = m.scope === "starter" ? starterUrl(m.path) : await privateUrl(m.path);
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrap(c: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (c.measureText(next).width > width && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function round(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

export async function renderPile(pile: PileView, nameOf: (p: PlayerId) => string): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d")!;
  await document.fonts?.ready;

  // Cloth and table.
  c.fillStyle = "#1f2559";
  c.fillRect(0, 0, W, H);
  c.strokeStyle = "#2a3170";
  c.lineWidth = 6;
  for (let y = 60; y < H; y += 120) for (let x = 60; x < W; x += 120) {
    c.beginPath();
    c.arc(x, y, 26, 0, Math.PI * 2);
    c.stroke();
  }
  const g = c.createRadialGradient(W / 2, 560, 80, W / 2, 640, 560);
  g.addColorStop(0, "#2f6b4f");
  g.addColorStop(1, "#1d4634");
  c.fillStyle = g;
  c.beginPath();
  c.ellipse(W / 2, 640, 500, 540, 0, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = "rgba(201,164,92,.75)";
  c.lineWidth = 14;
  c.stroke();

  // The question card.
  c.save();
  c.translate(W / 2, 290);
  c.rotate((-2 * Math.PI) / 180);
  c.font = "600 52px Fraunces, Georgia, serif";
  const lines = wrap(c, pile.question, 600).slice(0, 4);
  const cardH = 120 + lines.length * 62;
  c.shadowColor = "rgba(0,0,0,.45)";
  c.shadowBlur = 40;
  c.shadowOffsetY = 16;
  c.fillStyle = "#fbf7f1";
  round(c, -350, -cardH / 2, 700, cardH, 30);
  c.fill();
  c.shadowColor = "transparent";
  c.fillStyle = "#22183a";
  c.textAlign = "left";
  lines.forEach((l, i) => c.fillText(l, -300, -cardH / 2 + 100 + i * 62));
  c.restore();

  // The stickers, in reveal order.
  const imgs = await Promise.all(pile.order.map((p) => load(pile.picks[p]!)));
  const n = pile.order.length;
  const size = n > 5 ? 200 : 240;
  const cols = n <= 3 ? n : Math.ceil(n / 2);
  pile.order.forEach((p, i) => {
    const row = n <= 3 ? 0 : i < cols ? 0 : 1;
    const inRow = row === 0 ? Math.min(cols, n) : n - cols;
    const col = row === 0 ? i : i - cols;
    const x = W / 2 + (col - (inRow - 1) / 2) * (size * 0.92);
    const y = 700 + row * (size * 0.95);
    c.save();
    c.translate(x, y);
    c.rotate((TILT[i % TILT.length]! * Math.PI) / 180);
    c.shadowColor = "rgba(0,0,0,.4)";
    c.shadowBlur = 30;
    c.shadowOffsetY = 12;
    c.fillStyle = "#fff";
    round(c, -size / 2, -size / 2, size, size, 30);
    c.fill();
    c.shadowColor = "transparent";
    const img = imgs[i];
    if (img) c.drawImage(img, -size / 2 + 14, -size / 2 + 14, size - 28, size - 28);
    c.font = "700 30px Manrope, Arial, sans-serif";
    const name = nameOf(p);
    const tw = c.measureText(name).width + 36;
    c.fillStyle = "#22183a";
    round(c, -tw / 2, size / 2 - 22, tw, 46, 23);
    c.fill();
    c.fillStyle = "#fff";
    c.textAlign = "center";
    c.fillText(name, 0, size / 2 + 11);
    c.restore();
  });

  // Footer.
  c.fillStyle = "#fbf7f1";
  c.textAlign = "left";
  c.font = "500 64px Fraunces, Georgia, serif";
  c.fillText("amah", 80, H - 62);
  c.textAlign = "right";
  c.font = "800 34px Manrope, Arial, sans-serif";
  c.fillText("Stickers on playamah.app", W - 80, H - 72);

  return new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), "image/png");
    } catch {
      // A sticker from a server without CORS taints the canvas; share without a picture then.
      resolve(null);
    }
  });
}
