"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/design/Button";
import { toast } from "@/design/toast";
import { cn } from "@/lib/cn";
import { GAMES, isFriendGame } from "@/games/catalog";
import { refreshWhenFree } from "@/lib/realtime/actionsInFlight";
import { useRoom } from "@/lib/realtime/RoomProvider";
import { beginKnockout, cancelDuel, joinDuel, joinKnockout, newDuel, newKnockout, playKnockoutMatch, signBirthdayCard } from "@/lib/friends/extras-actions";
import { AWARD_INFO, type Extras } from "@/lib/friends/extras-types";
import { myMatch } from "@/lib/friends/knockout";
import { SharePoster } from "@/components/room/SharePoster";

const EVENT = "gang:changed";
const input = "h-11 rounded-[var(--radius)] border-[1.5px] border-line bg-bg px-3 text-[0.95rem] focus:border-line-strong focus:outline-none";
const TWO_PLAYER = GAMES.filter((g) => isFriendGame(g.id) && (g.minPlayers ?? 2) <= 2);

function Art({ src, size = 56 }: { src: string; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" width={size} height={size} className="shrink-0 object-contain drop-shadow-[0_4px_4px_rgba(0,0,0,.25)]" style={{ width: size, height: size }} />;
}

function useAct() {
  const router = useRouter();
  const { send } = useRoom();
  const [pending, start] = useTransition();
  const run = <T,>(fn: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>, onOk?: (data: T) => void) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error);
      send(EVENT, {});
      onOk?.(res.data);
      refreshWhenFree(() => router.refresh());
    });
  return { pending, run };
}

/**
 * The rest of a friend room's extras: last month's awards, the knockout, gang vs gang, the double
 * date scoreboard and the birthday card. Each shows only when there's something to show.
 */
