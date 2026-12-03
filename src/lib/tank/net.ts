/**
 * Tank Clash between phones: what the game server (workers/tank) and the phones say to each
 * other, and the signed passes Amah hands out. No Node or browser-only code, so the server,
 * the Next.js side and the phones all share it.
 *
 * - A ticket lets one player into one round. Amah signs it; the game server checks it.
 * - A result says how a round ended. The game server signs it; Amah checks it before it counts.
 * Both are `base64url(json).base64url(hmac-sha256)` with the shared TANK_SECRET.
 */
import { type Level, type Pickup, type Player, type TankEvent, type TankState } from "@/lib/solo/games/tank";

export type TankMode = "versus" | "team";
export const TANK_MODES: readonly TankMode[] = ["versus", "team"];
/** Rounds needed to win the match, and the most rounds a match can run to (draws happen). */
export const TANK_WINS = 3;
export const TANK_MAX_ROUNDS = 7;
/** The computer tanks in Same side and Two teams play at Steady. */
export const TEAM_BOT_LEVEL: Level = "medium";
export type Ticket = {
  /** Session id and round number: together they name the match on the server. */
  sid: string;
  r: number;
  /** The session's secret key (never shown to the phones' game view). */
  k: string;
  /** Which player this is, and everyone's names in order. */
  slot: number;
  names: string[];
  mode: TankMode;
  /** Unix seconds. */
  exp: number;
};
export type RoundStat = { hits: number; kos: number; hp: number };
export type RoundResult = {
  k: string;
  r: number;
  /** The winning side, or null for a draw. */
  w: number | null;
  /** Each player's round, in slot order. */
  st: RoundStat[];
};

/** Two teams: which side each spawn point (in order) belongs to. Side 0 starts along the bottom. */
const SIDE_OF_SPAWN = [0, 1, 1, 0, 0, 1];
/** Two teams: gold-ish tanks against blue-ish ones, so a glance says who's with you. */
const SIDE_LOOKS = [
  ["yellow", "green", "cream"],
  ["blue", "purple", "red"],
];
export const SIDE_NAMES = ["Gold team", "Blue team"];
export const TEAM_BOTS = ["Sule", "Bisi", "Emeka"];

/**
 * Who's in the yard, in spawn order (a tank's id is its place in this list), and which tank
 * each player drives.
 * - Against each other / everyone for themselves: every player on their own side.
 * - Same side (two players): you two along the bottom, two Steady computer tanks along the top.
 * - Two teams (three or more): players alternate sides; an odd one out gets a computer tank
 *   on the smaller side.
 */
export function tankRoster(names: string[], mode: TankMode): { players: Player[]; slots: number[] } {
  const n = Math.max(2, Math.min(6, names.length));
  const named = Array.from({ length: n }, (_, i) => names[i] ?? `Player ${i + 1}`);
  if (mode === "versus") return { players: named.map((name, i) => ({ name, team: i, bot: false })), slots: named.map((_, i) => i) };
  if (n === 2)
    return {
      players: [
        { name: named[0]!, team: 0, bot: false },
        { name: TEAM_BOTS[0]!, team: 1, bot: true },
        { name: TEAM_BOTS[1]!, team: 1, bot: true },
        { name: named[1]!, team: 0, bot: false },
      ],
      slots: [0, 3],
    };
  const total = n % 2 ? n + 1 : n;
  const queue = [named.map((_, i) => i).filter((i) => i % 2 === 0), named.map((_, i) => i).filter((i) => i % 2 === 1)];
  const used = [0, 0];
  const players: Player[] = [];
  const slots: number[] = [];
  let bots = 0;
  for (let k = 0; k < total; k++) {
    const side = SIDE_OF_SPAWN[k]!;
    const look = SIDE_LOOKS[side]![used[side]!++]!;
    const who = queue[side]!.shift();
    if (who === undefined) players.push({ name: TEAM_BOTS[bots++]!, team: side, bot: true, look });
    else {
      slots[who] = k;
      players.push({ name: named[who]!, team: side, bot: false, look });
    }
  }
  return { players, slots };
}
/** Which side a player is on: against each other, their own; Same side, 0; two teams, alternating. */
export const sideOfSlot = (mode: TankMode, players: number, slot: number) => (mode === "versus" ? slot : players === 2 ? 0 : slot % 2);
/** The round's seed: the same key and round always build the same yard. */
export const roundSeed = (key: string, round: number) => `${key}:${round}`;

// ---- What the phones and the server send -------------------------------------------------

/** A phone's controls. Sent when they change, at most 15 times a second. */
export type ClientMsg =
  | { t: "in"; x: number; y: number; aim: number | null; hold: boolean }
  /** One shot, now (aim null: at the nearest tank). */
  | { t: "fire"; aim: number | null }
  | { t: "ping"; at: number };

