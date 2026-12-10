"use client";
/* eslint-disable @next/next/no-img-element -- dev-only check of the real poster drawings, not shipped */
import { useEffect, useState } from "react";
import { POSTER_STYLES, type PosterData } from "@/lib/poster/styles";
import { posterMarkup } from "@/components/poster/render";

const D: PosterData = {
  people: [{ name: "Ada", motif: "fig", hue: 12 }, { name: "Tunde", motif: "moon", hue: 210 }],
  level: { number: 6, name: "Soulmates" },
  headline: null,
  stats: [{ value: "18", label: "days in a row" }, { value: "42", label: "games together" }, { value: "9 of 18", label: "badges" }],
  rivalry: { label: "Wins", scores: [23, 19] },
  game: "Whot",
  gameId: "whot",
  place: { have: ["sofa", "photo", "curtains", "rug", "certificate", "lamp", "plant_mid", "bookshelf", "cushions", "table", "radio", "ludo", "trophy", "painting", "clock", "plant_big", "lights", "photo2", "tv"], total: 26, level: 6 },
  streak: 18,
  year: 2026,
  photo: null,
  seed: "Ada|Tunde",
};

/** Dev-only: every poster style, drawn by the real code, side by side. */
export default function Posters() {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    void Promise.all(POSTER_STYLES.map(async (s) => URL.createObjectURL(new Blob([await posterMarkup(s, D)], { type: "image/svg+xml" })))).then(setUrls);
  }, []);
  return (
    <div className="flex gap-4 bg-[#2a2622] p-5" style={{ width: 6 * 290 + 40 }}>
      <style>{"nextjs-portal{display:none}"}</style>
      {urls.map((u, i) => (
        <img key={i} src={u} alt="" width={270} height={480} className="rounded-[6px]" />
      ))}
    </div>
  );
}
