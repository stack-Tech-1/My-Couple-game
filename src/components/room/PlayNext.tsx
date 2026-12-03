"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Icon } from "@/design/icons";
import { useRoom } from "@/lib/realtime/RoomProvider";
import { CATEGORIES, GAMES } from "@/games/catalog";
import { GameArt } from "@/games/GameArt";
import { useGameFlags } from "@/lib/games/FlagsProvider";
import { lookFor } from "@/games/look";
import { AdireFill } from "@/design/adire";
import { pictureFor } from "@/games/picture";

/** A featured pick that rotates daily, so the dashboard always suggests something. */
export function PlayNext() {
  const { bundle } = useRoom();
  const { isOff } = useGameFlags();
  const game = useMemo(() => {
    const all = GAMES.filter((g) => g.category !== "spicy" && g.scored);
    const on = all.filter((g) => !isOff(g.id));
    const pool = on.length ? on : all;
    const day = Math.floor(Date.now() / 86_400_000);
    return pool[day % pool.length]!;
  }, [isOff]);
  const cat = CATEGORIES[game.category];
  const look = lookFor(game.id, game.category);

  const picture = pictureFor(game.id);

  return (
    <section aria-labelledby="playnext" className="cut relative overflow-hidden bg-hibiscus text-[#fff8f0]">
      {picture ? (
        <div className="relative h-[190px] overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={picture} alt="" className="absolute inset-0 h-full w-full object-cover" />
          <span aria-hidden className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-hibiscus to-transparent" />
        </div>
      ) : (
        <div className="relative flex h-[190px] items-center justify-center overflow-hidden" style={{ color: "#1c1416", ["--bg-raised" as string]: "#fbf7f1" }}>
          <AdireFill motif={look.motif} bg={look.bg} ink={look.ink} />
          <GameArt id={game.id} accent={look.accent} className="relative h-32 w-auto" />
          <span aria-hidden className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-hibiscus to-transparent" />
        </div>
      )}
      <p id="playnext" className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-[#1c1416] px-2.5 py-1 text-[0.74rem] font-extrabold text-[#fff8f0]">
        Tonight&apos;s pick · {cat.label} · <Icon name="clock" size={12} /> {game.estimatedMinutes} min
      </p>
      <div className="flex items-end justify-between gap-4 px-5 pb-5 pt-1">
        <div className="min-w-0">
          <h3 className="display text-[2.1rem] leading-none">{game.name}</h3>
          <p className="mt-1.5 text-[0.92rem] font-semibold text-[#ffe0e4]">{game.tagline}</p>
        </div>
        <Link prefetch={false}
          href={`/room/${bundle.room.id}/games/${game.id}`}
          aria-label={`Play ${game.name}`}
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#fff8f0] text-hibiscus transition-transform hover:scale-105"
        >
          <Icon name="arrowRight" size={24} />
        </Link>
      </div>
    </section>
  );
}
