"use client";

import { useEffect, useState } from "react";
import { RATIO } from "./place-art";

/**
 * Our place, painted: a Lagos sitting room seen from the front that fills up as a couple earns
 * things. Every thing is its own painted picture (scripts/art/build-place.mjs), placed in the room
 * by where it stands in the 1536 × 1024 painting. After dark (on this phone's clock) the room
 * switches to its night painting and the lamp glows. Things earned since this phone last looked
 * drop in.
 */
const W = 1536;
const H = 1024;

/** Where each picture goes: centre x, bottom y, width (and height, for the few that are stretched). */
type Spot = { art: string; cx: number; bottom: number; w: number; h?: number };

const SPOTS: Record<string, Spot> = {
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
};

/** Back to front. */
const ORDER = ["lights", "painting", "clock", "photo", "photo2", "gold", "board", "certificate", "curtains", "rug", "bookshelf", "trophy", "lamp", "sofa", "guitar", "table", "radio", "tv", "ludo", "plant", "cat", "fan"];

/** The plant's four sizes, as tall as they were painted next to each other. */
const PLANT = [
  { art: "plant-1", h: 200 },
  { art: "plant-2", h: 286 },
  { art: "plant-3", h: 404 },
  { art: "plant-4", h: 406 },
];

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

function useNight() {
  const [night, setNight] = useState(false);
  useEffect(() => {
    const check = () => {
      const h = new Date().getHours();
      setNight(h >= 19 || h < 6);
    };
    check();
    const t = setInterval(check, 5 * 60_000);
    return () => clearInterval(t);
  }, []);
  return night;
}

/** Things earned since this phone last saw the room, so they can drop in. */
function useFresh(roomId: string | undefined, have: string[]) {
  const [fresh, setFresh] = useState<string[]>([]);
  const key = have.join(",");
  useEffect(() => {
    if (!roomId) return;
    const storeKey = `amah:place-seen:${roomId}`;
    try {
      const raw = localStorage.getItem(storeKey);
      const now = key.split(",").filter(Boolean);
      if (raw) {
        const seen: string[] = JSON.parse(raw);
        setFresh(now.filter((id) => !seen.includes(id)));
      }
      localStorage.setItem(storeKey, JSON.stringify(now));
    } catch {
      setFresh([]);
    }
  }, [roomId, key]);
  return fresh;
}

export function PlaceScene({ have, level, roomId, className }: { have: string[]; level: number; roomId?: string; className?: string }) {
  const h = new Set(have);
  const night = useNight();
  const fresh = useFresh(roomId, have);
  const plantStage = h.has("plant_flower") ? 3 : h.has("plant_big") ? 2 : h.has("plant_mid") ? 1 : 0;

  const pieces: { id: string; spot: Spot; ratio: number; drop: boolean }[] = [];
  for (const id of ORDER) {
    if (id === "plant") {
      const p = PLANT[plantStage]!;
      const ratio = RATIO[p.art]!;
      pieces.push({ id, spot: { art: p.art, cx: 150, bottom: 944, w: p.h * ratio, h: p.h }, ratio, drop: fresh.some((f) => f.startsWith("plant")) });
      continue;
    }
    // Later things change earlier ones: cushions go on the sofa, the books fill the shelf.
    const owned = h.has(id) || (id === "sofa" && h.has("cushions")) || (id === "bookshelf" && h.has("books"));
    if (!owned) continue;
    let spot = SPOTS[id]!;
    if (id === "sofa" && h.has("cushions")) spot = { ...spot, art: "sofa-cushions" };
    if (id === "bookshelf" && h.has("books")) spot = { ...spot, art: "shelf-full" };
    const drop = fresh.includes(id) || (id === "sofa" && fresh.includes("cushions")) || (id === "bookshelf" && fresh.includes("books"));
    pieces.push({ id, spot, ratio: RATIO[spot.art]!, drop });
  }

  const cert = h.has("certificate") ? SPOTS.certificate! : null;
  const certH = cert ? cert.w / RATIO.certificate! : 0;

  return (
    <div
      className={`place-scene relative isolate overflow-hidden ${className ?? ""}`}
      style={{ aspectRatio: `${W} / ${H}`, containerType: "inline-size" }}
      role="img"
      aria-label={`Your place${night ? " at night" : ""}, with ${have.length} things in it`}
      data-night={night ? "1" : undefined}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={night ? "/place/room-night.webp" : "/place/room-day.webp"} alt="" className="absolute inset-0 h-full w-full" draggable={false} />
      {pieces.map(({ id, spot, ratio, drop }, i) => {
        const hgt = spot.h ?? spot.w / ratio;
        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={id}
            src={`/place/${spot.art}.webp`}
            alt=""
            draggable={false}
            className={`place-thing absolute ${drop ? "place-drop" : ""}`}
            style={{ left: pct(spot.cx - spot.w / 2, W), top: pct(spot.bottom - hgt, H), width: pct(spot.w, W), height: pct(hgt, H), animationDelay: drop ? `${0.25 + (i % 6) * 0.12}s` : undefined }}
          />
        );
      })}
      {night ? <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(#2a2f6b, #3b2f5c)", mixBlendMode: "multiply", opacity: 0.68 }} /> : null}
      {night && h.has("lamp") ? (
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-full mix-blend-screen"
          style={{ left: pct(SPOTS.lamp!.cx - 340, W), top: pct(260, H), width: pct(680, W), height: pct(560, H), background: "radial-gradient(closest-side, rgba(255,214,120,.55), rgba(255,190,90,.2) 60%, transparent)" }}
        />
      ) : null}
      {cert ? (
        <span
          className="pointer-events-none absolute flex items-center justify-center text-center display font-bold leading-none text-[#f4dc8c]"
          style={{ left: pct(cert.cx - cert.w / 2, W), top: pct(cert.bottom - certH, H), width: pct(cert.w, W), height: pct(certH, H), fontSize: "2.3cqw" }}
        >
          Level {level}
        </span>
      ) : null}
      <style>{`
        .place-drop { animation: place-drop .7s cubic-bezier(.3,1.4,.5,1) both; }
        @keyframes place-drop { from { opacity: 0; transform: translateY(-18%) scale(.96); } to { opacity: 1; transform: none; } }
        @media (prefers-reduced-motion: reduce) { .place-drop { animation: none; } }
      `}</style>
    </div>
  );
}
