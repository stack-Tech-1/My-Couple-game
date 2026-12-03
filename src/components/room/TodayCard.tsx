import Link from "next/link";
import { Icon } from "@/design/icons";
import { cn } from "@/lib/cn";
import type { Today } from "@/lib/engage/today";
import type { WeekDay } from "@/lib/progress/model";
import { soloGame } from "@/lib/solo/catalog";
import { SoloArt } from "@/components/solo/SoloArt";
import { GameArt } from "@/games/GameArt";
import { lookFor } from "@/games/look";
import { gameMeta } from "@/games/catalog";
import { pictureFor } from "@/games/picture";
import { TodayFaces } from "./TodayFaces";

/** Painted art for today's game: a person and a thing beside them, or one whole scene. */
const TODAY_ART: Record<string, { figure: string; side?: string } | { scene: string }> = {
  "mama-put": { figure: "/games/mama-put/cust-aunty-happy.webp", side: "/games/mama-put/f-jollof.webp" },
  "blend-am": { figure: "/games/blend/tailor-proud.webp", side: "/games/blend/fabric-2.webp" },
  "catch-am": { figure: "/games/catch/seller-toss.webp", side: "/games/catch/akara-1.webp" },
  reflex: { figure: "/games/reflex/keeper-ready.webp", side: "/games/reflex/ball.webp" },
  ajo: { figure: "/games/ajo/collector-bag.webp", side: "/games/ajo/card.webp" },
  "okada-rush": { scene: "/games/okada/hero.webp" },
  "tank-clash": { scene: "/games/tank/hero.webp" },
};

/** Waist beads on a string: how far each bead hangs, so the string sags in the middle. */
const SAG = [0, 7, 12, 14, 12, 7, 0];

const LETTER = ["M", "T", "W", "T", "F", "S", "S"];

/**
 * Today, in one place: the streak (with this week's rest day), today's game against each other,
 * today's word, the free game of the week, and a memory from this day.
 */
