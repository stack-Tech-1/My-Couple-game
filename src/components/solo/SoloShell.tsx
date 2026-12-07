"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/design/Button";
import { toast } from "@/design/toast";
import { playSound } from "@/lib/sound";
import type { SoundName } from "@/games/_engine/types";
import { finishRun, startRun, type FinishResult } from "@/lib/solo/actions";
import { formatScore, soloGame } from "@/lib/solo/catalog";
import { makePoster, sharePoster } from "./poster";
import { ChallengeSheet } from "./ChallengeSheet";
import { SoloTour, soloTourDue } from "./SoloTour";
import { soloTourFor } from "@/lib/solo/tours";
import { OutOfPlays, PlaysLeft } from "@/components/plus/OutOfPlays";
import { useSoloLimits } from "./SoloLimits";
import { Modal } from "@/design/Modal";
import { PosterStudio } from "@/components/poster/PosterStudio";
import { posterFromSolo, SOLO_SCENES } from "@/lib/poster/fromResult";
import { cn } from "@/lib/cn";
import { FullScreenButton, FullScreenFrame, surfaceFor, useFullScreen } from "@/components/game/FullScreen";

/** Solo games with their own full screen already (sideways, sized for it). */
const OWN_FULL_SCREEN = new Set(["mama-put", "tank-clash"]);
import { BackButton } from "@/design/BackButton";
import { ResultPop } from "@/design/ResultPop";
import { useRouter } from "next/navigation";
import { PLUS_ONLY_SOLO } from "@/lib/plus/plans";

/** What every Solo game gets from the frame. */
export type SoloApi<S> = {
  seed: string;
  /** Which version is being played: "normal", a difficulty, a career day ("day-4")… */
  mode: string;
  /** Anything else the game needs from the server, such as Mama Put's shop upgrades. */
  extras?: { owned?: readonly string[]; tutorial?: boolean; skin?: string; savings?: number };
  /** For games that hide the frame (full screen): pause and carry on from inside the game. */
  pause?: () => void;
  resume?: () => void;
  /** A game saved on this phone, to carry on from (null for a fresh game). */
  saved: S | null;
  paused: boolean;
  /** Keep the game's state on the phone. Cheap to call often. */
  save: (state: S) => void;
  /** The game is over: save the score. */
  end: (score: number, meta?: Record<string, number | string | boolean>) => void;
  sound: (n: SoundName) => void;
  /** The member's sound switch, for games with their own sound (recordings, music). */
  soundOn: boolean;
  /** Challenges: the score to beat. */
  target: number | null;
  /** A free play without Plus (counted against today's free plays). */
  free: boolean;
};

type Saved<S> = { runId: string; seed: string; target: number | null; elapsed: number; state: S; at: number };
const KEY = (gameId: string, mode: string) => `amah:solo:${gameId}:${mode}`;
const DAY = 24 * 3600_000;

function readSave<S>(key: string): Saved<S> | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const s = JSON.parse(raw) as Saved<S>;
    return Date.now() - s.at < DAY ? s : null;
  } catch {
    return null;
  }
}

export type PosterExtra = { photoUrl?: string; credit?: string | null };

