import { RATIO as PLACE_RATIO } from "./place-art";
import { TOGETHER_RATIO } from "@/components/together-art";

/** Every piece's width ÷ height: the room's own, and the later ones (scripts/art/build-together.mjs). */
const RATIO: Record<string, number> = { ...TOGETHER_RATIO, ...PLACE_RATIO };

/**
 * Where everything in Our place goes, in pixels of the 1536 × 1024 room painting. Shared by the
 * room on screen (PlaceScene) and the Our place share poster, so both always look the same.
 */
export const ROOM_W = 1536;
export const ROOM_H = 1024;

/** Centre x, bottom y, width (and height, for the few that are stretched). */
type Spot = { art: string; cx: number; bottom: number; w: number; h?: number };

export const SPOTS: Record<string, Spot> = {
  lights: { art: "lights", cx: 760, bottom: 262, w: 980, h: 170 },
  painting: { art: "painting", cx: 345, bottom: 420, w: 130 },
  clock: { art: "clock", cx: 480, bottom: 330, w: 96 },
  photo: { art: "photo", cx: 620, bottom: 470, w: 150 },
  photo2: { art: "photos", cx: 835, bottom: 470, w: 220 },
  gold: { art: "gold", cx: 1040, bottom: 480, w: 168 },
  board: { art: "board", cx: 1180, bottom: 350, w: 150 },
  certificate: { art: "certificate", cx: 1395, bottom: 202, w: 150 },
  curtains: { art: "curtains", cx: 146, bottom: 700, w: 318, h: 664 },
  rug: { art: "rug", cx: 770, bottom: 990, w: 760 },
  bookshelf: { art: "shelf", cx: 385, bottom: 762, w: 230 },
  trophy: { art: "trophy", cx: 450, bottom: 447, w: 80 },
  lamp: { art: "lamp", cx: 1150, bottom: 812, w: 236 },
  sofa: { art: "sofa", cx: 790, bottom: 802, w: 540 },
  guitar: { art: "guitar", cx: 540, bottom: 806, w: 148 },
  table: { art: "table", cx: 790, bottom: 968, w: 380 },
  radio: { art: "radio", cx: 655, bottom: 806, w: 92 },
  tv: { art: "tv", cx: 1300, bottom: 1012, w: 360 },
  ludo: { art: "ludo", cx: 1088, bottom: 1004, w: 150 },
  cat: { art: "cat", cx: 470, bottom: 1004, w: 220 },
  fan: { art: "fan", cx: 760, bottom: 205, w: 300 },
  mugs: { art: "mugs", cx: 335, bottom: 450, w: 95 },
  letters: { art: "letters", cx: 380, bottom: 862, w: 120 },
  candles: { art: "candles", cx: 912, bottom: 834, w: 78 },
  suitcase: { art: "suitcase", cx: 1468, bottom: 762, w: 128 },
  heart_gold: { art: "heart-gold", cx: 1272, bottom: 718, w: 72 },
};

/** Back to front. */
const ORDER = ["lights", "painting", "clock", "photo", "photo2", "gold", "board", "certificate", "curtains", "rug", "bookshelf", "trophy", "mugs", "suitcase", "lamp", "sofa", "guitar", "table", "candles", "radio", "letters", "tv", "heart_gold", "ludo", "plant", "cat", "fan"];

/** The plant's four sizes, as tall as they were painted next to each other. */
const PLANT = [
  { art: "plant-1", h: 200 },
  { art: "plant-2", h: 286 },
  { art: "plant-3", h: 404 },
  { art: "plant-4", h: 406 },
];

/** One picture in the room: what it is (an earned item id, or "plant"), its art and its box. */
export type Layer = { id: string; art: string; x: number; y: number; w: number; h: number };

/**
 * Everything to draw for these earned things, back to front. Later things change earlier ones:
 * cushions go on the sofa, the books fill the shelf, the plant grows with the streak.
 */
export function placeLayers(have: readonly string[]): Layer[] {
  const h = new Set(have);
  const stage = h.has("plant_flower") ? 3 : h.has("plant_big") ? 2 : h.has("plant_mid") ? 1 : 0;
  const out: Layer[] = [];
  const add = (id: string, s: Spot) => {
    const ht = s.h ?? s.w / (RATIO[s.art] ?? 1);
    out.push({ id, art: s.art, x: s.cx - s.w / 2, y: s.bottom - ht, w: s.w, h: ht });
  };
  for (const id of ORDER) {
    if (id === "plant") {
      const p = PLANT[stage]!;
      add("plant", { art: p.art, cx: 150, bottom: 944, w: p.h * (RATIO[p.art] ?? 0.7), h: p.h });
      continue;
    }
    const owned = h.has(id) || (id === "sofa" && h.has("cushions")) || (id === "bookshelf" && h.has("books"));
    if (!owned) continue;
    let spot = SPOTS[id]!;
    if (id === "sofa" && h.has("cushions")) spot = { ...spot, art: "sofa-cushions" };
    if (id === "bookshelf" && h.has("books")) spot = { ...spot, art: "shelf-full" };
    add(id, spot);
  }
  return out;
}

/** The certificate's box (its "Level N" is written on it), when it's on the wall. */
export function certificateBox(have: readonly string[]): { x: number; y: number; w: number; h: number } | null {
  if (!have.includes("certificate")) return null;
  const s = SPOTS.certificate!;
  const h = s.w / (RATIO.certificate ?? 1.3);
  return { x: s.cx - s.w / 2, y: s.bottom - h, w: s.w, h };
}
