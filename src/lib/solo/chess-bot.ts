import type { BotLevel } from "./catalog";

/**
 * The chess computer: a small, fast engine of its own, because the rules library the board uses is
 * far too slow to look several moves ahead on a phone. The rules still judge every move it picks.
 */

// 0x88 board: a1 = 0, h8 = 119. Pieces: 1 pawn, 2 knight, 3 bishop, 4 rook, 5 queen, 6 king; black is negative.
const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
type Move = number; // from | to << 7 | promo << 14 | flag << 17 (1 = en passant, 2 = castle, 3 = double step)
const mk = (from: number, to: number, promo = 0, flag = 0): Move => from | (to << 7) | (promo << 14) | (flag << 17);
const from = (m: Move) => m & 127;
const to = (m: Move) => (m >> 7) & 127;
const promoOf = (m: Move) => (m >> 14) & 7;
const flagOf = (m: Move) => (m >> 17) & 7;

const KNIGHT = [33, 31, 18, 14, -33, -31, -18, -14];
const DIAG = [17, 15, -17, -15];
const LINE = [16, -16, 1, -1];
const ALL = [...DIAG, ...LINE];

export type Pos = { b: Int8Array; side: 1 | -1; castle: number; ep: number; kings: [number, number]; keys: string[] };

const LETTER: Record<string, number> = { p: P, n: N, b: B, r: R, q: Q, k: K };
export const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -";

export function fromFen(fen: string): Pos {
  const [rows, side, castle, ep] = fen.split(" ");
  const b = new Int8Array(128);
  const kings: [number, number] = [0, 0];
  rows!.split("/").forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        f += Number(ch);
        continue;
      }
      const white = ch !== ch.toLowerCase();
      const sq = (7 - i) * 16 + f++;
      b[sq] = LETTER[ch.toLowerCase()]! * (white ? 1 : -1);
      if (ch.toLowerCase() === "k") kings[white ? 0 : 1] = sq;
    }
  });
  const c = [..."KQkq"].reduce((a, ch, i) => a | (castle!.includes(ch) ? 1 << i : 0), 0);
  return { b, side: side === "w" ? 1 : -1, castle: c, ep: !ep || ep === "-" ? -1 : sqOf(ep), kings, keys: [] };
}
const sqOf = (s: string) => (Number(s[1]) - 1) * 16 + s.charCodeAt(0) - 97;
const nameOf = (sq: number) => String.fromCharCode(97 + (sq & 7)) + ((sq >> 4) + 1);

function attacked(p: Pos, sq: number, by: 1 | -1): boolean {
  const { b } = p;
  for (const d of [15, 17]) {
    const s = sq - d * by;
    if (!(s & 0x88) && b[s] === P * by) return true;
  }
  for (const d of KNIGHT) if (!((sq + d) & 0x88) && b[sq + d] === N * by) return true;
  for (const d of ALL) if (!((sq + d) & 0x88) && b[sq + d] === K * by) return true;
  for (const d of DIAG)
    for (let s = sq + d; !(s & 0x88); s += d) {
      const x = b[s]! * by;
      if (x === B || x === Q) return true;
      if (x) break;
    }
  for (const d of LINE)
    for (let s = sq + d; !(s & 0x88); s += d) {
      const x = b[s]! * by;
      if (x === R || x === Q) return true;
      if (x) break;
    }
  return false;
}
const inCheck = (p: Pos, side: 1 | -1) => attacked(p, p.kings[side === 1 ? 0 : 1], -side as 1 | -1);

