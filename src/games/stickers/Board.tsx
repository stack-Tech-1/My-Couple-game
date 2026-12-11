"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GameProps, PlayerId } from "@/games/_engine/types";
import { useCountdown, useTickAtDeadline } from "@/games/_ui";
import { AdireFill } from "@/design/adire";
import { Avatar } from "@/design/Avatar";
import { Button } from "@/design/Button";
import { toast } from "@/design/toast";
import { cn } from "@/lib/cn";
import { StickerImage } from "@/components/chat/Bubbles";
import { StickerTray } from "@/components/chat/StickerTray";
import { sharePoster } from "@/components/solo/poster";
import { useRoomMaybe } from "@/lib/realtime/RoomProvider";
import type { StickerMedia } from "@/lib/chat/types";
import { PICK_MS, STEP_MS, type PileView, type StickersMove, type StickersView } from "./logic";
import { renderPile } from "./share";

const INDIGO = "#1f2559";
const CREAM = "#fbf7f1";
const GOLD = "#f2c14e";
const TILT = [-9, 7, -4, 11, -13, 6, -7, 10];
/** Where each sticker lands, under the question: x as a share of the table's width, y in px from its centre. */
const SPOTS = [
  { x: -25, y: 62 },
  { x: 1, y: 46 },
  { x: 26, y: 64 },
  { x: -12, y: 118 },
  { x: 14, y: 124 },
  { x: -28, y: 158 },
  { x: 0, y: 168 },
  { x: 28, y: 154 },
];

/** The server clock, ticking a few times a second (the reveal plays on it). */
function useNow(clock: () => number, on: boolean): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = () => setNow(clock());
    t();
    const id = setInterval(t, 150);
    return () => clearInterval(id);
  }, [clock, on]);
  return now;
}

