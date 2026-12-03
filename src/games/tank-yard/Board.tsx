"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { GameProps } from "@/games/_engine/types";
import { newTank, type TankEvent, type TankState } from "@/lib/solo/games/tank";
import { SIDE_NAMES, TEAM_BOT_LEVEL, TANK_WINS, applyFrame, blendFrames, sideOfSlot, tankRoster, type ClientMsg, type Frame, type ServerMsg, type TankMode } from "@/lib/tank/net";
import { CountOverlay, TankArena, type ArenaDriver, type Controls } from "@/components/tank/TankArena";
import { TankSideways } from "@/components/tank/TankSideways";
import type { TankRound, TankYardMove, TankYardView } from "./logic";

/** How far behind the server the yard is drawn, so tanks glide between frames. */
const BEHIND_MS = 110;
const MODE_NAME: Record<TankMode, string> = { versus: "Against each other", team: "Same side" };
const GROUP_MODE_NAME: Record<TankMode, string> = { versus: "Everyone for themselves", team: "Two teams" };

type Phase = "connecting" | "wait" | "count" | "play" | "over" | "lost";
type Net = {
  phase: Phase;
  waitFor: string[];
  count: number;
  winner: number | null;
  error: string | null;
};

/** One round on the game server: the socket, the frames coming in, and your controls going out. */
function useTankRound(sessionId: string | undefined, round: number, names: string[], mode: TankMode, mySlot: number, onResult: (result: string) => void) {
  const roster = useMemo(() => tankRoster(names, mode), [names, mode]);
  const meId = roster.slots[mySlot] ?? 0;
  // The yard as it stands on this phone: rebuilt for every round.
  const yard = useMemo(() => newTank(`${sessionId}:${round}`, TEAM_BOT_LEVEL, roster.players), [sessionId, round, roster]);
  const s = useRef<TankState>(yard);
  s.current = yard;
  const [net, setNet] = useState<Net>({ phase: "connecting", waitFor: [], count: 0, winner: null, error: null });
  const phase = useRef<Phase>("connecting");
  const frames = useRef<{ at: number; f: Frame; done: boolean }[]>([]);
  const ws = useRef<WebSocket | null>(null);
  const sent = useRef({ key: "", at: 0 });
  const resultCb = useRef(onResult);
  resultCb.current = onResult;
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!sessionId) return;
    let closed = false;
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const set = (p: Partial<Net>) => {
      if (p.phase) phase.current = p.phase;
      setNet((n) => ({ ...n, ...p }));
    };
    frames.current = [];
    set({ phase: "connecting", error: null, winner: null, count: 0 });

    const lose = (why: string) => {
      if (closed || phase.current === "over") return;
      set({ phase: "lost", error: why });
      retry = setTimeout(() => setAttempt((a) => a + 1), 2000);
    };

    (async () => {
      let url: string;
      try {
        const res = await fetch("/api/tank/pass", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId }) });
        const body = (await res.json()) as { url?: string; error?: string };
        if (!res.ok || !body.url) throw new Error(body.error ?? "Couldn't get into the yard.");
        url = body.url;
      } catch (e) {
        lose(e instanceof Error ? e.message : "Couldn't get into the yard.");
        return;
      }
      if (closed) return;
      socket = new WebSocket(url);
      ws.current = socket;
      socket.onmessage = (e) => {
        let m: ServerMsg;
        try {
          m = JSON.parse(e.data as string) as ServerMsg;
        } catch {
          return;
        }
        switch (m.t) {
          case "hello":
            m.tanks.forEach((t) => {
              const k = s.current.tanks[t.id];
              if (k) Object.assign(k, { name: t.name, team: t.team, look: t.look, bot: t.bot });
            });
            applyFrame(s.current, m.frame);
            break;
          case "wait":
            set({ phase: "wait", waitFor: m.for });
            break;
          case "count":
            set({ phase: "count", count: m.n });
            break;
          case "f":
            frames.current.push({ at: performance.now(), f: m, done: false });
            if (phase.current !== "play" && phase.current !== "over") set({ phase: "play", count: 0 });
            break;
          case "over":
            set({ phase: "over", winner: m.winner });
            resultCb.current(m.result);
            break;
          case "bye":
            lose(m.why);
            break;
        }
      };
      socket.onclose = () => lose("Lost the connection to the yard. Getting back in…");
    })();

    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
      socket?.close();
      ws.current = null;
    };
  }, [sessionId, round, attempt]);

  const send = (m: ClientMsg) => {
    const w = ws.current;
    if (w && w.readyState === WebSocket.OPEN) w.send(JSON.stringify(m));
  };

  const driver = useMemo<ArenaDriver>(
    () => ({
      state: () => s.current,
      // Still drawing the last frames after the round ends, so the final hit lands on screen.
      running: () => phase.current === "play" || (phase.current === "over" && frames.current.some((q) => !q.done)),
      tick: (_dt: number, c: Controls) => {
        const now = performance.now();
        const r2 = (n: number) => Math.round(n * 100) / 100;
        const msg: ClientMsg = { t: "in", x: r2(c.x), y: r2(c.y), aim: c.aim == null ? null : r2(c.aim), hold: c.hold };
        const key = JSON.stringify(msg);
        if (key !== sent.current.key && now - sent.current.at >= 66) {
          send(msg);
          sent.current = { key, at: now };
        }
        if (c.shot) send({ t: "fire", aim: c.shot.aim });
        // Draw a little in the past, between the two frames either side of it.
        const at = now - BEHIND_MS;
        const fs = frames.current;
        const events: TankEvent[] = [];
        for (const q of fs) {
          if (q.at <= at && !q.done) {
            q.done = true;
            events.push(...q.f.ev);
          }
        }
        while (fs.length > 2 && fs[1]!.at <= at) fs.shift();
        const a = fs[0];
        const b = fs[1];
        if (a && b && b.at > a.at) applyFrame(s.current, blendFrames(a.f, b.f, Math.max(0, Math.min(1, (at - a.at) / (b.at - a.at)))));
        else if (a) applyFrame(s.current, a.f);
        if (phase.current === "over" && !fs.some((q) => !q.done)) s.current.over = true;
        return events;
      },
    }),
    [],
  );

  return { driver, meId, yard, net };
}