/** Moves that follow how pieces move; some may leave the king in check (`play` finds out). */
function generate(p: Pos, capturesOnly: boolean): Move[] {
  const { b, side } = p;
  const out: Move[] = [];
  for (let s = 0; s < 120; s++) {
    if (s & 0x88) continue;
    const x = b[s]! * side;
    if (x <= 0) continue;
    if (x === P) {
      const last = side === 1 ? 7 : 0;
      const push = (t: number, flag = 0) => {
        if (t >> 4 === last) for (const pr of [Q, N, R, B]) out.push(mk(s, t, pr));
        else out.push(mk(s, t, 0, flag));
      };
      const one = s + 16 * side;
      if (!b[one] && (!capturesOnly || one >> 4 === last)) {
        push(one);
        const two = one + 16 * side;
        if (!capturesOnly && s >> 4 === (side === 1 ? 1 : 6) && !b[two]) push(two, 3);
      }
      for (const d of [15, 17]) {
        const t = s + d * side;
        if (t & 0x88) continue;
        if (b[t]! * side < 0) push(t);
        else if (t === p.ep) push(t, 1);
      }
      continue;
    }
    const slide = x === B || x === R || x === Q;
    for (const d of x === N ? KNIGHT : x === B ? DIAG : x === R ? LINE : ALL)
      for (let t = s + d; !(t & 0x88); t += d) {
        const y = b[t]! * side;
        if (y > 0) break;
        if (y < 0 || !capturesOnly) out.push(mk(s, t));
        if (y < 0 || !slide) break;
      }
    if (x === K && !capturesOnly && s === (side === 1 ? 4 : 116)) {
      const bit = side === 1 ? 0 : 2;
      const opp = -side as 1 | -1;
      if (p.castle & (1 << bit) && !b[s + 1] && !b[s + 2] && b[s + 3] === R * side && !attacked(p, s, opp) && !attacked(p, s + 1, opp)) out.push(mk(s, s + 2, 0, 2));
      if (p.castle & (2 << bit) && !b[s - 1] && !b[s - 2] && !b[s - 3] && b[s - 4] === R * side && !attacked(p, s, opp) && !attacked(p, s - 1, opp)) out.push(mk(s, s - 2, 0, 2));
    }
  }
  return out;
}

type Undo = { m: Move; piece: number; taken: number; takenAt: number; castle: number; ep: number };
const CASTLE_MASK: Record<number, number> = { 0: 2, 4: 3, 7: 1, 112: 8, 116: 12, 119: 4 };

/** Plays a move. Null (and nothing changed) if it leaves your own king in check. */
function play(p: Pos, m: Move): Undo | null {
  const { b, side } = p;
  const f = from(m), t = to(m), flag = flagOf(m);
  const piece = b[f]!;
  const takenAt = flag === 1 ? t - 16 * side : t;
  const u: Undo = { m, piece, taken: b[takenAt]!, takenAt, castle: p.castle, ep: p.ep };
  b[takenAt] = 0;
  b[f] = 0;
  b[t] = promoOf(m) ? promoOf(m) * side : piece;
  if (piece === K * side) p.kings[side === 1 ? 0 : 1] = t;
  if (flag === 2) {
    const right = t > f;
    b[right ? t + 1 : t - 2] = 0;
    b[right ? t - 1 : t + 1] = R * side;
  }
  p.castle &= ~((CASTLE_MASK[f] ?? 0) | (CASTLE_MASK[t] ?? 0));
  p.ep = flag === 3 ? f + 16 * side : -1;
  p.side = -side as 1 | -1;
  if (inCheck(p, side)) {
    undo(p, u);
    return null;
  }
  return u;
}

function undo(p: Pos, u: Undo) {
  const { b } = p;
  const side = -p.side as 1 | -1;
  const f = from(u.m), t = to(u.m);
  b[t] = 0;
  b[f] = u.piece;
  b[u.takenAt] = u.taken;
  if (u.piece === K * side) p.kings[side === 1 ? 0 : 1] = f;
  if (flagOf(u.m) === 2) {
    const right = t > f;
    b[right ? t - 1 : t + 1] = 0;
    b[right ? t + 1 : t - 2] = R * side;
  }
  p.castle = u.castle;
  p.ep = u.ep;
  p.side = side;
}

const keyOf = (p: Pos) => `${p.b.join()}${p.side}${p.castle}`;

