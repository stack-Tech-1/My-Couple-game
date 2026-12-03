"use client";

import { useEffect, useState } from "react";
import { ROOM_H, ROOM_W, SPOTS, certificateBox, placeLayers } from "./place-layout";

/**
 * Our place, painted: a Lagos sitting room seen from the front that fills up as a couple earns
 * things. Every thing is its own painted picture (scripts/art/build-place.mjs), placed in the room
 * by where it stands in the 1536 × 1024 painting. After dark (on this phone's clock) the room
 * switches to its night painting and the lamp glows. Things earned since this phone last looked
 * drop in.
 */
const W = ROOM_W;
const H = ROOM_H;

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
  const night = useNight();
  const fresh = useFresh(roomId, have);
  const isFresh = (id: string) => (id === "plant" ? fresh.some((f) => f.startsWith("plant")) : fresh.includes(id) || (id === "sofa" && fresh.includes("cushions")) || (id === "bookshelf" && fresh.includes("books")));
  const pieces = placeLayers(have).map((l) => ({ ...l, drop: isFresh(l.id) }));
  const cert = certificateBox(have);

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
      {pieces.map(({ id, art, x, y, w, h: hgt, drop }, i) => {
        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={id}
            src={`/place/${art}.webp`}
            alt=""
            draggable={false}
            className={`place-thing absolute ${drop ? "place-drop" : ""}`}
            style={{ left: pct(x, W), top: pct(y, H), width: pct(w, W), height: pct(hgt, H), animationDelay: drop ? `${0.25 + (i % 6) * 0.12}s` : undefined }}
          />
        );
      })}
      {night ? <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(#2a2f6b, #3b2f5c)", mixBlendMode: "multiply", opacity: 0.68 }} /> : null}
      {night && have.includes("lamp") ? (
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-full mix-blend-screen"
          style={{ left: pct(SPOTS.lamp!.cx - 340, W), top: pct(260, H), width: pct(680, W), height: pct(560, H), background: "radial-gradient(closest-side, rgba(255,214,120,.55), rgba(255,190,90,.2) 60%, transparent)" }}
        />
      ) : null}
      {cert ? (
        <span
          className="pointer-events-none absolute flex items-center justify-center text-center display font-bold leading-none text-[#f4dc8c]"
          style={{ left: pct(cert.x, W), top: pct(cert.y, H), width: pct(cert.w, W), height: pct(cert.h, H), fontSize: "2.3cqw" }}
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
