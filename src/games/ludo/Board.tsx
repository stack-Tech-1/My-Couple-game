"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { GameProps } from "@/games/_engine/types";
import { Dice } from "@/design/Dice";
import { Button } from "@/design/Button";
import { Status } from "@/games/_ui";
import { cn } from "@/lib/cn";
import { HOME, LAST_TRACK, SAFE, YARD, absoluteFor, colourOf, colourStart, type DieUse, type LudoMove, type LudoView } from "./logic";

const S = 40; // cell size in the 15x15 SVG
type Pt = [number, number];

/** The 52-square loop as [col,row], starting at seat 0's start square and running clockwise. */
const TRACK: Pt[] = [
  ...[1, 2, 3, 4, 5].map((c): Pt => [c, 6]),
  ...[5, 4, 3, 2, 1, 0].map((r): Pt => [6, r]),
  [7, 0],
  ...[0, 1, 2, 3, 4, 5].map((r): Pt => [8, r]),
  ...[9, 10, 11, 12, 13, 14].map((c): Pt => [c, 6]),
  [14, 7],
  ...[14, 13, 12, 11, 10, 9].map((c): Pt => [c, 8]),
  ...[9, 10, 11, 12, 13, 14].map((r): Pt => [8, r]),
  [7, 14],
  ...[14, 13, 12, 11, 10, 9].map((r): Pt => [6, r]),
  ...[5, 4, 3, 2, 1, 0].map((c): Pt => [c, 8]),
  [0, 7],
  [0, 6],
];
/** Per colour, clockwise from the top-left corner: home column, home spot, yard spots, yard corner. */
const HOME_COL: Pt[][] = [
  [1, 2, 3, 4, 5].map((c): Pt => [c, 7]),
  [1, 2, 3, 4, 5].map((r): Pt => [7, r]),
  [13, 12, 11, 10, 9].map((c): Pt => [c, 7]),
  [13, 12, 11, 10, 9].map((r): Pt => [7, r]),
];
const HOME_SPOT: Pt[] = [[6.15, 7], [7, 6.15], [7.85, 7], [7, 7.85]];
const YARD_AT: Pt[] = [[0, 0], [9, 0], [9, 9], [0, 9]];
const YARD_SPOTS: Pt[][] = YARD_AT.map(([c, r]) => [[c + 1.5, r + 1.5], [c + 3.5, r + 1.5], [c + 1.5, r + 3.5], [c + 3.5, r + 3.5]]);

/** Colour 0 top-left, 1 top-right, 2 bottom-right, 3 bottom-left. Two players use 0 and 2. */
const COLORS = [
  { fill: "#e8563a", rim: "#a8361f", light: "#f7b29f", pale: "#fbe3d9", name: "ember" },
  { fill: "#2f8a62", rim: "#1b5a3e", light: "#9bd2b5", pale: "#dff1e6", name: "sage" },
  { fill: "#6a1f33", rim: "#3a0e1b", light: "#c58a9a", pale: "#f1dde2", name: "wine" },
  { fill: "#d99a1e", rim: "#94650c", light: "#f2cf7d", pale: "#fbeccb", name: "brass" },
] as const;

// The board is a painted wooden object, so it looks the same in light and dark mode.
const SQ = "#fbf4e6";
const SQ_EDGE = "#e4d3b6";
const BRASS = "#d9a33a";
const STAR = "m0-20 5.9 12 13.1 1.9-9.5 9.3 2.2 13.1L0 10.1l-11.7 6.2 2.2-13.1L-19-6.1-5.9-8z";
/** Which way the track runs from each colour's start square. */
const ARROW_TURN = [0, 90, 180, 270];