/** How many positions are reachable in `depth` moves: proves the rules above are right. */
export function perft(p: Pos, depth: number): number {
  if (!depth) return 1;
  let n = 0;
  for (const m of generate(p, false)) {
    const u = play(p, m);
    if (!u) continue;
    n += perft(p, depth - 1);
    undo(p, u);
  }
  return n;
}

const VALUE = [0, 100, 320, 330, 500, 900, 0];

/** Material, plus the plain sense a club player has: centre, development, king safety, passed pawns. */
function evaluate(p: Pos): number {
  const { b } = p;
  let score = 0;
  let heavy = 0;
  for (let s = 0; s < 120; s++) if (!(s & 0x88) && Math.abs(b[s]!) >= N && Math.abs(b[s]!) <= Q) heavy += VALUE[Math.abs(b[s]!)]!;
  const endgame = heavy < 2600;
  for (let s = 0; s < 120; s++) {
    if (s & 0x88) continue;
    const x = b[s]!;
    if (!x) continue;
    const c = x > 0 ? 1 : -1;
    const t = Math.abs(x);
    const file = s & 7;
    const rank = c === 1 ? s >> 4 : 7 - (s >> 4); // from that side's own back row
    const mid = 3.5 - Math.max(Math.abs(file - 3.5), Math.abs(rank - 3.5)); // 0 at the edge, 3 in the centre
    let v = VALUE[t]!;
    if (t === P) {
      v += rank * (endgame ? 9 : 3) + (file === 3 || file === 4 ? (rank >= 3 ? 22 : rank === 1 ? -12 : 4) : 0);
      let passed = true;
      for (let r = rank + 1; r < 7 && passed; r++)
        for (const df of [-1, 0, 1]) {
          const q = (c === 1 ? r : 7 - r) * 16 + file + df;
          if (!(q & 0x88) && b[q] === -P * c) passed = false;
        }
      if (passed) v += rank * rank * 4;
    } else if (t === N) v += mid * 14 - (rank === 0 ? 14 : 0);
    else if (t === B) v += mid * 7 - (rank === 0 ? 12 : 0);
    else if (t === R) v += rank === 6 ? 20 : 0;
    else if (t === Q) v += endgame ? mid * 5 : rank === 0 ? 0 : -6;
    else if (endgame) v += mid * 10;
    else {
      v += rank === 0 ? (file >= 6 || file <= 2 ? 30 : 0) : -24 * rank;
      for (const d of [15, 16, 17]) if (!((s + d * c) & 0x88) && b[s + d * c] === P * c) v += 9;
    }
    score += v * c;
  }
  return score * p.side;
}

class OutOfTime extends Error {}
type Search = { until: number; now: () => number; nodes: number };

const order = (p: Pos, ms: Move[], first: Move) =>
  ms
    .map((m) => {
      const taken = Math.abs(p.b[to(m)]!);
      return { m, s: m === first ? 1e6 : (taken ? 1000 + VALUE[taken]! * 10 - VALUE[Math.abs(p.b[from(m)]!)]! : 0) + promoOf(m) * 200 };
    })
    .sort((x, y) => y.s - x.s)
    .map((x) => x.m);

