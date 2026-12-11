"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type FormEvent } from "react";
import { Avatar } from "@/design/Avatar";
import { Button } from "@/design/Button";
import { Icon } from "@/design/icons";
import { toast } from "@/design/toast";
import { cn } from "@/lib/cn";
import { GAMES, isFriendGame } from "@/games/catalog";
import { refreshWhenFree } from "@/lib/realtime/actionsInFlight";
import { useRoom } from "@/lib/realtime/RoomProvider";
import { answerGameNight, cancelGameNight, clearLinkUp, planGameNight, setGangStatus, setLinkUp, voteGroupQuestion } from "@/lib/friends/gang-actions";
import type { GangState } from "@/lib/friends/gang-types";
import { FREE_FOR, type FreeStatus } from "@/lib/together/now-types";

const EVENT = "gang:changed";
const input = "h-11 rounded-[var(--radius)] border-[1.5px] border-line bg-bg px-3 text-[0.95rem] focus:border-line-strong focus:outline-none";
const chip = (on: boolean) => cn("rounded-full border-[1.5px] px-3 py-1.5 text-[0.85rem] font-semibold", on ? "border-fg bg-fg text-bg" : "border-line hover:border-line-strong");
const ANSWERS = [
  { a: "in", label: "I'm in" },
  { a: "maybe", label: "Maybe" },
  { a: "cant", label: "Can't" },
] as const;
const STATUS: { s: FreeStatus; label: string }[] = [
  { s: "work", label: "At work" },
  { s: "free", label: "Free now" },
  { s: "done", label: "Done for the day" },
];
const FRIEND_GAMES = GAMES.filter((g) => isFriendGame(g.id));
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Runs a gang action, then refreshes this room for everyone in it. */
function useAct() {
  const router = useRouter();
  const { send } = useRoom();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, onOk?: () => void) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error ?? "That didn't work.");
      send(EVENT, {});
      onOk?.();
      refreshWhenFree(() => router.refresh());
    });
  return { pending, run };
}

/** Someone else changed something here: pull the fresh state. */
function GangSync() {
  const router = useRouter();
  const { on } = useRoom();
  useEffect(() => on(EVENT, () => refreshWhenFree(() => router.refresh())), [on, router]);
  return null;
}