export function TankYardBoard({ view, me, names, sendMove, sessionId, soundOn }: GameProps<TankYardView, TankYardMove>) {
  const mySlot = Math.max(0, view.players.indexOf(me));
  const other = view.players[1 - mySlot] ?? "";
  const otherName = names[other] ?? "Your partner";
  const ordered = useMemo(() => view.players.map((p) => names[p] ?? "Player"), [view.players, names]);
  // Each new round waits a moment, so the last one's result can be read.
  const [playRound, setPlayRound] = useState(view.round);
  useEffect(() => {
    if (view.round === playRound) return;
    const id = setTimeout(() => setPlayRound(view.round), 2600);
    return () => clearTimeout(id);
  }, [view.round, playRound]);

  const reported = useRef(new Set<number>());
  const report = (result: string) => {
    if (reported.current.has(playRound)) return;
    reported.current.add(playRound);
    // Both phones send the result; the first one counts and the other is turned away quietly.
    const go = (n: number) =>
      sendMove({ type: "round", result }, { silent: true }).catch(() => {
        if (n < 3) setTimeout(() => go(n + 1), 1500 * (n + 1));
      });
    void go(0);
  };

  const live = !view.done && playRound === view.round;
  const { driver, meId, net } = useTankRound(live ? sessionId : undefined, playRound, ordered, view.mode, mySlot, report);

  const n = view.players.length;
  const group = n > 2;
  const mySide = sideOfSlot(view.mode, n, mySlot);
  const who = (p: string) => (p === me ? "You" : (names[p] ?? "Player"));
  /** Who a round went to, and whether that was you (or your side). */
  const winnerOf = (r: TankRound): { label: string; mine: boolean } | null => {
    if (r.won === null) return null;
    if (view.mode === "versus") return { label: who(r.won), mine: r.won === me };
    if (!group) return r.won === "us" ? { label: "You two", mine: true } : { label: "The computer", mine: false };
    const side = r.side ?? (r.won === SIDE_NAMES[1] ? 1 : 0);
    return { label: SIDE_NAMES[side]!, mine: side === mySide };
  };
  const last = view.rounds[view.rounds.length - 1];
  const lastWin = last ? winnerOf(last) : null;
  const lastLine = !last ? null : lastWin ? `${lastWin.label} won round ${last.n}.` : `Round ${last.n} was a draw.`;

  const w = net.winner;
  const overLine =
    w === null
      ? "A draw."
      : view.mode === "versus"
        ? w === mySide
          ? "You won the round."
          : `${names[view.players[w] ?? ""] ?? "Someone"} won the round.`
        : !group
          ? w === mySide
            ? "Your side won the round."
            : "The computer won the round."
          : w === mySide
            ? "Your team won the round."
            : `${SIDE_NAMES[w]} won the round.`;

  let overlay: React.ReactNode = null;
  if (!live && !view.done) overlay = <Banner title={lastLine ?? "Next round"} line={`Round ${view.round} is coming up.`} />;
  else if (net.phase === "connecting") overlay = <Banner title="Into the yard…" />;
  else if (net.phase === "wait") overlay = <Banner title={`Waiting for ${listOf(net.waitFor)}`} line={group ? "The round starts when everyone is here." : "The round starts when you're both here."} />;
  else if (net.phase === "count") overlay = <CountOverlay n={net.count} />;
  else if (net.phase === "over") overlay = <Banner title={overLine} line="Counting the round…" />;
  else if (net.phase === "lost") overlay = <Banner title="Connection lost" line={net.error ?? "Getting back in…"} />;

  const mates = view.players.filter((p, i) => p !== me && sideOfSlot(view.mode, n, i) === mySide).map((p) => names[p] ?? "Player");
  const label =
    view.mode === "versus"
      ? group
        ? "Every tank for itself."
        : `${otherName} is your opponent.`
      : group
        ? `You're on the ${SIDE_NAMES[mySide]}${mates.length ? ` with ${listOf(mates)}` : ""}.`
        : `You and ${otherName} are on the same side.`;
  const modeName = group ? GROUP_MODE_NAME[view.mode] : MODE_NAME[view.mode];

  // The score: one bar for two sides, or each player's rounds when everyone is on their own.
  const sides: [string, number, string, number] | null =
    view.mode === "versus"
      ? group
        ? null
        : ["You", view.wins[mySlot] ?? 0, otherName, view.wins[1 - mySlot] ?? 0]
      : group
        ? [`${SIDE_NAMES[mySide]} (you)`, view.wins[mySide] ?? 0, SIDE_NAMES[1 - mySide]!, view.wins[1 - mySide] ?? 0]
        : ["You two", view.wins[0] ?? 0, "Computer", view.wins[1] ?? 0];

  return (
    <div>
      <p className="mb-1.5 text-center text-[0.85rem] font-semibold text-muted">
        {modeName}. First to {TANK_WINS} rounds.
      </p>
      {sides ? (
        <div className="mx-auto mb-3 grid max-w-[440px] grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-[14px] bg-[#0c2636] px-3.5 py-2 font-extrabold text-[#f3efe3]" aria-label={`Score: ${sides[0]} ${sides[1]}, ${sides[2]} ${sides[3]}`}>
          <span className="truncate text-[0.9rem]">{sides[0]}</span>
          <span className="whitespace-nowrap text-[1.45rem] leading-none tabular-nums text-[#ffc21a]">
            {sides[1]} – {sides[3]}
          </span>
          <span className="truncate text-right text-[0.9rem]">{sides[2]}</span>
        </div>
      ) : (
        <ul aria-label="Rounds won" className="mx-auto mb-3 flex max-w-[440px] flex-wrap justify-center gap-1.5">
          {view.players.map((p, i) => (
            <li key={p} className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-[0.85rem] font-extrabold ${p === me ? "bg-[#ffc21a] text-[#1d1512]" : "bg-[#0c2636] text-[#f3efe3]"}`}>
              <span className="max-w-[6.5rem] truncate">{who(p)}</span>
              <span className="tabular-nums">{view.wins[i] ?? 0}</span>
            </li>
          ))}
        </ul>
      )}
      {/* Sideways stays on between rounds; the arena itself is new each round. */}
      <TankSideways active={!view.done}>
        {view.done ? (
          <p className="glass rounded-[18px] px-4 py-3 text-center font-semibold">{lastLine}</p>
        ) : (
          <TankArena key={playRound} driver={driver} meId={meId} soundOn={soundOn ?? false} overlay={overlay} label={label} />
        )}
      </TankSideways>
      {view.rounds.length ? (
        <ol className="mt-4 flex flex-wrap justify-center gap-1.5 text-[0.8rem] font-bold" aria-label="Rounds so far">
          {view.rounds.map((r) => {
            const win = winnerOf(r);
            return (
              <li key={r.n} className={`rounded-full px-2.5 py-1 ${!win ? "bg-sunk text-muted" : win.mine ? "bg-[#ffc21a] text-[#1d1512]" : "bg-[#0c2636] text-[#f3efe3]"}`}>
                {r.n}: {win ? win.label : "Draw"}
              </li>
            );
          })}
        </ol>
      ) : null}
    </div>
  );
}

/** "Ada", "Ada and Bo", "Ada, Bo and Chi". */
const listOf = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

function Banner({ title, line }: { title: string; line?: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#0c2636]/55 px-6 text-center">
      <div>
        <p className="display text-[1.7rem] leading-tight text-white [text-shadow:0_3px_0_#1c1416]">{title}</p>
        {line ? <p className="mt-1.5 text-[0.95rem] font-semibold text-[#e7f1f6]">{line}</p> : null}
      </div>
    </div>
  );
}