/** Plays out captures so it never stops counting halfway through a swap. */
function quiet(p: Pos, alpha: number, beta: number, s: Search): number {
  if ((++s.nodes & 255) === 0 && s.now() > s.until) throw new OutOfTime();
  const stand = evaluate(p);
  if (stand >= beta) return stand;
  if (stand > alpha) alpha = stand;
  for (const m of order(p, generate(p, true), -1)) {
    const u = play(p, m);
    if (!u) continue;
    let v: number;
    try {
      v = -quiet(p, -beta, -alpha, s);
    } finally {
      undo(p, u);
    }
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

function search(p: Pos, depth: number, ply: number, alpha: number, beta: number, s: Search): number {
  if (depth <= 0) return quiet(p, alpha, beta, s);
  if ((++s.nodes & 255) === 0 && s.now() > s.until) throw new OutOfTime();
  const check = inCheck(p, p.side);
  let any = false;
  for (const m of order(p, generate(p, false), -1)) {
    const u = play(p, m);
    if (!u) continue;
    any = true;
    let v: number;
    try {
      v = -search(p, depth - 1, ply + 1, -beta, -alpha, s);
    } finally {
      undo(p, u);
    }
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  if (!any) return check ? -100_000 + ply : 0;
  return alpha;
}

/** The position after these moves ("e2e4", "e7e8q"), remembering earlier ones for repeats. */
export function positionAfter(moves: readonly string[]): Pos {
  const p = fromFen(START);
  for (const lan of moves) {
    p.keys.push(keyOf(p));
    const f = sqOf(lan.slice(0, 2)), t = sqOf(lan.slice(2, 4));
    const m = generate(p, false).find((x) => from(x) === f && to(x) === t && promoOf(x) === (lan[4] ? LETTER[lan[4]]! : 0));
    if (m === undefined || !play(p, m)) throw new Error("bad move list");
  }
  return p;
}

/** How the player to move stands, in hundredths of a pawn, after captures settle. */
export const standing = (moves: readonly string[]): number => quiet(positionAfter(moves), -1e6, 1e6, { until: Infinity, now: () => 0, nodes: 0 });

// How each level thinks. `slip`: how often it plays a move it hasn't thought about.
const LEVELS: Record<BotLevel, { depth: number; ms: number; noise: number; slip: number }> = {
  easy: { depth: 1, ms: 200, noise: 140, slip: 0.3 },
  medium: { depth: 2, ms: 600, noise: 25, slip: 0 },
  hard: { depth: 6, ms: 1100, noise: 4, slip: 0 },
};

export type ChessPick = { kind: "move"; from: string; to: string; promotion?: "q" | "r" | "b" | "n" };

/** The move the computer plays, or null if it has none. */
export function chessBot(moves: readonly string[], level: BotLevel, rand: () => number = Math.random, now: () => number = Date.now): ChessPick | null {
  const p = positionAfter(moves);
  const L = LEVELS[level];
  const legal: { m: Move; v: number; repeat: number }[] = [];
  for (const m of generate(p, false)) {
    const u = play(p, m);
    if (!u) continue;
    const key = keyOf(p);
    legal.push({ m, v: 0, repeat: p.keys.filter((k) => k === key).length });
    undo(p, u);
  }
  if (!legal.length) return null;
  const shape = (m: Move): ChessPick => ({ kind: "move", from: nameOf(from(m)), to: nameOf(to(m)), ...(promoOf(m) ? { promotion: ([, , "n", "b", "r", "q"] as const)[promoOf(m)]! } : {}) });
  if (rand() < L.slip) return shape(legal[Math.floor(rand() * legal.length)]!.m);

  const s: Search = { until: now() + L.ms, now, nodes: 0 };
  let best = order(p, legal.map((x) => x.m), -1)[0]!;
  for (let depth = 1; depth <= L.depth; depth++) {
    let top = -Infinity;
    let pick = best;
    try {
      for (const m of order(p, legal.map((x) => x.m), best)) {
        const u = play(p, m)!;
        let v: number;
        try {
          // The noise makes it less predictable, so every move needs its full score at noisy levels.
          v = -search(p, depth - 1, 1, -1e6, L.noise > 10 ? 1e6 : -top, s);
        } finally {
          undo(p, u);
        }
        // A third repeat is a draw: worth nothing when ahead, welcome when behind.
        const seen = legal.find((x) => x.m === m)!.repeat;
        if (seen >= 2) v = 0;
        else if (seen === 1 && v > 100) v -= 60;
        v += (rand() - 0.5) * L.noise;
        if (v > top) {
          top = v;
          pick = m;
        }
      }
      best = pick;
      if (top > 90_000) break; // a forced mate: no need to look further
    } catch (e) {
      if (!(e instanceof OutOfTime)) throw e;
      // Keep the best from the last full look, or from this one if it beat it.
      if (top > -Infinity && depth > 1) best = pick;
      break;
    }
  }
  return shape(best);
}