export function StickersBoard({ view, me, names, sendMove, pending, clock, sound }: GameProps<StickersView, StickersMove>) {
  const room = useRoomMaybe();
  const reduce = useReducedMotion();
  const playing = view.players.includes(me);
  const nameOf = (p: PlayerId) => (p === me ? "You" : (names[p] ?? "Someone"));
  const person = (p: PlayerId) => room?.bundle.members.find((m) => m.profile.id === p)?.profile;

  const picking = view.phase === "pick";
  const left = useCountdown(picking ? view.deadline : null, clock);
  useTickAtDeadline(picking ? view.deadline : null, clock, useCallback(() => void sendMove({ type: "tick", round: view.index }, { silent: true }), [sendMove, view.index]));

  const r = view.reveal;
  const now = useNow(clock, !!r);
  const shown = r ? Math.max(0, Math.min(r.order.length, Math.floor((now - r.revealAt) / STEP_MS) + 1)) : 0;
  const pileDone = !!r && now >= r.pileAt;
  const canNext = !!r && now >= r.nextAt;

  const dropped = useRef(0);
  useEffect(() => {
    if (!r) dropped.current = 0;
    else if (shown > dropped.current) {
      dropped.current = shown;
      sound("drop");
    }
  }, [r, shown, sound]);

  const pick = (m: StickerMedia) => {
    if (!picking || !playing) return;
    sound("tap");
    void sendMove({ type: "pick", round: view.index, sticker: m });
  };

  const [sharing, setSharing] = useState(false);
  const share = async (pile: PileView) => {
    setSharing(true);
    try {
      const blob = await renderPile(pile, (p) => names[p] ?? "Someone");
      await sharePoster(blob, "Our Stickers pile on Amah.", window.location.origin);
    } catch {
      toast.error("Couldn't make the picture.", "Try again in a moment.");
    } finally {
      setSharing(false);
    }
  };

  if (view.finished) return <TheEnd view={view} nameOf={nameOf} onShare={share} sharing={sharing} />;

  const landing = r && shown > 0 && !pileDone ? r.order[shown - 1]! : null;
  const nextUp = r && shown < r.order.length ? r.order[shown] : null;

  return (
    <div className="mx-auto w-full max-w-[460px]">
      <div className="relative overflow-hidden rounded-[28px] pb-4" style={{ background: INDIGO }}>
        <AdireFill motif="oniko" bg={INDIGO} ink="#2a3170" scale={1.2} />

        {/* Seats */}
        <ul className="relative flex flex-wrap justify-center gap-x-1 gap-y-2 px-2 pt-4" aria-label="Players">
          {view.players.map((p) => {
            const pf = person(p);
            const state = picking ? (view.picked.includes(p) ? "Picked" : "Choosing…") : r ? (r.order.indexOf(p) > -1 && r.order.indexOf(p) < shown ? "In" : r.order.includes(p) ? "" : "Sat out") : "";
            return (
              <li key={p} className="flex w-[58px] flex-col items-center gap-1">
                <span className={cn("rounded-full", landing === p && "ring-[3px] ring-offset-2 ring-offset-[#1f2559]")} style={landing === p ? { ["--tw-ring-color" as string]: GOLD } : undefined}>
                  <Avatar name={nameOf(p)} motif={pf?.avatar_key} hue={pf?.avatar_hue} size={40} photo={pf?.photo_url} />
                </span>
                <span className="max-w-full truncate text-[0.74rem] font-semibold text-white">{nameOf(p)}</span>
                <span className="h-4 text-[0.66rem] text-white/70">{state}</span>
              </li>
            );
          })}
        </ul>

        {/* The table */}
        <div
          className={cn("relative mx-auto mt-3 w-[calc(100%-20px)] rounded-[48%] border-[6px] shadow-[inset_0_0_60px_rgba(0,0,0,.45)] transition-[height] duration-500", r ? "h-[440px]" : "h-[290px]")}
          style={{ borderColor: "rgba(201,164,92,.7)", background: "radial-gradient(circle at 50% 40%, #2f6b4f, #1d4634)" }}
        >
          {r ? (
            <QuestionCard text={view.question} index={view.index} total={view.total} small />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center px-6">
              <QuestionCard text={view.question} index={view.index} total={view.total} />
            </div>
          )}
          <AnimatePresence>
            {r?.order.slice(0, shown).map((p, i) => {
              const spot = SPOTS[i % SPOTS.length]!;
              const size = r.order.length > 5 ? 74 : 86;
              return (
                <motion.div
                  key={`${view.index}-${p}`}
                  className="absolute left-1/2 top-1/2 flex flex-col items-center"
                  style={{ marginLeft: `${spot.x}%`, marginTop: spot.y, x: "-50%", y: "-50%", zIndex: i + 2 }}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.7, rotate: TILT[i]! - 20 }}
                  animate={{ opacity: 1, scale: 1, rotate: TILT[i]! }}
                  transition={reduce ? { duration: 0.2 } : { type: "spring", stiffness: 420, damping: 22 }}
                >
                  <div className="rounded-[16px] bg-white p-1.5 shadow-[0_10px_24px_rgba(0,0,0,.4)]" style={{ outline: landing === p ? `3px solid ${GOLD}` : undefined }}>
                    <StickerImage media={r.picks[p]!} size={size} />
                  </div>
                  {!pileDone ? <span className="-mt-2 rounded-full bg-[#22183a] px-2.5 py-0.5 text-[0.7rem] font-semibold text-white">{nameOf(p)}</span> : null}
                </motion.div>
              );
            })}
          </AnimatePresence>
          {r && !r.order.length ? <p className="absolute inset-x-0 bottom-24 text-center font-semibold text-white">Nobody picked in time.</p> : null}
        </div>

        {/* Under the table */}
        {picking ? (
          <div className="relative mx-2 mt-3 rounded-[22px] px-4 pb-4 pt-3" style={{ background: CREAM, color: "#22183a" }}>
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold">{!playing ? "Watching" : view.myPick ? "Picked. You can change it until everyone’s in." : "Pick your reaction"}</p>
              <span className="shrink-0 rounded-full bg-[#9b3a4a] px-3 py-1 text-[0.8rem] font-bold tabular-nums text-white" role="timer" aria-label={`${Math.ceil((left ?? PICK_MS) / 1000)} seconds left`}>
                0:{String(Math.ceil((left ?? PICK_MS) / 1000)).padStart(2, "0")}
              </span>
            </div>
            {playing && room ? (
              <div className="mt-2">
                <StickerTray roomId={room.bundle.room.id} me={me} onPick={pick} />
              </div>
            ) : null}
            {playing && !room ? <p className="mt-2 text-[0.85rem] text-[#6b6280]">Stickers load inside a room.</p> : null}
            <p className="mt-2 text-center text-[0.78rem] text-[#6b6280]">
              {view.deadline === null ? "The 30 seconds start when the first person picks. " : ""}Nobody sees your pick until the reveal.
            </p>
          </div>
        ) : r && !pileDone ? (
          <div className="relative px-6 pt-3 text-center text-white" aria-live="polite">
            <p className="display text-[1.35rem]">{landing ? `${nameOf(landing) === "You" ? "Your" : `${nameOf(landing)}’s`} reaction` : "Here they come"}</p>
            <p className="mt-1 text-[0.85rem] opacity-75">
              {shown} of {r.order.length} dropped.{nextUp ? ` ${nameOf(nextUp)} ${nextUp === me ? "are" : "is"} next.` : ""}
            </p>
          </div>
        ) : r ? (
          <div className="relative mx-2 mt-3 rounded-[22px] px-4 pb-4 pt-3" style={{ background: CREAM, color: "#22183a" }}>
            {r.order.length > 1 && playing ? <p className="text-[0.8rem] font-semibold text-[#6b6280]">Tap the one that got you</p> : null}
            <div className="mt-2 flex flex-wrap justify-center gap-1">
              {r.order.map((p) => {
                const mine = r.myLaugh === p;
                const n = r.laughs[p] ?? 0;
                return (
                  <button
                    key={p}
                    type="button"
                    disabled={!playing || p === me || pending}
                    aria-pressed={mine}
                    onClick={() => void sendMove({ type: "laugh", round: view.index, at: p }, { silent: true })}
                    className={cn("flex w-[64px] flex-col items-center rounded-[12px] py-1.5 disabled:cursor-default", mine ? "bg-[#f2c14e]/50" : "hover:bg-black/5")}
                    aria-label={`${nameOf(p)}: ${n} ${n === 1 ? "laugh" : "laughs"}`}
                  >
                    <StickerImage media={r.picks[p]!} size={38} />
                    <span className="max-w-full truncate text-[0.7rem] font-semibold">{nameOf(p)}</span>
                    <span className="text-[0.68rem] text-[#9b3a4a]">
                      {n} {n === 1 ? "laugh" : "laughs"}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => void share(r)} loading={sharing} disabled={!r.order.length}>
                Share the pile
              </Button>
              {canNext && playing ? (
                <Button className="flex-1" onClick={() => void sendMove({ type: "next", round: view.index }, { silent: true })} loading={pending}>
                  {view.index + 1 >= view.total ? "Finish" : "Next question"}
                </Button>
              ) : (
                <span className="flex flex-1 items-center justify-center text-center text-[0.8rem] text-[#6b6280]">{canNext ? "" : "Take it in…"}</span>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function QuestionCard({ text, index, total, small }: { text: string; index: number; total: number; small?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-[16px] text-[#22183a] shadow-[0_14px_32px_rgba(0,0,0,.45)]",
        small ? "absolute left-1/2 top-[30px] w-[min(250px,78%)] -translate-x-1/2 rotate-[-2deg] px-4 py-3.5" : "flex min-h-[200px] w-[min(250px,80%)] rotate-[-2deg] flex-col justify-between px-5 py-5",
      )}
      style={{ background: CREAM }}
    >
      <p className="text-[0.7rem] font-semibold text-[#9b3a4a]">
        Question {index + 1} of {total}
      </p>
      <p className={cn("display", small ? "mt-1 text-[1.08rem] leading-[1.18]" : "my-3 text-[1.3rem] leading-[1.15]")} style={{ textWrap: "balance" }}>
        {text}
      </p>
      {small ? null : <p className="text-[0.72rem] text-[#6b6280]">Answer with a sticker. No words.</p>}
    </div>
  );
}

function TheEnd({ view, nameOf, onShare, sharing }: { view: StickersView; nameOf: (p: PlayerId) => string; onShare: (p: PileView) => void; sharing: boolean }) {
  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-3">
      <p className="display text-center text-[1.6rem]">That’s the table cleared</p>
      <p className="text-center text-[0.9rem] text-muted">Every question, and the sticker that got the most laughs.</p>
      <ul className="mt-2 flex flex-col gap-2">
        {view.history.map((h, i) => {
          const best = [...h.order].sort((a, b) => (h.laughs[b] ?? 0) - (h.laughs[a] ?? 0))[0];
          const top = best && (h.laughs[best] ?? 0) > 0 ? best : null;
          return (
            <li key={i} className="rounded-[16px] border border-line bg-raised px-4 py-3">
              <p className="font-semibold">{h.question}</p>
              <div className="mt-2 flex flex-wrap items-end gap-2">
                {h.order.map((p) => (
                  <span key={p} className={cn("flex flex-col items-center rounded-[10px] p-1", top === p && "bg-[#f2c14e]/40")}>
                    <StickerImage media={h.picks[p]!} size={44} deferred={false} />
                    <span className="text-[0.68rem] font-semibold">{nameOf(p)}</span>
                  </span>
                ))}
                {!h.order.length ? <span className="text-[0.85rem] text-muted">Nobody picked in time.</span> : null}
              </div>
              {h.order.length ? (
                <button type="button" className="mt-2 text-[0.82rem] font-semibold underline underline-offset-4 disabled:opacity-50" onClick={() => onShare(h)} disabled={sharing}>
                  Share this pile
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