/** A friend room's "right now": who's free, the gang's streak, game night, the link-up, today's question and today's word. */
export function GangCard({ gang }: { gang: GangState }) {
  const { bundle } = useRoom();
  const act = useAct();
  const roomId = bundle.room.id;
  const me = bundle.me.profile.id;
  const person = (id: string) => bundle.members.find((m) => m.profile.id === id)?.profile;
  const nameOf = (id: string) => (id === me ? "You" : (person(id)?.display_name ?? "Someone"));
  const mine = gang.members.find((m) => m.id === me);
  const hereCount = gang.members.filter((m) => m.here).length;
  const missing = gang.members.filter((m) => !m.here);
  const [pickFree, setPickFree] = useState(false);
  const [freeFor, setFreeFor] = useState<number>(30);
  const [planning, setPlanning] = useState(false);
  const [nightAt, setNightAt] = useState("");
  const [nightGame, setNightGame] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [linkOn, setLinkOn] = useState("");
  const [linking, setLinking] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []);

  const night = gang.night;
  const nightOn = night && now !== null && Date.parse(night.at) <= now;
  const inCount = night ? Object.values(night.rsvps).filter((a) => a === "in").length : 0;
  const q = gang.question;

  const plan = (e: FormEvent) => {
    e.preventDefault();
    act.run(() => planGameNight(roomId, new Date(nightAt).toISOString(), nightGame || null), () => {
      setPlanning(false);
      setNightAt("");
      setNightGame("");
    });
  };
  const link = (e: FormEvent) => {
    e.preventDefault();
    act.run(() => setLinkUp(roomId, linkTitle, linkOn), () => {
      setLinking(false);
      setLinkTitle("");
      setLinkOn("");
    });
  };

  return (
    <section aria-labelledby="gang-h" className="cloth p-5 sm:p-6">
      <GangSync />
      <h2 id="gang-h" className="eyebrow text-muted">
        The gang, right now
      </h2>
      <p className="display mt-2 text-[1.5rem] leading-tight">
        {gang.streak >= 2 ? (
          <>
            {gang.streak} days in a row <span className="text-muted">as a gang</span>
          </>
        ) : (
          <>Show up together</>
        )}
      </p>
      <p className="mt-1 text-[0.88rem] text-muted">
        {hereCount} of {gang.members.length} here today. A day counts when {gang.need} of you show up.
        {hereCount < gang.need && missing.length ? ` Waiting on ${missing.map((m) => nameOf(m.id)).slice(0, 3).join(", ")}${missing.length > 3 ? " and others" : ""}.` : ""}
      </p>

      {/* Who's free */}
      <ul className="mt-4 flex flex-wrap gap-3">
        {gang.members.map((m) => {
          const p = person(m.id);
          return (
            <li key={m.id} className="flex min-w-0 items-center gap-2">
              <span className="relative shrink-0">
                <Avatar name={p?.display_name ?? "?"} motif={p?.avatar_key ?? "isan"} hue={p?.avatar_hue ?? 0} size={34} photo={p?.photo_url} />
                {m.status === "free" ? <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-[#1f7a4a] ring-2 ring-[var(--bg,#fff)]" title="Free now" /> : null}
              </span>
              <span className="min-w-0 text-[0.85rem]">
                <span className="block truncate font-semibold">{nameOf(m.id)}</span>
                <span className="block truncate text-muted">{m.label ?? (m.here ? "Here today" : "Not yet today")}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Your status">
        {STATUS.map(({ s, label }) => (
          <button key={s} type="button" aria-pressed={mine?.status === s} disabled={act.pending} onClick={() => (s === "free" ? setPickFree((v) => !v) : act.run(() => setGangStatus(roomId, mine?.status === s ? null : s)))} className={chip(mine?.status === s)}>
            {label}
          </button>
        ))}
      </div>
      {pickFree ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-[0.85rem] text-muted">For</span>
          {FREE_FOR.map((m) => (
            <button key={m} type="button" aria-pressed={freeFor === m} onClick={() => setFreeFor(m)} className={cn("rounded-full border-[1.5px] px-3 py-1 text-[0.85rem] font-semibold", freeFor === m ? "border-line-strong bg-sunk" : "border-line")}>
              {m === 60 ? "an hour" : `${m} min`}
            </button>
          ))}
          <Button size="sm" loading={act.pending} onClick={() => act.run(() => setGangStatus(roomId, "free", freeFor), () => setPickFree(false))}>
            Tell the gang
          </Button>
        </div>
      ) : null}

      {/* Game night */}
      <div className="mt-5 border-t border-line pt-5">
        {night ? (
          <div className="flex flex-col gap-3">
            <p className="font-semibold" suppressHydrationWarning>
              {nightOn ? "Game night is on" : `Game night: ${when(night.at)}`}
              {night.gameId ? <span className="font-normal text-muted">, {FRIEND_GAMES.find((g) => g.id === night.gameId)?.name ?? "a game"}</span> : null}
            </p>
            <p className="text-[0.85rem] text-muted">
              {inCount} in{inCount ? `: ${Object.entries(night.rsvps).filter(([, a]) => a === "in").map(([id]) => nameOf(id)).join(", ")}` : ""}
            </p>
            {nightOn ? (
              <div className="flex flex-wrap gap-2">
                <Link href={`/room/${roomId}/games${night.gameId ? `/${night.gameId}` : ""}`} className="inline-flex h-11 items-center gap-2 rounded-full bg-fg px-5 font-semibold text-bg">
                  <Icon name="dice" size={18} />
                  {inCount >= 3 ? "Start the game" : "Pick a game"}
                </Link>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Are you in?">
                {ANSWERS.map(({ a, label }) => (
                  <button key={a} type="button" aria-pressed={night.rsvps[me] === a} disabled={act.pending} onClick={() => act.run(() => answerGameNight(night.id, a))} className={chip(night.rsvps[me] === a)}>
                    {label}
                  </button>
                ))}
                {night.createdBy === me ? (
                  <button type="button" onClick={() => act.run(() => cancelGameNight(night.id))} className="text-[0.85rem] font-semibold text-muted underline underline-offset-2">
                    Call it off
                  </button>
                ) : null}
              </div>
            )}
          </div>
        ) : planning ? (
          <form onSubmit={plan} className="flex flex-wrap gap-2">
            <label htmlFor="night-at" className="sr-only">
              When
            </label>
            <input id="night-at" type="datetime-local" value={nightAt} onChange={(e) => setNightAt(e.target.value)} className={input} required />
            <label htmlFor="night-game" className="sr-only">
              Which game (optional)
            </label>
            <select id="night-game" value={nightGame} onChange={(e) => setNightGame(e.target.value)} className={cn(input, "min-w-[9rem] flex-1")}>
              <option value="">Decide on the night</option>
              {FRIEND_GAMES.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <Button type="submit" size="sm" loading={act.pending} className="h-11">
              Call it
            </Button>
          </form>
        ) : (
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/together/invitation.webp" alt="" width={56} height={56} className="h-14 w-14 shrink-0 object-contain drop-shadow-[0_4px_4px_rgba(0,0,0,.25)]" />
            <div className="min-w-0">
              <p className="text-[0.88rem] text-muted">Pick a time, and everyone says if they&apos;re in.</p>
              <Button variant="outline" size="sm" className="mt-2" onClick={() => setPlanning(true)}>
                Call a game night
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Next link-up */}
      <div className="mt-5 border-t border-line pt-4">
        {gang.meet ? (
          <div className="flex items-center gap-3">
            <span className={cn("flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-[12px] border", gang.meet.days <= 0 ? "border-accent bg-accent text-on-accent" : "border-line bg-bg")}>
              <span className="text-[1rem] font-bold leading-none tabular-nums">{Math.max(0, gang.meet.days)}</span>
              <span className="text-[0.55rem] font-semibold uppercase">{gang.meet.days === 1 ? "day" : "days"}</span>
            </span>
            <p className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{gang.meet.title}</span>
              <span className="block text-[0.8rem] text-muted">{gang.meet.days <= 0 ? "Today. Have the best time." : "Your next link-up"}</span>
            </p>
            <button type="button" onClick={() => act.run(() => clearLinkUp(roomId, gang.meet!.id))} aria-label="Remove the link-up" className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-sunk hover:text-fg">
              <Icon name="close" size={14} />
            </button>
          </div>
        ) : linking ? (
          <form onSubmit={link} className="flex flex-wrap gap-2">
            <label htmlFor="link-title" className="sr-only">
              What&apos;s the plan?
            </label>
            <input id="link-title" value={linkTitle} onChange={(e) => setLinkTitle(e.target.value)} maxLength={60} placeholder="Suya at Tolu's" className={cn(input, "min-w-[9rem] flex-1")} required />
            <label htmlFor="link-on" className="sr-only">
              Date
            </label>
            <input id="link-on" type="date" value={linkOn} onChange={(e) => setLinkOn(e.target.value)} className={input} required />
            <Button type="submit" size="sm" loading={act.pending} className="h-11">
              Save
            </Button>
          </form>
        ) : (
          <button type="button" onClick={() => setLinking(true)} className="text-[0.9rem] font-semibold underline underline-offset-2">
            Set your next link-up
          </button>
        )}
      </div>

      {/* Today's question */}
      {gang.members.length > 2 ? (
        <div className="mt-5 border-t border-line pt-5">
          <p className="text-[0.8rem] font-semibold text-muted">Today&apos;s question</p>
          <p className="display mt-1 text-[1.25rem] leading-snug">{q.prompt}</p>
          {q.revealed && q.results.length ? (
            <ol className="mt-3 flex flex-col gap-2">
              {q.results.map((r, i) => (
                <li key={r.id} className="flex items-center gap-3">
                  <span className="w-24 shrink-0 truncate text-[0.9rem] font-semibold">{nameOf(r.id)}</span>
                  <span className="h-3 flex-1 overflow-hidden rounded-full bg-sunk">
                    <span className={cn("block h-full rounded-full", i === 0 ? "bg-accent" : "bg-line-strong")} style={{ width: `${(r.votes / Math.max(1, q.voted)) * 100}%` }} />
                  </span>
                  <span className="w-6 text-right text-[0.85rem] tabular-nums">{r.votes}</span>
                </li>
              ))}
            </ol>
          ) : q.myVote ? (
            <p className="mt-2 text-[0.88rem] text-muted">
              You voted. {q.voted} of {gang.members.length} have. Everyone sees the answer at 8pm, or as soon as you&apos;ve all voted.
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Your vote">
              {gang.members.map((m) => (
                <button key={m.id} type="button" disabled={act.pending} onClick={() => act.run(() => voteGroupQuestion(roomId, m.id))} className={chip(false)}>
                  {nameOf(m.id)}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* Today's word */}
      <div className="mt-5 border-t border-line pt-4">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[0.8rem] font-semibold text-muted">Today&apos;s word</p>
          <Link href="/solo/oro" className="text-[0.85rem] font-semibold underline underline-offset-2">
            Play it
          </Link>
        </div>
        {gang.word.length ? (
          <ol className="mt-2 flex flex-col gap-1.5">
            {gang.word.map((w, i) => (
              <li key={w.id} className="flex items-center gap-3 text-[0.9rem]">
                <span className="w-5 text-right tabular-nums text-muted">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-semibold">{nameOf(w.id)}</span>
                <span className="text-muted">{w.finishedAt ? (w.solved ? `${w.guesses} ${w.guesses === 1 ? "guess" : "guesses"}` : "Missed it") : "Playing…"}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-1 text-[0.88rem] text-muted">Nobody has played it yet today. Be the first.</p>
        )}
      </div>
    </section>
  );
}