/** Each yard's ankara print, one 40-unit tile: circles, waves, diamonds, zigzags. */
function printTile(colour: number) {
  const c = COLORS[colour]!;
  switch (colour) {
    case 0:
      return (
        <>
          <rect width={40} height={40} fill={c.fill} />
          <circle cx={20} cy={20} r={11} fill="none" stroke={c.light} strokeWidth={3} />
          <circle cx={20} cy={20} r={4} fill={c.rim} />
          {[[0, 0], [40, 0], [0, 40], [40, 40]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={5} fill={c.light} />)}
        </>
      );
    case 1:
      return (
        <>
          <rect width={40} height={40} fill={c.fill} />
          <path d="M0 12 Q10 4 20 12 T40 12 M0 30 Q10 22 20 30 T40 30" fill="none" stroke={c.light} strokeWidth={4} />
          <g fill="#f6e27a">
            <circle cx={10} cy={21} r={2} />
            <circle cx={30} cy={21} r={2} />
            <circle cx={20} cy={38} r={2} />
          </g>
        </>
      );
    case 2:
      return (
        <>
          <rect width={40} height={40} fill={c.fill} />
          <path d="M20 4 L36 20 L20 36 L4 20Z" fill="none" stroke={c.light} strokeWidth={3} />
          <path d="M20 13 L27 20 L20 27 L13 20Z" fill="#e6b84a" />
        </>
      );
    default:
      return (
        <>
          <rect width={40} height={40} fill={c.fill} />
          <path d="M0 14 L10 4 L20 14 L30 4 L40 14 M0 34 L10 24 L20 34 L30 24 L40 34" fill="none" stroke={c.rim} strokeWidth={4} />
          <path d="M0 24 L10 14 L20 24 L30 14 L40 24" fill="none" stroke="#fff3cf" strokeWidth={2} />
        </>
      );
  }
}

function cellOf(colour: number, rel: number, token: number): Pt {
  if (rel === YARD) return YARD_SPOTS[colour]![token]!;
  if (rel === HOME) return HOME_SPOT[colour]!;
  if (rel > LAST_TRACK) return HOME_COL[colour]![rel - LAST_TRACK - 1]!;
  return TRACK[absoluteFor(colour, rel)]!;
}
const center = ([c, r]: Pt): Pt => [(c + 0.5) * S, (r + 0.5) * S];

/** The squares a token passes through, so it hops instead of teleporting. */
function pathBetween(colour: number, from: number, to: number, token: number): Pt[] {
  if (to === YARD || from === YARD || to <= from) return [center(cellOf(colour, to, token))];
  const pts: Pt[] = [];
  for (let r = from + 1; r <= to; r++) pts.push(center(cellOf(colour, r, token)));
  return pts;
}