export function GangExtras({ extras }: { extras: Extras }) {
  const { bundle } = useRoom();
  const router = useRouter();
  const act = useAct();
  const roomId = bundle.room.id;
  const me = bundle.me.profile.id;
  const nameOf = (id: string) => (id === me ? "You" : (bundle.members.find((m) => m.profile.id === id)?.profile.display_name ?? "Someone"));
  const [koGame, setKoGame] = useState(TWO_PLAYER[0]?.id ?? "");
  const [koOpen, setKoOpen] = useState(false);
  const [duelCode, setDuelCode] = useState("");
  const [duelOpen, setDuelOpen] = useState(false);
  const [wish, setWish] = useState("");
  const { awards, knockout: ko, duel, birthday, doubleDate } = extras;
  const myKo = ko?.started && !ko.champion ? myMatch({ rounds: ko.rounds, champion: null }, me) : null;

  const signCard = (e: FormEvent) => {
    e.preventDefault();
    if (birthday?.kind !== "sign") return;
    act.run(() => signBirthdayCard(roomId, birthday.forUser, wish), () => setWish(""));
  };

  return (
    <div className="flex flex-col gap-6">
      {birthday?.kind === "mine" ? (
        <section aria-labelledby="bday-h" className="cloth p-5">
          <div className="flex items-center gap-4">
            <Art src="/together/birthday-card.webp" size={64} />
            <h2 id="bday-h" className="display text-[1.5rem] leading-tight">
              Happy birthday! Your friends signed a card.
            </h2>
          </div>
          <ul className="mt-4 flex flex-col gap-3">
            {birthday.messages.map((m) => (
              <li key={m.by} className="rounded-[12px] bg-sunk px-4 py-3">
                <p>{m.message}</p>
                <p className="mt-1 text-[0.82rem] font-semibold text-muted">{nameOf(m.by)}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : birthday?.kind === "sign" ? (
        <section aria-labelledby="bday-h" className="cloth p-5">
          <div className="flex items-center gap-4">
            <Art src="/together/birthday-card.webp" />
            <div className="min-w-0">
              <h2 id="bday-h" className="font-semibold">
                {birthday.name}&apos;s birthday is {birthday.when === "soon" ? "coming up" : birthday.when}
              </h2>
              <p className="text-[0.88rem] text-muted">
                {birthday.count} {birthday.count === 1 ? "person has" : "people have"} signed the card. {birthday.name} reads it on the day.
              </p>
            </div>
          </div>
          {birthday.signed ? (
            <p className="mt-3 text-[0.9rem] font-semibold">You&apos;ve signed it.</p>
          ) : (
            <form onSubmit={signCard} className="mt-3 flex flex-wrap gap-2">
              <label htmlFor="bday-wish" className="sr-only">
                Your message
              </label>
              <input id="bday-wish" value={wish} onChange={(e) => setWish(e.target.value)} maxLength={280} placeholder="Happy birthday! Have the best day." className={cn(input, "min-w-[10rem] flex-1")} required />
              <Button type="submit" size="sm" loading={act.pending} className="h-11">
                Sign the card
              </Button>
            </form>
          )}
        </section>
      ) : null}

      {awards ? (
        <section aria-labelledby="awards-h" className="cloth p-5">
          <h2 id="awards-h" className="eyebrow text-muted">
            The {awards.month} awards
          </h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {awards.items.map((a) => (
              <li key={a.id} className="flex items-center gap-3">
                <Art src={AWARD_INFO[a.id].art} size={52} />
                <span className="min-w-0">
                  <span className="block text-[0.8rem] font-semibold text-muted">{AWARD_INFO[a.id].name}</span>
                  <span className="block truncate font-semibold">{nameOf(a.who)}</span>
                  <span className="block text-[0.82rem] text-muted">{AWARD_INFO[a.id].say(a.value)}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex justify-end">
            <SharePoster roomId={roomId} label="Share the awards" />
          </div>
        </section>
      ) : null}

      {doubleDate ? (
        <section aria-labelledby="dd-h" className="cloth p-5">
          <h2 id="dd-h" className="eyebrow text-muted">
            Double date
          </h2>
          <div className="mt-3 flex items-center justify-between gap-3">
            {doubleDate.teams.map((t, i) => (
              <div key={t.ids.join()} className={cn("min-w-0 flex-1", i === 1 && "text-right")}>
                <p className="truncate font-semibold">{t.ids.map(nameOf).join(" & ")}</p>
                <p className="display text-[2rem] leading-none tabular-nums">{t.wins}</p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[0.82rem] text-muted">Every win counts for your couple.</p>
        </section>
      ) : null}

      {/* The knockout */}
      <section aria-labelledby="ko-h" className="cloth p-5">
        <div className="flex items-center gap-4">
          <Art src="/together/trophy.webp" />
          <div className="min-w-0">
            <h2 id="ko-h" className="font-semibold">
              {ko?.champion ? `${nameOf(ko.champion)} won the ${GAMES.find((g) => g.id === ko.gameId)?.name ?? ""} knockout` : ko ? `${GAMES.find((g) => g.id === ko.gameId)?.name ?? "The"} knockout` : "Friday knockout"}
            </h2>
            <p className="text-[0.88rem] text-muted">
              {ko?.champion ? "Champion for the week." : ko?.started ? `Round ${ko.rounds.length}. Win your match to go through.` : ko ? `${ko.players.length} in so far: ${ko.players.map(nameOf).join(", ")}` : "A knockout for 3 to 8 of you. The winner is champion for the week."}
            </p>
          </div>
        </div>
        {ko?.started && !ko.champion ? (
          <ol className="mt-4 flex flex-col gap-1.5 text-[0.9rem]">
            {ko.rounds.at(-1)!.map((m, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className={cn("font-semibold", m.winner === m.a && "text-accent-ink")}>{nameOf(m.a)}</span>
                <span className="text-muted">{m.b ? "vs" : "goes through"}</span>
                {m.b ? <span className={cn("font-semibold", m.winner === m.b && "text-accent-ink")}>{nameOf(m.b)}</span> : null}
                {m.winner && m.b ? <span className="text-muted">· {nameOf(m.winner)} won</span> : null}
              </li>
            ))}
          </ol>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {myKo ? (
            <Button loading={act.pending} onClick={() => act.run(() => playKnockoutMatch(roomId, ko!.id), (d) => router.push(d.url))}>
              Play your match
            </Button>
          ) : ko && !ko.started ? (
            <>
              {!ko.players.includes(me) ? (
                <Button loading={act.pending} onClick={() => act.run(() => joinKnockout(roomId, ko.id))}>
                  Join
                </Button>
              ) : null}
              {ko.createdBy === me ? (
                <Button variant="outline" disabled={ko.players.length < 3} loading={act.pending} onClick={() => act.run(() => beginKnockout(roomId, ko.id))}>
                  Begin ({ko.players.length} in)
                </Button>
              ) : null}
            </>
          ) : !ko || ko.champion ? (
            koOpen ? (
              <>
                <label htmlFor="ko-game" className="sr-only">
                  Which game
                </label>
                <select id="ko-game" value={koGame} onChange={(e) => setKoGame(e.target.value)} className={cn(input, "min-w-[9rem] flex-1")}>
                  {TWO_PLAYER.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <Button loading={act.pending} onClick={() => act.run(() => newKnockout(roomId, koGame), () => setKoOpen(false))}>
                  Start it
                </Button>
              </>
            ) : (
              <Button variant="outline" onClick={() => setKoOpen(true)}>
                Start a knockout
              </Button>
            )
          ) : null}
        </div>
      </section>

      {/* Gang vs gang */}
      <section aria-labelledby="duel-h" className="cloth p-5">
        <div className="flex items-center gap-4">
          <Art src="/together/gang-vs-gang.webp" />
          <div className="min-w-0">
            <h2 id="duel-h" className="font-semibold">
              Gang vs gang
            </h2>
            <p className="text-[0.88rem] text-muted">A week of games against another friend room. The gang that finishes the most games wins.</p>
          </div>
        </div>
        {duel && !duel.pending && duel.theirs ? (
          <div className="mt-4">
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{duel.mine.name}</p>
                <p className="display text-[2rem] leading-none tabular-nums">{duel.mine.score}</p>
              </div>
              <div className="min-w-0 text-right">
                <p className="truncate font-semibold">{duel.theirs.name}</p>
                <p className="display text-[2rem] leading-none tabular-nums">{duel.theirs.score}</p>
              </div>
            </div>
            <p className="mt-2 text-[0.85rem] text-muted" suppressHydrationWarning>
              {duel.over
                ? duel.mine.score === duel.theirs.score
                  ? "It finished level."
                  : duel.mine.score > duel.theirs.score
                    ? "Your gang won the week."
                    : `${duel.theirs.name} won the week.`
                : `Ends ${new Date(duel.endsAt!).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}.`}
            </p>
          </div>
        ) : duel?.pending && duel.code ? (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <p className="text-[0.9rem]">
              Send this code to another gang: <span className="select-all rounded-[8px] bg-sunk px-2 py-1 font-mono text-[1.05rem] font-bold tracking-widest">{duel.code}</span>
            </p>
            <button type="button" onClick={() => act.run(() => cancelDuel(roomId, duel.id))} className="text-[0.85rem] font-semibold text-muted underline underline-offset-2">
              Cancel
            </button>
          </div>
        ) : duelOpen ? (
          <div className="mt-4 flex flex-col gap-3">
            <Button variant="outline" loading={act.pending} onClick={() => act.run(() => newDuel(roomId), () => setDuelOpen(false))}>
              Get a code to send
            </Button>
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                act.run(() => joinDuel(roomId, duelCode), () => setDuelCode(""));
              }}
            >
              <label htmlFor="duel-code" className="sr-only">
                Their code
              </label>
              <input id="duel-code" value={duelCode} onChange={(e) => setDuelCode(e.target.value)} maxLength={12} placeholder="Got a code? Enter it" className={cn(input, "min-w-[10rem] flex-1 uppercase")} />
              <Button type="submit" size="sm" loading={act.pending} className="h-11" disabled={!duelCode.trim()}>
                Accept
              </Button>
            </form>
          </div>
        ) : (
          <div className="mt-4">
            <Button variant="outline" onClick={() => setDuelOpen(true)}>
              Challenge another gang
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