export function SoloShell<S>({
  gameId,
  mode = "normal",
  seed: fixedSeed,
  challenge,
  myName,
  soundOn,
  poster,
  backHref = "/solo",
  header,
  toured = false,
  extras,
  doneView,
  doneTop,
  outNote,
  posterHeadline,
  posterScore,
  children,
}: {
  gameId: string;
  mode?: string;
  /** Daily boards: everyone gets the same seed. */
  seed?: string;
  challenge?: string | null;
  myName: string;
  soundOn: boolean;
  poster?: PosterExtra;
  backHref?: string;
  header?: ReactNode;
  /** This person has already been through the game's how-to-play tour. */
  toured?: boolean;
  extras?: SoloApi<S>["extras"];
  /** A game's own finish screen (Mama Put's career day), in place of the score and buttons. */
  doneView?: (r: { score: number; best: number; newBest: boolean; left: number | null; again: () => void; share: () => void }) => ReactNode;
  /** A game's own picture above the usual score and buttons (Pump Am's pegs). */
  doneTop?: (r: { score: number; best: number; newBest: boolean }) => ReactNode;
  /** What the waiting screen says when today's free plays are used. */
  outNote?: string;
  /** The line on the share poster, in place of the score. */
  posterHeadline?: (score: number) => string;
  /** How the score reads on the poster, when it isn't the game's usual unit. */
  posterScore?: (score: number) => string;
  children: (api: SoloApi<S>) => ReactNode;
}) {
  const game = soloGame(gameId)!;
  const key = KEY(gameId, mode);
  const [phase, setPhase] = useState<"loading" | "ask" | "playing" | "done" | "out" | "plus">("loading");
  const [run, setRun] = useState<{ runId: string; seed: string; target: number | null; left?: number | null } | null>(null);
  const [resetsAt, setResetsAt] = useState<string | null>(null);
  const [studio, setStudio] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const limits = useSoloLimits();
  const [saved, setSaved] = useState<S | null>(null);
  const [hidden, setHidden] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [result, setResult] = useState<(FinishResult & { score: number }) | null>(null);
  const [round, setRound] = useState(0);
  const [challengeOpen, setChallengeOpen] = useState(false);
  // While their person hasn't joined: the score can go to them as a dare, with the room's invite.
  const [dareOpen, setDareOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const router = useRouter();
  // Where the back button goes, in words: Solo, the game's own menu, or home (today's game).
  const backLabel = backHref === "/solo" ? "Solo" : backHref.startsWith("/room") ? "Home" : game.name;
  const elapsed = useRef(0);
  const since = useRef<number | null>(null);
  const lastState = useRef<S | null>(null);
  const lastWrite = useRef(0);
  const [touring, setTouring] = useState(false);
  const tourOffered = useRef(false);
  const hasTour = !!soloTourFor(gameId);
  const paused = hidden || userPaused || touring || phase !== "playing";

  // First time in this game: the tour, once the board is up. The game waits while it's open.
  useEffect(() => {
    if (phase !== "playing" || tourOffered.current || !soloTourDue(gameId, toured)) return;
    tourOffered.current = true;
    const t = setTimeout(() => setTouring(true), 500);
    return () => clearTimeout(t);
  }, [phase, gameId, toured]);
  const endTour = useCallback(() => setTouring(false), []);

  // Time only counts while the game is on screen and running.
  useEffect(() => {
    if (paused) {
      if (since.current !== null) elapsed.current += performance.now() - since.current;
      since.current = null;
    } else since.current = performance.now();
  }, [paused]);
  const playedMs = () => Math.round(elapsed.current + (since.current !== null ? performance.now() - since.current : 0));

  const write = useCallback(() => {
    if (!run || lastState.current === null) return;
    try {
      localStorage.setItem(key, JSON.stringify({ ...run, elapsed: playedMs(), state: lastState.current, at: Date.now() } satisfies Saved<S>));
    } catch {
      // Storage full or blocked: the game just can't carry on after a restart.
    }
  }, [key, run]);

  // Pause when the app is hidden or the phone locks, and save straight away.
  useEffect(() => {
    const onVis = () => {
      const h = document.visibilityState === "hidden";
      setHidden(h);
      if (h) write();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", write);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", write);
    };
  }, [write]);

  const begin = useCallback(async () => {
    setPhase("loading");
    setResult(null);
    setSaved(null);
    elapsed.current = 0;
    lastState.current = null;
    const r = await startRun({ gameId, mode, ...(fixedSeed ? { seed: fixedSeed } : {}), ...(challenge ? { challenge } : {}) });
    if (!r.ok && "plusOnly" in r) {
      // This game comes with Plus: say so, with no countdown, because it won't open at midnight.
      setPhase("plus");
      return;
    }
    if (!r.ok && "resetsAt" in r) {
      // Today's free plays are used up: the waiting screen, not a game.
      setResetsAt(r.resetsAt);
      setPhase("out");
      return;
    }
    if (!r.ok && "blocked" in r) {
      // Today's game, already played: say so instead of starting.
      setBlocked(r.error);
      setPhase("out");
      return;
    }
    if (!r.ok) {
      toast.error(r.error);
      // Offline or signed out: still playable, the score just isn't saved.
      setRun({ runId: "", seed: fixedSeed ?? Math.random().toString(36).slice(2), target: null });
    } else setRun(r.data);
    setRound((n) => n + 1);
    setPhase("playing");
  }, [gameId, mode, fixedSeed, challenge]);

  // First load: offer to carry on a game saved on this phone, unless this is a challenge.
  // Only ever once: a second start would restart the game under the player's fingers.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current) return;
    arrived.current = true;
    const s = challenge ? null : readSave<S>(key);
    if (s && (!fixedSeed || s.seed === fixedSeed)) {
      setRun({ runId: s.runId, seed: s.seed, target: s.target });
      setSaved(s.state);
      elapsed.current = s.elapsed;
      lastState.current = s.state;
      setPhase("ask");
    } else void begin();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  const api: SoloApi<S> = {
    seed: run?.seed ?? "",
    mode,
    extras,
    saved,
    paused,
    pause: () => setUserPaused(true),
    resume: () => setUserPaused(false),
    target: run?.target ?? null,
    free: run?.left != null,
    sound: (n) => soundOn && playSound(n),
    soundOn,
    save: (state) => {
      if (phase !== "playing") return;
      lastState.current = state;
      if (Date.now() - lastWrite.current > 1500) {
        lastWrite.current = Date.now();
        write();
      }
    },
    end: (score, meta) => {
      if (phase !== "playing" || !run) return;
      const ms = playedMs();
      setPhase("done");
      // Finished: nothing to carry on from, even when the page closes after this.
      lastState.current = null;
      try {
        localStorage.removeItem(key);
      } catch {
        // Nothing to clear.
      }
      if (!run.runId) {
        setResult({ score, scoreId: "", best: score, newBest: false, plays: 0, challenge: null });
        return;
      }
      void finishRun({ runId: run.runId, score, durationMs: ms, meta }).then((r) => {
        if (!r.ok) {
          toast.error(r.error);
          setResult({ score, scoreId: "", best: score, newBest: false, plays: 0, challenge: null });
          return;
        }
        if ((r.data.newBest || r.data.challenge?.result === "won") && soundOn) playSound("win");
        setResult({ ...r.data, score });
      });
    },
  };

  // Midnight came while the waiting screen was up: start a fresh game.
  const reopen = useCallback(() => void begin(), [begin]);

  // Full screen: on its own scene where it has one, a bot game on its board game's table, else its print.
  const full = useFullScreen(!OWN_FULL_SCREEN.has(gameId));
  const scene = SOLO_SCENES[gameId];
  const surface = scene ? { kind: "picture" as const, src: scene.art, dim: 0.25 } : surfaceFor(game.base ?? gameId, game.look);

  async function share() {
    if (!result) return;
    // Every game but Puzzle gets the poster studio. Puzzle's poster shows the place photo with
    // its credit, as the photo's licence asks.
    if (gameId !== "fix-am") {
      setStudio(true);
      return;
    }
    const blob = await makePoster({
      gameName: game.name,
      scoreText: formatScore(game, result.score),
      headline: result.newBest ? `${myName}'s new best` : `${myName} scored`,
      name: myName,
      challenge: false,
      bg: game.look.bg,
      ink: game.look.ink,
      accent: game.look.accent,
      ...poster,
    });
    const how = await sharePoster(blob, `I scored ${formatScore(game, result.score)} in ${game.name} on Amah.`, "https://playamah.app");
    if (how === "copied") toast.success("Poster saved and message copied.", "Paste it anywhere.");
  }

  return (
    <div className="relative">
      <div className="flex items-center justify-between gap-3">
        <BackButton
          href={backHref}
          label={backLabel}
          onClick={(e) => {
            // Mid-run, ask first: leaving throws this go away.
            if (phase !== "playing") return;
            e.preventDefault();
            setUserPaused(true);
            setLeaving(true);
          }}
        />
        {phase === "playing" ? (
          <div className="flex items-center gap-2">
            {!OWN_FULL_SCREEN.has(gameId) ? <FullScreenButton onClick={full.enter} className="glass" /> : null}
            {hasTour ? (
              <button type="button" onClick={() => setTouring(true)} className="glass rounded-full px-4 py-2 text-[0.9rem] font-semibold">
                How to play
              </button>
            ) : null}
            <button type="button" onClick={() => setUserPaused((p) => !p)} className="glass rounded-full px-4 py-2 text-[0.9rem] font-semibold" aria-pressed={userPaused}>
              {userPaused ? "Resume" : "Pause"}
            </button>
          </div>
        ) : null}
      </div>
      {header}
      {run?.target != null && phase === "playing" ? (
        <p className="glass mt-3 rounded-[16px] px-4 py-2 text-center text-[0.9rem] font-semibold">Challenge: beat {formatScore(game, run.target)}</p>
      ) : null}

      {phase === "ask" ? (
        <div className="glass mt-6 rounded-[24px] p-6 text-center">
          <p className="display text-[1.6rem]">Carry on?</p>
          <p className="mt-1 text-muted">Your last game of {game.name} is saved on this phone.</p>
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <Button size="lg" onClick={() => setPhase("playing")}>Carry on</Button>
            <Button size="lg" variant="outline" onClick={() => void begin()}>Start fresh</Button>
          </div>
        </div>
      ) : null}

      {phase === "playing" || phase === "done" ? (
        <FullScreenFrame
          on={full.on}
          title={game.name}
          surface={surface}
          onExit={full.exit}
          actions={[
            ...(hasTour && phase === "playing" ? [{ icon: "info" as const, label: "How to play", onClick: () => setTouring(true) }] : []),
            ...(phase === "playing" ? [{ icon: userPaused ? ("play" as const) : ("pause" as const), label: userPaused ? "Resume" : "Pause", onClick: () => setUserPaused((p) => !p), pressed: userPaused }] : []),
          ]}
        >
        <div className={cn("relative", full.on ? "p-3" : "mt-4")} key={round}>
          {children(api)}
          {userPaused && phase === "playing" ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-[24px] bg-[rgba(28,20,22,.55)] backdrop-blur-sm">
              <Button size="lg" onClick={() => setUserPaused(false)}>Resume</Button>
            </div>
          ) : null}
        </div>
        </FullScreenFrame>
      ) : null}

      {phase === "done" && result && doneView ? (
        // Career games bring their own full-screen finish.
        doneView({ score: result.score, best: result.best, newBest: result.newBest, left: run?.left ?? null, again: () => void begin(), share: () => void share() })
      ) : phase === "done" ? (
        <ResultPop key={`result-${round}`} look={game.look} win={!!result && (result.challenge ? result.challenge.result === "won" : game.kind === "bot" ? !!result.score : result.newBest)} labelledBy="solo-result-h">
          {result ? (
            <>
              <p className="eyebrow text-muted">{game.name}</p>
              <h2 id="solo-result-h" className="display mt-1 text-[2rem] leading-none">
                {result.challenge || game.kind === "bot" ? (result.challenge ? result.challenge.result === "won" : game.kind === "bot" ? !!result.score : result.newBest ? "You won" : "You lost") : result.newBest ? "New best!" : "Game over"}
              </h2>
              <div className="mt-4">{doneTop?.(result)}</div>
              {game.kind !== "bot" ? <p className="display text-[2.6rem] leading-none">{formatScore(game, result.score)}</p> : null}
              <p className="mt-2 text-[0.92rem] font-semibold text-muted">
                {result.challenge
                  ? result.challenge.result === "won"
                    ? `You beat ${result.challenge.from}'s ${formatScore(game, result.challenge.target)}.`
                    : `${result.challenge.from}'s ${formatScore(game, result.challenge.target)} still stands.`
                  : game.kind === "bot"
                    ? "Against the bot"
                    : result.newBest
                      ? "Your best yet"
                      : `Your best: ${formatScore(game, result.best)}`}
              </p>
              <div className="mt-5 flex flex-col gap-2.5">
                {limits.waiting && game.kind !== "bot" && game.kind !== "daily" && result.scoreId && !result.challenge ? (
                  <Button size="lg" variant="accent" onClick={() => setDareOpen(true)}>Dare them to beat it</Button>
                ) : null}
                <Button size="lg" onClick={() => void begin()}>{run?.left === 0 ? "Play again tomorrow" : "Play again"}</Button>
                {run?.left != null && run.left > 0 ? <PlaysLeft left={run.left} className="-mt-1" /> : null}
                {game.kind !== "bot" && game.kind !== "daily" ? (
                  <div className="grid grid-cols-2 gap-2.5">
                    <Button size="lg" variant="outline" onClick={() => void share()}>Share</Button>
                    <Button size="lg" variant="outline" disabled={!result.scoreId} onClick={() => setChallengeOpen(true)}>Challenge</Button>
                  </div>
                ) : null}
                <Link prefetch={false} href={backHref} className="mt-1 text-[0.92rem] font-semibold underline underline-offset-4">
                  Back to {backLabel}
                </Link>
              </div>
            </>
          ) : (
            <p id="solo-result-h" className="py-6 text-muted">Saving your score…</p>
          )}
        </ResultPop>
      ) : null}

      <Modal open={leaving} onClose={() => { setLeaving(false); setUserPaused(false); }} title="Leave this game?" description="This go won't count.">
        <div className="flex flex-col gap-2.5 sm:flex-row-reverse">
          <Button size="lg" onClick={() => { setLeaving(false); setUserPaused(false); }}>Keep playing</Button>
          <Button size="lg" variant="outline" onClick={() => router.push(backHref)}>Leave</Button>
        </div>
      </Modal>

      {phase === "plus" ? (
        <div className="glass mt-6 rounded-[24px] p-6 text-center">
          <p className="display text-[1.6rem] leading-tight">{PLUS_ONLY_SOLO.has(gameId) ? `${game.name} comes with Amah Plus` : `The rest of ${game.name} comes with Amah Plus`}</p>
          <p className="mt-1 text-muted">{gameId === "mama-put" ? "Days 1 and 2 in Yaba are free. Join Plus for every day across Lagos and the quick rushes." : gameId === "bot-chess" ? "Beginner is free to play twice a day. Join Plus to face Steady and Boss." : gameId === "okada-rush" ? "Yaba streets is free to ride twice a day. Join Plus for every route and Free Ride." : gameId === "tank-clash" ? "Beginner is free for one minute a day. Join Plus for full rounds at every level, as often as you like." : "Wall 1 is free to play twice a day. Join Plus to play every wall and build your street."} Try it free for 7 days.</p>
          <div className="mt-5 flex flex-col items-center gap-2">
            {limits.plusHref ? (
              <Link prefetch={false} href={limits.plusHref} className="inline-flex h-12 items-center rounded-full bg-fg px-6 font-semibold text-bg">
                Try Amah Plus
              </Link>
            ) : null}
            <Link prefetch={false} href={backHref} className="inline-flex h-11 items-center px-4 font-semibold underline underline-offset-4">
              Back
            </Link>
          </div>
        </div>
      ) : null}

      {phase === "out" && blocked ? (
        <div className="glass mt-6 rounded-[24px] p-6 text-center">
          <p className="display text-[1.6rem]">See you tomorrow</p>
          <p className="mt-1 text-muted">{blocked}</p>
          <Link prefetch={false} href={backHref} className="mt-5 inline-flex h-11 items-center rounded-full bg-fg px-5 font-semibold text-bg">
            Back
          </Link>
        </div>
      ) : null}

      {phase === "out" && resetsAt ? (
        <OutOfPlays gameName={game.name} note={outNote} resetsAt={resetsAt} plusHref={limits.plusHref} openNow={limits.openNow.filter((o) => o.href !== `/solo/${gameId}`)} onReopen={reopen} />
      ) : null}

      {touring ? <SoloTour gameId={gameId} onDone={endTour} /> : null}

      {result ? (
        <Modal open={studio} onClose={() => setStudio(false)} title="Your poster" description="Swipe for a style. Made for your WhatsApp status, or anywhere you like.">
          <PosterStudio
            fileName={`amah-${gameId}`}
            shareText={posterHeadline ? `${posterHeadline(result.score)} in ${game.name} on Amah. Beat me:` : `I scored ${formatScore(game, result.score)} in ${game.name} on Amah. Beat me:`}
            data={{
              people: [limits.me ?? { name: myName, motif: "fig", hue: 12 }],
              level: null,
              headline: posterHeadline?.(result.score) ?? (result.newBest ? `New best: ${formatScore(game, result.score)}` : formatScore(game, result.score)),
              stats: [
                { value: posterScore?.(result.score) ?? formatScore(game, result.score), label: `in ${game.name}` },
                ...(result.best !== result.score ? [{ value: posterScore?.(result.best) ?? formatScore(game, result.best), label: "my best" }] : []),
                ...(result.plays > 1 ? [{ value: String(result.plays), label: "games played" }] : []),
              ],
              rivalry: null,
              game: game.name,
              gameId,
              year: new Date().getFullYear(),
              photo: null,
              seed: `${myName}|${gameId}`,
              // "This game": the game's own scene, shown first.
              result: posterFromSolo({
                gameId,
                gameName: game.name,
                face: limits.me ?? { name: myName, motif: "fig", hue: 12 },
                headline: posterHeadline?.(result.score) ?? (result.newBest ? `${myName}'s new best` : `${myName} scored`),
                big: posterScore?.(result.score) ?? formatScore(game, result.score),
                line: `in ${game.name}`,
                challenge: false,
                bg: game.look.bg,
                ink: game.look.ink,
                accent: game.look.accent,
                seed: `${myName}|${gameId}`,
              }).result,
            }}
          />
        </Modal>
      ) : null}

      {result?.scoreId ? (
        <ChallengeSheet
          open={challengeOpen || dareOpen}
          dare={dareOpen}
          onClose={() => {
            setChallengeOpen(false);
            setDareOpen(false);
          }}
          scoreId={result.scoreId}
          poster={{ gameName: game.name, scoreText: formatScore(game, result.score), name: myName, bg: game.look.bg, ink: game.look.ink, accent: game.look.accent, ...poster }}
          gameId={gameId}
          face={limits.me ?? { name: myName, motif: "fig", hue: 12 }}
        />
      ) : null}
    </div>
  );
}
