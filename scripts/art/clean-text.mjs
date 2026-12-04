/**
 * Paints over writing an image tool left on a card. Only ink that sits on the paper is touched:
 * the paper is the pale area joined to the middle of the box, and ink is anything darker with
 * paper on all four sides of it, so the card's edge and border stay exactly as painted. The holes
 * are filled from the paper around them (repeated averaging of the neighbours), so the paper's own
 * shading carries on smoothly underneath.
 */
import sharp from "sharp";

/** box: { x, y, w, h } in the image's pixels, around the writing. Returns a sharp image. */
export async function paintOver(file, box, { dark = 205, grow = 2, passes = 500, reach = 28 } = {}) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width;
  const at = (x, y) => (y * W + x) * 3;
  const { x: X, y: Y, w, h } = box;
  const lumAt = (x, y) => {
    const i = at(X + x, Y + y);
    return 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
  };

  // The paper: pale pixels joined to the middle of the box.
  const paper = new Uint8Array(w * h);
  const q = [];
  const seed = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h || paper[y * w + x] || lumAt(x, y) < dark) return;
    paper[y * w + x] = 1;
    q.push(x, y);
  };
  for (let sy = 0; sy < h; sy += 4) for (let sx = 0; sx < w; sx += 4) if (Math.abs(sx - w / 2) < w / 4 && Math.abs(sy - h / 2) < h / 4) seed(sx, sy);
  while (q.length) {
    const y = q.pop();
    const x = q.pop();
    seed(x + 1, y);
    seed(x - 1, y);
    seed(x, y + 1);
    seed(x, y - 1);
  }

  // Ink: not paper, but with paper close by on all four sides.
  const hits = (x, y, dx, dy) => {
    for (let k = 1; k <= reach; k++) {
      const xx = x + dx * k, yy = y + dy * k;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) return false;
      if (paper[yy * w + xx]) return true;
    }
    return false;
  };
  let mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (!paper[y * w + x] && hits(x, y, 1, 0) && hits(x, y, -1, 0) && hits(x, y, 0, 1) && hits(x, y, 0, -1)) mask[y * w + x] = 1;
  // Grow it a little into the paper, to take the soft edges of the strokes too.
  for (let g = 0; g < grow; g++) {
    const next = mask.slice();
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (!mask[i] && paper[i] && (mask[i - 1] || mask[i + 1] || mask[i - w] || mask[i + w])) next[i] = 1;
      }
    mask = next;
  }

  // Start the holes at the average paper colour, then let the edges flow in.
  const sum = [0, 0, 0];
  let n = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (paper[y * w + x] && !mask[y * w + x]) {
        const i = at(X + x, Y + y);
        for (let c = 0; c < 3; c++) sum[c] += data[i + c];
        n++;
      }
  const avg = sum.map((s) => s / Math.max(1, n));
  const buf = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = at(X + x, Y + y), j = (y * w + x) * 3;
      for (let c = 0; c < 3; c++) buf[j + c] = mask[y * w + x] ? avg[c] : data[i + c];
    }
  for (let p = 0; p < passes; p++)
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        if (!mask[y * w + x]) continue;
        const j = (y * w + x) * 3;
        for (let c = 0; c < 3; c++) buf[j + c] = (buf[j - 3 + c] + buf[j + 3 + c] + buf[j - w * 3 + c] + buf[j + w * 3 + c]) / 4;
      }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      const i = at(X + x, Y + y), j = (y * w + x) * 3;
      for (let c = 0; c < 3; c++) data[i + c] = Math.round(buf[j + c]);
    }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } });
}