export function TodayCard({ roomId, today, streak, restUsed, week }: { roomId: string; today: Today; streak: number; restUsed: boolean; week: WeekDay[] | undefined }) {
  const g = soloGame(today.game.gameId)!;
  const me = today.game.scores[0];
  const others = today.game.scores.slice(1);
  const art = TODAY_ART[g.id];
  const free = today.freeGame ? gameMeta(today.freeGame.gameId) : null;
  const freePicture = today.freeGame ? pictureFor(today.freeGame.gameId) : null;
  const date = new Date(`${today.day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" });

  return (
    <section aria-labelledby="today-h" className="flex flex-col gap-3">
      <div className="cut relative flex items-end justify-between gap-3 bg-indigo px-4 pb-3.5 pt-5 text-[#fff8f0]">
        <div>
          <p className="text-[0.82rem] font-bold text-[#c9d2f2]">{date}</p>
          <h2 id="today-h" className="display text-[2.3rem] leading-none">Today</h2>
        </div>
        <TodayFaces />
      </div>

      {/* A themed week on the Nigerian calendar, with a keepsake for playing together. */}
      {today.theme ? (
        <div className="rounded-[22px] px-4 py-3.5" style={{ background: today.theme.theme.colors.bg, color: today.theme.theme.colors.ink }}>
          <div className="flex items-baseline justify-between gap-3">
            <p className="display text-[1.35rem] leading-tight">{today.theme.theme.name}</p>
            <p className="shrink-0 text-[0.72rem] font-extrabold opacity-80">THIS WEEK</p>
          </div>
          <p className="mt-0.5 text-[0.85rem] opacity-90">{today.theme.theme.blurb}</p>
          {today.theme.games >= today.theme.theme.goal ? (
            <p className="mt-2 text-[0.85rem] font-extrabold" style={{ color: today.theme.theme.colors.accent }}>
              Keepsake earned: {today.theme.theme.keepsake}
            </p>
          ) : (
            <>
              <p className="mt-2 text-[0.8rem] font-bold">
                {today.theme.games} of {today.theme.theme.goal} games together for the {today.theme.theme.keepsake} keepsake
              </p>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[rgba(255,255,255,.2)]" aria-hidden>
                <div className="h-full rounded-full" style={{ width: `${Math.round((today.theme.games / today.theme.theme.goal) * 100)}%`, background: today.theme.theme.colors.accent }} />
              </div>
            </>
          )}
        </div>
      ) : null}

      {/* The streak and this week, as waist beads on a string. */}
      {week?.length ? (
        <div className="cut relative bg-marigold px-4 pb-2 pt-3.5 text-[#3b2304]">
          <div className="flex items-center gap-3">
            <span className="relative grid h-14 w-12 shrink-0 place-items-center">
              <svg viewBox="0 0 48 56" className="absolute inset-0 h-full w-full" aria-hidden>
                <path d="M24 2 C31 14 43 18 41 34 C39 47 31 54 24 54 C17 54 9 47 7 34 C5 20 18 16 24 2Z" fill={streak ? "#d23a50" : "#b98a3a"} />
                <path d="M24 20 C28 27 35 29 33 38 C32 45 28 48 24 48 C20 48 16 45 15 38 C14 31 21 28 24 20Z" fill={streak ? "#ffd257" : "#e8c27a"} />
              </svg>
              <span className="display relative mt-3 text-[1.25rem]">{streak}</span>
            </span>
            <div className="min-w-0">
              <p className="display text-[1.3rem] leading-tight">{streak ? `${streak} day${streak === 1 ? "" : "s"} in a row` : "Start a streak today"}</p>
              <p className="text-[0.84rem] font-semibold">{restUsed ? "This week's rest day is used. Keep it going." : "One rest day a week, so a busy day won't break it."}</p>
            </div>
          </div>
          <div className="relative mt-2">
            <svg viewBox="0 0 700 40" preserveAspectRatio="none" className="absolute inset-x-0 top-[17px] h-[22px] w-full" aria-hidden>
              <path d="M0 2 Q350 54 700 2" fill="none" stroke="#5b3a12" strokeWidth="3" vectorEffect="non-scaling-stroke" />
            </svg>
            <ol className="relative grid grid-cols-7" aria-label="This week">
              {week.map((d, i) => (
                <li key={d.day} className="flex flex-col items-center" style={{ marginTop: SAG[i] }}>
                  <span
                    role="img"
                    className={cn(
                      "relative grid h-[30px] w-[30px] place-items-center rounded-full border-2 border-[#5b3a12] text-[0.62rem] font-extrabold",
                      d.status === "together" && "bg-hibiscus text-[#fff8f0]",
                      d.status === "rest" && "bg-[#1e7356] text-[#fff8f0]",
                      d.status === "today" && "border-dashed bg-[#fff6e2]",
                      d.status === "missed" && "bg-[#b98a3a]",
                      d.status === "later" && "bg-[#fff6e2] opacity-70",
                    )}
                    aria-label={`${new Date(`${d.day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long" })}: ${d.status === "together" ? "together" : d.status === "rest" ? "rest day" : d.status === "today" ? "today" : d.status === "missed" ? "missed" : "still to come"}`}
                  >
                    {d.status === "together" || d.status === "rest" ? <span aria-hidden className="absolute left-[5px] top-[4px] h-[7px] w-[7px] rounded-full bg-white/45" /> : null}
                    {d.status === "rest" ? "R" : ""}
                  </span>
                  <span className="mt-1 text-[0.68rem] font-extrabold" aria-hidden>{LETTER[i]}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      ) : null}

      {/* Today's game: the same level for everyone, one go each. */}
      <Link prefetch={false} href={me?.played ? `/solo/${g.id}` : `/solo/${g.id}?daily=1`} className="cut relative block overflow-hidden bg-lagoon text-[#fff8f0]">
        {/* eslint-disable @next/next/no-img-element */}
        {art && "scene" in art ? (
          <>
            <img src={art.scene} alt="" className="absolute inset-y-0 right-0 h-full w-[62%] object-cover" />
            <span aria-hidden className="absolute inset-0 bg-gradient-to-r from-lagoon from-[42%] to-transparent to-[75%]" />
          </>
        ) : art ? (
          <>
            {art.side ? <img src={art.side} alt="" className="absolute right-[6.5rem] top-12 h-14 w-auto drop-shadow-[0_4px_6px_rgba(0,0,0,.3)]" /> : null}
            <img src={art.figure} alt="" className="absolute -right-1 top-1 h-[7.5rem] w-auto" />
          </>
        ) : null}
        {/* eslint-enable @next/next/no-img-element */}
        <div className="relative flex gap-3 p-4">
          <div className="min-w-0 flex-1">
            <span className="cut-sm inline-block bg-[#fff8f0] px-2.5 py-1 text-[0.68rem] font-extrabold text-[#136474]">TODAY&apos;S GAME</span>
            <p className="display mt-2 text-[1.6rem] leading-tight">{g.name}</p>
            <p className={cn("text-[0.85rem] font-semibold opacity-90", art && "max-w-[11.5rem]")}>Same level for everyone today. One go each.</p>
          </div>
          {art ? null : <SoloArt id={g.id} className="-my-6 h-24 w-auto shrink-0 self-center drop-shadow-[0_8px_8px_rgba(0,0,0,.3)]" />}
        </div>
        <div className="relative grid grid-cols-2 gap-2 px-4 pb-4">
          <div className="cut-sm bg-[#fff8f0] px-3 py-2 text-[#1b1519]">
            <p className="text-[0.7rem] font-extrabold text-[#136474]">YOU</p>
            <p className="font-extrabold">{me?.score ?? (me?.played ? "Playing" : "Your turn")}</p>
          </div>
          {others.slice(0, 1).map((o) => (
            <div key={o.userId} className="cut-sm bg-[rgba(0,0,0,.18)] px-3 py-2">
              <p className="truncate text-[0.7rem] font-extrabold uppercase opacity-90">{o.name}</p>
              <p className="font-extrabold">{o.score ?? (o.played ? "Playing" : "Not yet")}</p>
            </div>
          ))}
        </div>
      </Link>

      <div className="grid grid-cols-2 gap-3">
        <Link prefetch={false} href="/solo/oro" className="cloth p-3.5">
          <p className="text-[0.7rem] font-extrabold" style={{ color: "var(--cat-personal-ink)" }}>Ọ̀RỌ̀ OF THE DAY</p>
          {/* Six rows, one for each guess: used rows filled, a solved row green. */}
          <div className="mt-2 grid grid-cols-5 gap-[3px]" aria-hidden>
            {Array.from({ length: 30 }, (_, k) => {
              const row = Math.floor(k / 5);
              const used = row < today.word.guesses;
              const won = today.word.solved && row === today.word.guesses - 1;
              return <span key={k} className={cn("h-[9px] rounded-[2px] border", won ? "border-[#1e7356] bg-[#1e7356]" : used ? "border-marigold bg-marigold" : "border-line")} />;
            })}
          </div>
          <p className="mt-1.5 font-bold leading-snug">{today.word.finished ? (today.word.solved ? `Solved in ${today.word.guesses}` : "Not this time") : today.word.started ? `${today.word.guesses} guess${today.word.guesses === 1 ? "" : "es"} so far` : "One word, six guesses"}</p>
          <p className="mt-1 text-[0.78rem] text-muted">{today.word.finished ? "A new one at midnight" : "Play it"}</p>
        </Link>
        {today.freeGame ? (
          <Link prefetch={false} href={`/room/${roomId}/games/${today.freeGame.gameId}`} className="cut relative overflow-hidden bg-plum p-3.5 text-[#fff8f0]">
            <p className="text-[0.7rem] font-extrabold text-[#f1c9ea]">FREE THIS WEEK</p>
            {freePicture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={freePicture} alt="" className="cut-sm mt-2 aspect-[16/9] w-full object-cover" />
            ) : free ? (
              <div className="cut-sm mt-2 grid aspect-[16/9] place-items-center bg-[#fbf7f1]" style={{ color: "#1c1416" }}>
                <GameArt id={free.id} accent={lookFor(free.id, free.category).accent} className="h-[80%] w-auto" />
              </div>
            ) : null}
            <p className="mt-1.5 font-bold leading-snug">{today.freeGame.name}</p>
            <p className="mt-0.5 text-[0.76rem] text-[#ead7e6]">A Plus game, open to all until Sunday</p>
          </Link>
        ) : null}
      </div>

      {today.memory ? (
        <Link prefetch={false} href={`/room/${roomId}/games/memory-lane`} className="cloth flex items-center gap-3 px-4 py-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[linear-gradient(135deg,#f4b26b,#d9521f)] text-[#fff8f0]">
            <Icon name="camera" size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold">{today.memory.when === "month" ? "A month ago today" : today.memory.years === 1 ? "A year ago today" : `${today.memory.years} years ago today`}</span>
            <span className="block truncate text-[0.82rem] text-muted">{today.memory.prompt}</span>
          </span>
          <Icon name="arrowRight" size={16} className="text-muted" />
        </Link>
      ) : null}
    </section>
  );
}
