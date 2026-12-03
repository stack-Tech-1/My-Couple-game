"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon, type IconName } from "@/design/icons";
import { useToasts } from "@/design/toast";
import { cn } from "@/lib/cn";
import { badgesOf, levelOf, xpOf, type Stats } from "@/lib/progress/model";
import { SharePoster } from "./SharePoster";

const SEEN_KEY = (roomId: string) => `amah:badges-seen:${roomId}`;

/** Level, couple streak and badges: the "us" scoreboard, as opposed to the head to head. */
export function UsPanel({ roomId, stats }: { roomId: string; stats: Stats }) {
  const xp = xpOf(stats);
  const lvl = levelOf(xp);
  const badges = useMemo(() => badgesOf(stats), [stats]);
  const earned = badges.filter((b) => b.earned);
  // The three locked badges you're closest to.
  const next = badges
    .filter((b) => !b.earned)
    .sort((a, b) => b.value / b.target - a.value / a.target)
    .slice(0, 3);
  const [all, setAll] = useState(false);

  // Celebrate badges earned since this device last looked (per-device convenience: localStorage).
  useEffect(() => {
    let seen: string[] | null = null;
    try {
      const raw = localStorage.getItem(SEEN_KEY(roomId));
      seen = raw ? (JSON.parse(raw) as string[]) : null;
      localStorage.setItem(SEEN_KEY(roomId), JSON.stringify(earned.map((b) => b.id)));
    } catch {
      return;
    }
    // First visit on this device: record silently rather than announcing every old badge.
    if (!seen) return;
    for (const b of earned.filter((x) => !seen!.includes(x.id))) {
      useToasts.getState().push({ tone: "success", icon: "trophy", title: `New badge: ${b.name}`, body: b.description, duration: 7000 });
    }
  }, [roomId, earned]);

  const shown = all ? badges : [...earned, ...next];

  return (
    <section aria-labelledby="us-h" className="cut bg-plum p-5 text-[#fff8f0]">
      <div className="flex items-center gap-4">
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full border-4 border-marigold bg-[#451f41]">
          <span className="display text-[1.8rem] leading-none text-marigold">{lvl.level}</span>
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="us-h" className="text-[0.75rem] font-extrabold text-[#e8c6e2]">
            Us <span aria-hidden>·</span> Level {lvl.level}
          </h2>
          <p className="display text-[1.6rem] leading-tight">{lvl.name}</p>
          <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[#451f41]" role="meter" aria-label={`Progress to level ${lvl.level + 1}`} aria-valuemin={lvl.floor} aria-valuemax={lvl.next} aria-valuenow={xp}>
            <div className="h-full rounded-full bg-marigold transition-[width] duration-700" style={{ width: `${Math.max(3, lvl.progress * 100)}%` }} />
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-center" title={`Best streak: ${stats.best_streak} days`}>
          <Icon name="flame" size={22} className={stats.streak ? "text-marigold" : "text-[#b994b2]"} />
          <span className="text-[0.82rem] font-extrabold">{stats.streak} {stats.streak === 1 ? "day" : "days"}</span>
          <span className="sr-only">in a row together. Best streak {stats.best_streak} days.</span>
        </div>
      </div>
      <p className="mt-2 text-[0.8rem] text-[#e8c6e2]">
        {xp.toLocaleString()} / {lvl.next.toLocaleString()} XP to level {lvl.level + 1}. Play, answer the Daily Question and show up together to level up.
      </p>

      <ul className="mt-4 grid grid-cols-3 gap-2" aria-label="Badges">
        {shown.map((b) => (
          <li key={b.id} className="flex flex-col items-center rounded-[14px] bg-[#451f41] px-1.5 pb-2.5 pt-1.5 text-center" title={b.description}>
            <Medal icon={MEDAL_ICON[b.id] ?? "star"} on={b.earned} />
            <p className={cn("mt-0.5 text-[0.76rem] font-bold leading-tight", !b.earned && "text-[#d9bcd4]")}>{b.name}</p>
            {b.earned ? (
              <p className="sr-only">{b.description}</p>
            ) : (
              <>
                <p className="mt-0.5 text-[0.66rem] leading-snug text-[#cfaecb]">{b.description}</p>
                <div className="mt-1.5 flex w-full items-center gap-1.5 px-1">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#2e1430]">
                    <div className="h-full rounded-full bg-marigold" style={{ width: `${(b.value / b.target) * 100}%` }} />
                  </div>
                  <span className="text-[0.62rem] tabular-nums text-[#e8c6e2]">
                    {b.value}/{b.target}
                  </span>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={() => setAll((v) => !v)} className="text-[0.85rem] font-semibold text-[#f1d9ec] underline underline-offset-2 hover:text-white">
          {all ? "Show less" : `All badges (${earned.length} of ${badges.length})`}
        </button>
        <SharePoster roomId={roomId} label="Share our level" />
      </div>
    </section>
  );
}

/** Which picture each badge's medal carries. */
const MEDAL_ICON: Record<string, IconName> = {
  first_game: "dice",
  games_25: "cards",
  games_100: "trophy",
  explorers: "search",
  dream_team: "heart",
  whot_champ: "cards",
  streak_7: "flame",
  streak_30: "flame",
  streak_100: "flame",
  daily_10: "chat",
  daily_50: "chat",
  words_10: "puzzle",
  letters_5: "envelope",
  memories_10: "camera",
  bucket_5: "flag",
  voice_10: "soundOn",
  chatter_500: "chat",
  nudges_50: "heart",
};

/** A medal on a ribbon: gold once earned, grey and locked until then. */
function Medal({ icon, on }: { icon: IconName; on: boolean }) {
  return (
    <span className="relative block h-[58px] w-[48px]" aria-hidden>
      <svg viewBox="0 0 48 58" className="absolute inset-0 h-full w-full">
        <path d="M14 0 L24 20 L34 0" fill="none" stroke={on ? "#d23a50" : "#8c6a87"} strokeWidth="7" />
        <circle cx="24" cy="36" r="19" fill={on ? "#f0a928" : "#7a5576"} stroke={on ? "#8a5a06" : "#5e3d5a"} strokeWidth="3" />
        <circle cx="24" cy="36" r="13.5" fill="none" stroke={on ? "#fff3cf" : "#9c7897"} strokeWidth="1.8" strokeDasharray="3 3" />
      </svg>
      <span className={cn("absolute left-1/2 top-[36px] -translate-x-1/2 -translate-y-1/2", on ? "text-[#5b3a06]" : "text-[#d9bcd4]")}>
        <Icon name={on ? icon : "lock"} size={16} />
      </span>
    </span>
  );
}