export function LudoBoard({ view, me, names, sendMove, pending, sound }: GameProps<LudoView, LudoMove>) {
  const uid = useId().replace(/:/g, "");
  const mySeat = view.players.indexOf(me);
  const myTurn = view.players[view.turn] === me && !view.winner;
  const nameOf = (p: string) => names[p] ?? "Someone";
  // Colours in play, by seat; the board only lights up the corners in use.
  const colours = view.players.map((_, seat) => colourOf(view, seat));
  const inPlay = new Set(colours);
  const last = view.last;

  // Two dice: pick a die (or both), then a token. Defaults to the first choice that can move.
  const two = !!view.rules.twoDice;
  const options = view.options ?? [];
  const left = view.left ?? [];
  const [pick, setPick] = useState<DieUse | null>(null);
  const usable = (u: DieUse) => options.some((o) => o.use === u);
  const chosen: DieUse | null = two ? (pick !== null && usable(pick) ? pick : (options[0]?.use ?? null)) : null;
  const amount = (u: DieUse | null) => (u === null ? null : u === "both" ? left[0]! + left[1]! : left[u]);
  const legal = new Set(two ? options.filter((o) => o.use === chosen).map((o) => o.token) : view.legal);

  const roll = () => {
    if (!myTurn || view.phase !== "roll" || pending) return;
    sound("roll");
    void sendMove({ type: "roll" });
  };
  const move = (t: number) => {
    if (!legal.has(t) || pending) return;
    sound("tap");
    setPick(null);
    void sendMove(two && chosen !== null ? { type: "move", token: t, use: chosen } : { type: "move", token: t });
  };

  const whoName = (p: string) => (p === me ? "You" : (names[p] ?? "They"));
  let detail = "";
  if (last?.kind === "roll") {
    const rolled = last.pair ? `${last.pair[0]} and ${last.pair[1]}` : `${last.value}`;
    detail = last.forfeited
      ? `${whoName(last.by)} rolled a third ${last.pair ? "double " : ""}six. Turn over.`
      : last.noMoves
        ? `${whoName(last.by)} rolled ${rolled}. Nothing could move.`
        : `${whoName(last.by)} rolled ${rolled}.`;
  } else if (last?.kind === "move") {
    detail = last.captured?.length
      ? last.by === me
        ? `Captured! Back to the yard with it.`
        : last.captured.some((c) => c.owner === me)
          ? `${nameOf(last.by)} sent your token home. Rude.`
          : `${nameOf(last.by)} captured ${last.captured.map((c) => nameOf(c.owner)).join(" and ")}.`
      : last.to === HOME
        ? `${whoName(last.by)} got a token home.`
        : `${whoName(last.by)} moved ${last.to - Math.max(last.from, 0)} squares.`;
  }

  const status = view.winner
    ? view.winner === me
      ? "All four home. You win."
      : `${nameOf(view.winner)} got all four home.`
    : myTurn
      ? view.phase === "roll"
        ? two
          ? "Roll the dice."
          : "Roll the die."
        : `Pick a token to move ${two ? amount(chosen) : view.dice}.`
      : `${nameOf(view.players[view.turn]!)}'s turn…`;

  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col items-center gap-5">
      <div className={cn("flex w-full flex-wrap items-center gap-x-4 gap-y-1.5 text-[0.88rem]", view.players.length === 2 && "justify-between")}>
        {view.players.map((p, seat) => (
          <span key={p} className={cn("flex items-center gap-2 font-semibold transition-colors", view.players[view.turn] !== p && "text-muted")}>
            <span className="h-4 w-4 rounded-full" style={{ background: COLORS[colours[seat]!]!.fill, boxShadow: `inset 0 -2px 0 ${COLORS[colours[seat]!]!.rim}` }} aria-hidden />
            {p === me ? "You" : names[p]} · {view.tokens[p]!.filter((r) => r === HOME).length}/4 home
          </span>
        ))}
      </div>

      <svg data-tour="ludo-board" viewBox={`-20 -20 ${15 * S + 40} ${15 * S + 40}`} className="w-full touch-manipulation select-none" style={{ filter: "drop-shadow(0 8px 14px rgba(60,30,10,.28))" }} role="group" aria-label={`Ludo board. ${status}`}>
        <defs>
          <linearGradient id={`${uid}wood`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8a5530" />
            <stop offset="1" stopColor="#5a3216" />
          </linearGradient>
          <pattern id={`${uid}grain`} width={120} height={14} patternUnits="userSpaceOnUse">
            <path d="M0 7 Q30 2 60 7 T120 7" fill="none" stroke="rgba(255,230,190,.08)" strokeWidth={2} />
          </pattern>
          {COLORS.map((c, k) => (
            <radialGradient key={k} id={`${uid}dome${k}`} cx=".35" cy=".3" r=".8">
              <stop offset="0" stopColor={c.light} />
              <stop offset=".55" stopColor={c.fill} />
              <stop offset="1" stopColor={c.rim} />
            </radialGradient>
          ))}
          {COLORS.map((_, k) => (
            <pattern key={k} id={`${uid}print${k}`} width={40} height={40} patternUnits="userSpaceOnUse">
              {printTile(k)}
            </pattern>
          ))}
        </defs>
        {/* wooden frame */}
        <rect x={-18} y={-18} width={15 * S + 36} height={15 * S + 36} rx={26} fill={`url(#${uid}wood)`} />
        <rect x={-18} y={-18} width={15 * S + 36} height={15 * S + 36} rx={26} fill={`url(#${uid}grain)`} />
        <rect x={-4} y={-4} width={15 * S + 8} height={15 * S + 8} rx={10} fill={SQ} stroke="rgba(0,0,0,.35)" strokeWidth={2} />
        {/* yards: an ankara print, a sunk nest, four token spots; yards nobody uses are faded */}
        {YARD_AT.map(([c, r], colour) => {
          const col = COLORS[colour]!;
          return (
            <g key={`${c}${r}`} opacity={inPlay.has(colour) ? 1 : 0.28}>
              <rect x={c * S + 3} y={r * S + 3} width={6 * S - 6} height={6 * S - 6} rx={12} fill={`url(#${uid}print${colour})`} stroke={col.rim} strokeWidth={3} />
              <rect x={c * S + S - 4} y={r * S + S - 4} width={4 * S + 8} height={4 * S + 8} rx={18} fill={col.rim} opacity={0.35} />
              <rect x={c * S + S} y={r * S + S} width={4 * S} height={4 * S} rx={16} fill={SQ} stroke={col.rim} strokeWidth={2.5} />
              {YARD_SPOTS[colour]!.map((pt, i) => {
                const [x, y] = center(pt);
                return <circle key={i} cx={x} cy={y} r={16} fill={col.pale} stroke={col.light} strokeWidth={2} />;
              })}
            </g>
          );
        })}
        {/* track */}
        {TRACK.map(([c, r], i) => {
          const startColour = [0, 1, 2, 3].find((k) => inPlay.has(k) && colourStart(k) === i) ?? null;
          const own = startColour !== null ? COLORS[startColour]! : null;
          return (
            <g key={i}>
              <rect x={c * S + 1.5} y={r * S + 1.5} width={S - 3} height={S - 3} rx={5} fill={own ? own.fill : SQ} stroke={own ? own.rim : SQ_EDGE} strokeWidth={1.5} />
              <rect x={c * S + 3} y={r * S + S - 6} width={S - 6} height={3} rx={1.5} fill="rgba(0,0,0,.05)" />
              {startColour !== null ? (
                <path transform={`translate(${c * S + S / 2} ${r * S + S / 2}) rotate(${ARROW_TURN[startColour]})`} d="M-8 -6 L4 0 L-8 6 M-2 -6 L10 0 L-2 6" fill="none" stroke="#fff6e8" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
              ) : SAFE.has(i) ? (
                <path transform={`translate(${c * S + S / 2} ${r * S + S / 2 + 1}) scale(.6)`} d={STAR} fill={BRASS} stroke="#8a5f12" strokeWidth={3} strokeLinejoin="round" />
              ) : null}
            </g>
          );
        })}
        {/* home columns, light to full colour */}
        {HOME_COL.map((col, colour) =>
          inPlay.has(colour)
            ? col.map(([c, r], i) => <rect key={`${colour}-${i}`} x={c * S + 1.5} y={r * S + 1.5} width={S - 3} height={S - 3} rx={5} fill={COLORS[colour]!.fill} opacity={0.35 + i * 0.16} stroke={COLORS[colour]!.rim} strokeWidth={1.5} />)
            : null,
        )}
        {/* centre: a carved pinwheel with a brass medallion */}
        <g>
          {[
            `M${6 * S} ${6 * S}L${7.5 * S} ${7.5 * S}L${6 * S} ${9 * S}Z`,
            `M${6 * S} ${6 * S}L${7.5 * S} ${7.5 * S}L${9 * S} ${6 * S}Z`,
            `M${9 * S} ${6 * S}L${7.5 * S} ${7.5 * S}L${9 * S} ${9 * S}Z`,
            `M${6 * S} ${9 * S}L${7.5 * S} ${7.5 * S}L${9 * S} ${9 * S}Z`,
          ].map((d, colour) => (
            <path key={colour} d={d} fill={inPlay.has(colour) ? `url(#${uid}dome${colour})` : SQ_EDGE} stroke="#5a3216" strokeWidth={2} />
          ))}
          <circle cx={7.5 * S} cy={7.5 * S} r={25} fill={`url(#${uid}wood)`} stroke={BRASS} strokeWidth={3} />
          <path transform={`translate(${7.5 * S} ${7.5 * S}) scale(.62)`} d={STAR} fill={BRASS} />
        </g>

        {/* tokens */}
        {view.players.map((p, seat) =>
          view.tokens[p]!.map((rel, t) => (
            <Token
              key={`${p}-${t}`}
              colour={colours[seat]!}
              dome={`url(#${uid}dome${colours[seat]!})`}
              token={t}
              rel={rel}
              stackIndex={view.tokens[p]!.slice(0, t).filter((r) => r === rel && r !== YARD).length}
              legal={p === me && legal.has(t)}
              onPick={() => move(t)}
              label={`${p === me ? "Your" : `${names[p]}'s`} token ${t + 1}, ${rel === YARD ? "in the yard" : rel === HOME ? "home" : `${rel} squares along`}`}
            />
          )),
        )}
      </svg>

      <div className="flex w-full items-center justify-center gap-6">
        <div data-tour="ludo-dice" className="shrink-0">
        {two ? (
          <TwoDice view={view} choosing={myTurn && view.phase === "move" && !pending} chosen={chosen} usable={usable} onChoose={setPick} tone={view.turn === mySeat ? "ember" : "paper"} />
        ) : (
          <Dice value={view.dice ?? 1} rollId={view.rollId} size={64} tone={view.turn === mySeat ? "ember" : "paper"} label={view.dice ? `Die shows ${view.dice}` : "Die"} />
        )}
        </div>
        <div className="min-w-0 flex-1">
          <Status className="text-left">{status}</Status>
          <p className="mt-1 text-[0.88rem] text-muted" aria-live="polite">{detail}</p>
        </div>
        <Button data-tour="ludo-roll" size="lg" variant="accent" onClick={roll} disabled={!myTurn || view.phase !== "roll" || pending}>
          Roll
        </Button>
      </div>
    </div>
  );
}

/** The pair of dice. On your move, tap a die (or "Both") to choose what to move by; spent dice fade. */
function TwoDice({ view, choosing, chosen, usable, onChoose, tone }: { view: LudoView; choosing: boolean; chosen: DieUse | null; usable: (u: DieUse) => boolean; onChoose: (u: DieUse) => void; tone: "ember" | "paper" }) {
  const pair = view.pair ?? [1, 1];
  const left = view.left ?? [];
  // Which entry of `left` each rolled die is (null once spent). Equal dice: the first one stays.
  const leftIndex = (i: 0 | 1): 0 | 1 | null => {
    if (view.phase !== "move" || left.length === 2) return i;
    if (left.length === 1) return i === (pair[0] === left[0] ? 0 : 1) ? 0 : null;
    return null;
  };
  return (
    <div className="flex shrink-0 flex-col items-center gap-1.5">
      <div className="flex gap-3">
        {([0, 1] as const).map((i) => {
          const li = leftIndex(i);
          const can = choosing && li !== null && usable(li);
          return (
            <button
              key={i}
              type="button"
              disabled={!can}
              aria-pressed={can ? chosen === li : undefined}
              aria-label={`Die ${i + 1} shows ${pair[i]}${li === null ? ", used" : ""}`}
              onClick={() => li !== null && onChoose(li)}
              className={cn("rounded-[14px] p-1 transition-opacity", li === null ? "opacity-30" : choosing && !can && "opacity-60", can && chosen === li && "bg-sunk ring-2 ring-fg")}
            >
              <Dice value={pair[i]} rollId={view.rollId} size={46} tone={tone} />
            </button>
          );
        })}
      </div>
      {choosing && usable("both") ? (
        <button
          type="button"
          aria-pressed={chosen === "both"}
          onClick={() => onChoose("both")}
          className={cn("rounded-full border-[1.5px] px-3 py-0.5 text-[0.8rem] font-semibold", chosen === "both" ? "border-fg bg-sunk" : "border-line text-muted hover:border-line-strong")}
        >
          Both · {left[0]! + left[1]!}
        </button>
      ) : null}
    </div>
  );
}

function Token({ colour, dome, token, rel, stackIndex, legal, onPick, label }: { colour: number; dome: string; token: number; rel: number; stackIndex: number; legal: boolean; onPick: () => void; label: string }) {
  const reduce = useReducedMotion();
  const prev = useRef(rel);
  const [cx, cy] = center(cellOf(colour, rel, token));
  const offset = stackIndex * 6;
  const path = reduce ? [[cx, cy] as Pt] : pathBetween(colour, prev.current, rel, token);
  useEffect(() => {
    prev.current = rel;
  }, [rel]);

  const color = COLORS[colour]!;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onPick();
    }
  };

  return (
    <motion.g
      initial={false}
      animate={{ x: path.map(([x]) => x + offset), y: path.map(([, y]) => y - offset) }}
      transition={{ duration: Math.min(0.12 * path.length, 1.2), ease: "linear" }}
      role={legal ? "button" : "img"}
      aria-label={label}
      tabIndex={legal ? 0 : undefined}
      onClick={legal ? onPick : undefined}
      onKeyDown={legal ? onKey : undefined}
      style={{ cursor: legal ? "pointer" : "default", outline: "none" }}
      className="ludo-token"
    >
      {legal ? (
        <motion.circle r={20} fill="none" stroke={color.fill} strokeWidth={3} animate={reduce ? undefined : { r: [17, 22, 17], opacity: [0.95, 0.35, 0.95] }} transition={{ repeat: Infinity, duration: 1.2 }} />
      ) : null}
      <motion.g animate={legal && !reduce ? { y: [0, -4, 0] } : { y: 0 }} transition={legal ? { repeat: Infinity, duration: 1.3, ease: "easeInOut" } : { duration: 0.2 }}>
        <ellipse cx={0} cy={12} rx={14} ry={5} fill="rgba(0,0,0,.3)" />
        <circle r={15} fill={color.rim} />
        <circle r={14} cy={-2} fill={dome} />
        <circle r={7.5} cy={-2} fill="none" stroke="rgba(255,255,255,.55)" strokeWidth={2} />
        <ellipse cx={-5} cy={-9} rx={5} ry={3} fill="rgba(255,255,255,.75)" />
      </motion.g>
      {legal ? <circle r={22} fill="transparent" /> : null}
    </motion.g>
  );
}