/** Fixed facts about each tank, sent once. */
export type TankInfo = { id: number; name: string; team: number; look: string; bot: boolean };
/** One tank's moving parts: x, y, hull angle, turret angle, armour, shield, blink, speed, triple shots. */
export type TankFrame = [number, number, number, number, number, number, number, number, number];
export type Frame = {
  /** Seconds left. */
  tm: number;
  k: TankFrame[];
  /** Shells: x, y, vx, vy. */
  sh: [number, number, number, number][];
  /** Pickups: id, x, y, kind. */
  p: [number, number, number, Pickup["kind"]][];
  /** Each barrier's and crate's armour, in order. */
  w: number[];
  ev: TankEvent[];
};

export type ServerMsg =
  | { t: "hello"; slot: number; tank: number; tanks: TankInfo[]; frame: Frame }
  /** Waiting for these players to arrive. */
  | { t: "wait"; for: string[] }
  | { t: "count"; n: number }
  | ({ t: "f" } & Frame)
  | { t: "over"; winner: number | null; result: string }
  | { t: "pong"; at: number }
  | { t: "bye"; why: string };

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

export function frameOf(s: TankState, ev: TankEvent[]): Frame {
  return {
    tm: r1(s.time),
    k: s.tanks.map((t) => [r1(t.x), r1(t.y), r2(t.a), r2(t.ta), t.hp, r2(t.shield), r2(t.safe), r2(t.fast), t.tri]),
    sh: s.shells.map((q) => [r1(q.x), r1(q.y), Math.round(q.vx), Math.round(q.vy)]),
    p: s.pickups.map((q) => [q.id, r1(q.x), r1(q.y), q.kind]),
    w: s.walls.map((q) => q.hp),
    ev,
  };
}

/** Put a frame from the server onto a phone's copy of the yard. */
export function applyFrame(s: TankState, f: Frame) {
  s.time = f.tm;
  f.k.forEach(([x, y, a, ta, hp, shield, safe, fast, tri], i) => {
    const t = s.tanks[i];
    if (!t) return;
    Object.assign(t, { x, y, a, ta, hp, shield, safe, fast, tri });
  });
  s.shells = f.sh.map(([x, y, vx, vy], i) => ({ id: i, x, y, vx, vy, b: 0, by: -1, t: 0 }));
  s.pickups = f.p.map(([id, x, y, kind]) => ({ id, x, y, kind }));
  f.w.forEach((hp, i) => {
    const q = s.walls[i];
    if (q) q.hp = hp;
  });
}

const lerpAngle = (a: number, b: number, q: number) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * q;
};
/** Between two frames: tanks glide instead of jumping 15 times a second. */
export function blendFrames(a: Frame, b: Frame, q: number): Frame {
  if (q >= 1 || a.k.length !== b.k.length) return b;
  return {
    ...b,
    k: b.k.map((t, i) => {
      const o = a.k[i]!;
      // A tank that jumped (respawn, or a long gap) isn't blended.
      if (Math.hypot(t[0] - o[0], t[1] - o[1]) > 60) return t;
      return [o[0] + (t[0] - o[0]) * q, o[1] + (t[1] - o[1]) * q, lerpAngle(o[2], t[2], q), lerpAngle(o[3], t[3], q), ...t.slice(4)] as TankFrame;
    }),
    sh: b.sh.map((t) => [t[0] - t[2] * (1 - q) * FRAME_SECONDS, t[1] - t[3] * (1 - q) * FRAME_SECONDS, t[2], t[3]]),
  };
}
/** How often the server sends a frame. */
export const FRAME_SECONDS = 1 / 15;
/** How often the server runs the rules. */
export const TICK_SECONDS = 1 / 30;

// ---- Signing ------------------------------------------------------------------------------

const enc = new TextEncoder();
function b64url(bytes: Uint8Array) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64url(s: string) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
async function key(secret: string) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
export async function signPass(secret: string, body: unknown): Promise<string> {
  const data = b64url(enc.encode(JSON.stringify(body)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key(secret), enc.encode(data)));
  return `${data}.${b64url(sig)}`;
}
/** The pass's contents if the signature is good, otherwise null. */
export async function readPass<T>(secret: string, pass: string): Promise<T | null> {
  const [data, sig] = pass.split(".");
  if (!data || !sig || pass.length > 4000) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await key(secret), unb64url(sig), enc.encode(data));
    if (!ok) return null;
    return JSON.parse(new TextDecoder().decode(unb64url(data))) as T;
  } catch {
    return null;
  }
}
