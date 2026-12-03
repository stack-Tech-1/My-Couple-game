/**
 * Tank Clash: the rules, with no drawing in them. Seeded and step-based, so the same code can
 * later run a shared match for couples and friends on a game server. The yard is the Apapa
 * container yard seen from above: containers bounce shells, barriers and crates break.
 */

export const W = 440;
export const H = 660;
/** A tank's size (radius) and a shell's. */
export const R = 14;
const SR = 4;
const SHELL_SPEED = 235;
export const ROUND_SECONDS = 90;
export const HP = 3;
/** Bounces a shell makes before it fizzles. */
const BOUNCES = 2;

export type Level = "easy" | "medium" | "hard";
export const LEVELS: { id: Level; name: string; about: string }[] = [
  { id: "easy", name: "Beginner", about: "Slow to shoot and easy to fool." },
  { id: "medium", name: "Steady", about: "Dodges some of your shells and shoots back." },
  { id: "hard", name: "Boss", about: "Leads its shots and dodges almost everything." },
];
export const isLevel = (m: string): m is Level => m === "easy" || m === "medium" || m === "hard";
/** How each level's computer tanks play: aim error, seconds before shooting, dodge chance, reload. */
const BOT: Record<Level, { err: number; react: number; dodge: number; cd: number }> = {
  easy: { err: 0.46, react: 1.4, dodge: 0.5, cd: 3.4 },
  medium: { err: 0.27, react: 0.95, dodge: 0.8, cd: 2.5 },
  hard: { err: 0.1, react: 0.5, dodge: 0.97, cd: 1.6 },
};
const MULT: Record<Level, number> = { easy: 1, medium: 1.5, hard: 2 };

export type Rect = { x: number; y: number; w: number; h: number };
export type Box = Rect & { look: string };
export type PropKind = "drums" | "cement" | "forklift" | "cable";
export type Prop = Rect & { kind: PropKind };
export type Breakable = Rect & { id: number; kind: "barrier" | "crate"; hp: number };
export type Slick = { x: number; y: number; r: number };
export type PickKind = "fix" | "bolt" | "tri" | "shield";

export type Tank = {
  id: number;
  name: string;
  team: number;
  look: string;
  bot: boolean;
  x: number;
  y: number;
  /** Hull and turret angles. */
  a: number;
  ta: number;
  hp: number;
  /** Seconds until it can fire again, of blinking after a hit, of speed, shield. */
  cd: number;
  safe: number;
  fast: number;
  shield: number;
  /** Triple shots left. */
  tri: number;
  hits: number;
  kos: number;
  vx: number;
  vy: number;
  // Computer tanks only.
  think: number;
  path: number[];
  sees: number;
  dodge: boolean | null;
};
export type Shell = { id: number; x: number; y: number; vx: number; vy: number; b: number; by: number; t: number };
export type Pickup = { id: number; x: number; y: number; kind: PickKind };
export type TankState = {
  level: Level;
  time: number;
  tanks: Tank[];
  shells: Shell[];
  pickups: Pickup[];
  walls: Breakable[];
  nextPickup: number;
  rng: number;
  nid: number;
  over: boolean;
  /** The winning team, or null for a draw. */
  winner: number | null;
};
/** One player's controls this frame: drive direction (-1 to 1), where they aim (null: auto), fire. */
export type Input = { x: number; y: number; aim: number | null; fire: boolean };
export type TankEvent =
  | { kind: "fire"; tank: number; x: number; y: number; a: number }
  | { kind: "bounce"; x: number; y: number }
  | { kind: "hit"; tank: number; by: number; x: number; y: number; out: boolean }
  | { kind: "blocked"; tank: number; x: number; y: number }
  | { kind: "break"; what: "barrier" | "crate"; x: number; y: number; gone: boolean }
  | { kind: "pick"; tank: number; what: PickKind; x: number; y: number }
  | { kind: "over"; winner: number | null };

// ---------- the yard

/** Half the yard; the other half is the same turned round, so every corner is fair. */
const HALF_BOXES: Box[] = [
  { x: 60, y: 70, w: 84, h: 36, look: "red" },
  { x: 206, y: 40, w: 36, h: 84, look: "blue" },
  { x: 300, y: 96, w: 84, h: 36, look: "green" },
  { x: 56, y: 170, w: 36, h: 84, look: "orange" },
  { x: 150, y: 190, w: 84, h: 36, look: "purple" },
  { x: 330, y: 190, w: 36, h: 84, look: "teal" },
  { x: 80, y: 276, w: 84, h: 36, look: "yellow" },
];
const HALF_PROPS: Prop[] = [
  { x: 150, y: 8, w: 36, h: 30, kind: "cement" },
  { x: 250, y: 40, w: 30, h: 32, kind: "drums" },
  { x: 270, y: 252, w: 30, h: 29, kind: "cable" },
];
const HALF_WALLS: Omit<Breakable, "id">[] = [
  { x: 96, y: 200, w: 50, h: 24, kind: "barrier", hp: 2 },
  { x: 246, y: 100, w: 50, h: 24, kind: "barrier", hp: 2 },
  { x: 110, y: 130, w: 28, h: 30, kind: "crate", hp: 1 },
];
const turn180 = <T extends Rect>(r: T): T => ({ ...r, x: W - r.x - r.w, y: H - r.y - r.h });
const BOX_LOOKS = ["red", "blue", "green", "orange", "purple", "teal", "yellow", "grey"];
export const BOXES: Box[] = [...HALF_BOXES, ...HALF_BOXES.map((b, i) => ({ ...turn180(b), look: BOX_LOOKS[(i + 3) % BOX_LOOKS.length]! }))];
export const PROPS: Prop[] = [...HALF_PROPS, ...HALF_PROPS.map(turn180), { x: 196, y: 311, w: 48, h: 37, kind: "forklift" }];
export const SLICKS: Slick[] = [
  { x: 290, y: 300, r: 26 },
  { x: W - 290, y: H - 300, r: 26 },
];
const HARD: Rect[] = [...BOXES, ...PROPS];

/** Where tanks start: you first (bottom left), then the corners, then the sides. */
const SPAWNS: [number, number][] = [
  [28, 632],
  [412, 28],
  [28, 28],
  [412, 632],
  [28, 420],
  [412, 240],
];
export const LOOKS = ["yellow", "red", "blue", "green", "purple", "cream"];
export const BOT_NAMES = ["Sule", "Bisi", "Emeka", "Kunle", "Zainab"];

// ---------- small helpers

const norm = (d: number) => Math.atan2(Math.sin(d), Math.cos(d));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The run's dice: a seeded generator whose state lives in the game state, so a saved game carries on the same. */
function rand(s: TankState) {
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (s: TankState, a: number, b: number) => a + rand(s) * (b - a);
function hashSeed(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h | 0;
}

const touches = (x: number, y: number, r: number, q: Rect) => {
  const nx = clamp(x, q.x, q.x + q.w);
  const ny = clamp(y, q.y, q.y + q.h);
  return Math.hypot(x - nx, y - ny) < r;
};
const standing = (s: TankState) => s.walls.filter((w) => w.hp > 0);
const solids = (s: TankState): Rect[] => [...HARD, ...standing(s)];
const outside = (x: number, y: number, r: number) => x < r || y < r || x > W - r || y > H - r;
export const blocked = (s: TankState, x: number, y: number, r: number) => outside(x, y, r) || solids(s).some((q) => touches(x, y, r, q));

/** Push a tank out of anything it has driven into. */
function settle(s: TankState, k: Tank) {
  const all = solids(s);
  for (let i = 0; i < 2; i++)
    for (const q of all) {
      const nx = clamp(k.x, q.x, q.x + q.w);
      const ny = clamp(k.y, q.y, q.y + q.h);
      const dx = k.x - nx;
      const dy = k.y - ny;
      const d = Math.hypot(dx, dy);
      if (d < R) {
        if (d > 0) {
          k.x = nx + (dx / d) * R;
          k.y = ny + (dy / d) * R;
        } else k.y = q.y - R;
      }
    }
  k.x = clamp(k.x, R, W - R);
  k.y = clamp(k.y, R, H - R);
}

/** Can a sees b? Barriers and crates don't hide you (shells break them), containers do. */
function sight(a: { x: number; y: number }, b: { x: number; y: number }) {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.ceil(d / 7);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    if (HARD.some((q) => touches(x, y, SR + 2, q))) return false;
  }
  return true;
}

// ---------- the driving map: a coarse grid the computer tanks find their way around

const C = 10;
const GW = W / C;
const GH = H / C;
const grids = new Map<string, boolean[]>();
function grid(s: TankState): boolean[] {
  const key = standing(s)
    .map((w) => w.id)
    .join(",");
  const had = grids.get(key);
  if (had) return had;
  const free: boolean[] = [];
  for (let r = 0; r < GH; r++) for (let c = 0; c < GW; c++) free.push(!blocked(s, (c + 0.5) * C, (r + 0.5) * C, R + 0.2));
  // Only places you can actually drive to from your corner.
  const start = Math.floor(SPAWNS[0]![1] / C) * GW + Math.floor(SPAWNS[0]![0] / C);
  const seen = new Set([start]);
  const q = [start];
  while (q.length) {
    const i = q.pop()!;
    const x = i % GW;
    const y = (i / GW) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const X = x + dx;
      const Y = y + dy;
      const n = Y * GW + X;
      if (X >= 0 && Y >= 0 && X < GW && Y < GH && free[n] && !seen.has(n)) {
        seen.add(n);
        q.push(n);
      }
    }
  }
  const out = free.map((_, i) => seen.has(i));
  if (grids.size > 40) grids.clear();
  grids.set(key, out);
  return out;
}
const cellX = (i: number) => ((i % GW) + 0.5) * C;
const cellY = (i: number) => (((i / GW) | 0) + 0.5) * C;
function nearest(free: boolean[], x: number, y: number) {
  let best = -1;
  let bd = Infinity;
  for (let i = 0; i < free.length; i++)
    if (free[i]) {
      const d = Math.hypot(cellX(i) - x, cellY(i) - y);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
  return best;
}
function route(s: TankState, k: Tank, tx: number, ty: number) {
  const free = grid(s);
  const a = nearest(free, k.x, k.y);
  const e = nearest(free, tx, ty);
  if (a < 0 || e < 0) return [];
  const from = new Int32Array(GW * GH).fill(-2);
  from[a] = -1;
  const q = [a];
  for (let h = 0; h < q.length; h++) {
    const c = q[h]!;
    if (c === e) break;
    const x = c % GW;
    const y = (c / GW) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const X = x + dx;
      const Y = y + dy;
      if (X < 0 || Y < 0 || X >= GW || Y >= GH) continue;
      const n = Y * GW + X;
      if (free[n] && from[n] === -2) {
        from[n] = c;
        q.push(n);
      }
    }
  }
  const out: number[] = [];
  let c = from[e] === -2 ? a : e;
  while (c !== a && c >= 0) {
    out.unshift(c);
    c = from[c]!;
  }
  return out;
}
/** For tests and the map check: the yard as text, # where a tank can't go. */
export function yardMap(s: TankState) {
  const free = grid(s);
  let o = "";
  for (let r = 0; r < GH; r++) {
    for (let c = 0; c < GW; c++) o += free[r * GW + c] ? "." : "#";
    o += "\n";
  }
  return o;
}

// ---------- a new game

export type Player = { name: string; team: number; bot: boolean; /** Paint colour; by spawn order when absent. */ look?: string };
/** Solo: you against three computer tanks, every tank for itself. */
export const soloRoster = (myName: string): Player[] => [{ name: myName, team: 0, bot: false }, ...BOT_NAMES.slice(0, 3).map((name, i) => ({ name, team: i + 1, bot: true }))];

export function newTank(seed: string, level: Level, players: Player[], seconds = ROUND_SECONDS): TankState {
  const s: TankState = { level, time: seconds, tanks: [], shells: [], pickups: [], walls: [], nextPickup: 6, rng: hashSeed(seed), nid: 1, over: false, winner: null };
  s.walls = [...HALF_WALLS, ...HALF_WALLS.map(turn180)].map((w) => ({ ...w, id: s.nid++ }));
  s.tanks = players.slice(0, SPAWNS.length).map((p, i) => {
    const [x, y] = SPAWNS[i]!;
    const a = y > H / 2 ? -Math.PI / 2 : Math.PI / 2;
    return { id: i, name: p.name, team: p.team, look: p.look ?? LOOKS[i]!, bot: p.bot, x, y, a, ta: a, hp: HP, cd: p.bot ? 1.8 : 0.3, safe: 2, fast: 0, shield: 0, tri: 0, hits: 0, kos: 0, vx: 0, vy: 0, think: 0, path: [], sees: 0, dodge: null };
  });
  return s;
}

// ---------- one frame

const foes = (a: Tank, b: Tank) => a.team !== b.team;

function fire(s: TankState, k: Tank, a: number, ev: TankEvent[]) {
  if (k.cd > 0 || !k.hp) return;
  if (s.shells.filter((t) => t.by === k.id).length >= (k.tri ? 9 : 3)) return;
  k.cd = k.bot ? BOT[s.level].cd * between(s, 0.85, 1.2) : 0.5;
  for (const o of k.tri ? [-0.2, 0, 0.2] : [0]) {
    const c = Math.cos(a + o);
    const n = Math.sin(a + o);
    // Up against a wall: the shell starts just in front of the tank instead.
    let d = 24;
    while (d > 6 && blocked(s, k.x + c * d, k.y + n * d, SR)) d -= 4;
    s.shells.push({ id: s.nid++, x: k.x + c * d, y: k.y + n * d, vx: c * SHELL_SPEED, vy: n * SHELL_SPEED, b: BOUNCES, by: k.id, t: 4 });
  }
  if (k.tri) k.tri--;
  ev.push({ kind: "fire", tank: k.id, x: k.x + Math.cos(a) * 24, y: k.y + Math.sin(a) * 24, a });
}

function onSlick(k: Tank) {
  return SLICKS.some((q) => Math.hypot(q.x - k.x, q.y - k.y) < q.r * 0.85);
}

function drive(s: TankState, k: Tank, dx: number, dy: number, dt: number) {
  const m = Math.hypot(dx, dy);
  if (m < 0.15) return;
  const want = Math.atan2(dy, dx);
  const turn = norm(want - k.a);
  k.a += clamp(turn, -7.5 * dt, 7.5 * dt);
  const sp = (k.fast > 0 ? 150 : 104) * (onSlick(k) ? 0.5 : 1) * Math.min(1, m) * (Math.abs(turn) > 1.3 ? 0.3 : 1);
  k.x += Math.cos(k.a) * sp * dt;
  k.y += Math.sin(k.a) * sp * dt;
  settle(s, k);
}
function aimAt(k: Tank, want: number, dt: number, speed: number) {
  const d = norm(want - k.ta);
  k.ta += clamp(d, -speed * dt, speed * dt);
  return Math.abs(d);
}
/** The closest enemy you can see, for auto-aim. */
function target(s: TankState, k: Tank, range: number) {
  return s.tanks
    .filter((o) => foes(o, k) && o.hp && Math.hypot(o.x - k.x, o.y - k.y) < range && sight(k, o))
    .sort((a, b) => Math.hypot(a.x - k.x, a.y - k.y) - Math.hypot(b.x - k.x, b.y - k.y))[0];
}

function bot(s: TankState, k: Tank, dt: number, ev: TankEvent[]) {
  const lv = BOT[s.level];
  k.think -= dt;
  // A shell coming straight at it?
  const threat = s.shells.find((t) => {
    const by = s.tanks[t.by];
    if (!by || !foes(by, k)) return false;
    const dx = k.x - t.x;
    const dy = k.y - t.y;
    const d = Math.hypot(dx, dy);
    return d < 105 && (dx * t.vx + dy * t.vy) / (d * SHELL_SPEED) > 0.88;
  });
  const enemies = s.tanks.filter((o) => foes(o, k) && o.hp).sort((a, b) => Math.hypot(a.x - k.x, a.y - k.y) - Math.hypot(b.x - k.x, b.y - k.y));
  const f = enemies.find((o) => Math.hypot(o.x - k.x, o.y - k.y) < 300 && sight(k, o));
  if (f) {
    k.sees += dt;
    const d = Math.hypot(f.x - k.x, f.y - k.y);
    // The Boss leads its shots: it aims where you'll be.
    const lead = lv.err < 0.15 ? (d / SHELL_SPEED) * 0.7 : 0;
    const off = aimAt(k, Math.atan2(f.y + f.vy * lead - k.y, f.x + f.vx * lead - k.x), dt, 4.5);
    if (k.sees > lv.react && off < 0.16) fire(s, k, k.ta + between(s, -1, 1) * lv.err, ev);
  } else {
    k.sees = 0;
    aimAt(k, k.a, dt, 3);
  }
  if (threat) {
    k.dodge ??= rand(s) < lv.dodge;
    if (k.dodge) {
      const side = (k.x - threat.x) * threat.vy - (k.y - threat.y) * threat.vx > 0 ? 1 : -1;
      k.path = [];
      drive(s, k, (threat.vy * side) / SHELL_SPEED, (-threat.vx * side) / SHELL_SPEED, dt);
      return;
    }
  } else k.dodge = null;
  if (k.think <= 0 || !k.path.length) {
    k.think = between(s, 0.8, 1.5);
    const p = s.pickups.length && (k.hp < HP || rand(s) < 0.5) ? s.pickups[0]! : null;
    let goal: { x: number; y: number } | undefined = p ?? enemies[Math.floor(rand(s) * Math.min(2, enemies.length))];
    if (f && !p) goal = { x: f.x + between(s, -110, 110), y: f.y + between(s, -110, 110) };
    if (goal) k.path = route(s, k, goal.x, goal.y);
  }
  const n = k.path[0];
  if (n != null) {
    const x = cellX(n);
    const y = cellY(n);
    if (Math.hypot(x - k.x, y - k.y) < 7) k.path.shift();
    else drive(s, k, (x - k.x) / 6, (y - k.y) / 6, dt);
  }
}

function hit(s: TankState, k: Tank, t: Shell, ev: TankEvent[]) {
  if (k.safe > 0 || k.shield > 0) {
    ev.push({ kind: "blocked", tank: k.id, x: t.x, y: t.y });
    return;
  }
  k.hp--;
  k.safe = 2.2;
  const by = s.tanks[t.by];
  if (by) {
    by.hits++;
    if (!k.hp) by.kos++;
  }
  ev.push({ kind: "hit", tank: k.id, by: t.by, x: k.x, y: k.y, out: !k.hp });
}

const PICKS: PickKind[] = ["fix", "bolt", "tri", "shield"];

/** Move the game on by `dt` seconds. Changes `s` in place and says what happened. */
export function step(s: TankState, inputs: Record<number, Input>, dt: number): TankEvent[] {
  const ev: TankEvent[] = [];
  if (s.over) return ev;
  s.time = Math.max(0, s.time - dt);
  s.nextPickup -= dt;
  for (const k of s.tanks) {
    if (!k.hp) continue;
    const ox = k.x;
    const oy = k.y;
    k.cd -= dt;
    k.safe -= dt;
    k.fast -= dt;
    k.shield -= dt;
    if (k.bot) bot(s, k, dt, ev);
    else {
      const i = inputs[k.id] ?? { x: 0, y: 0, aim: null, fire: false };
      drive(s, k, i.x, i.y, dt);
      if (i.aim != null) {
        if (i.fire) k.ta = i.aim;
        else aimAt(k, i.aim, dt, 14);
      } else {
        const v = target(s, k, 260);
        aimAt(k, v ? Math.atan2(v.y - k.y, v.x - k.x) : k.a, dt, 8);
      }
      if (i.fire) fire(s, k, k.ta, ev);
    }
    k.vx = (k.x - ox) / dt;
    k.vy = (k.y - oy) / dt;
    // Tanks shove each other apart.
    for (const o of s.tanks)
      if (o !== k && o.hp) {
        const dx = k.x - o.x;
        const dy = k.y - o.y;
        const d = Math.hypot(dx, dy);
        if (d < R * 2 && d > 0) {
          const m = (R * 2 - d) / 2;
          k.x += (dx / d) * m;
          k.y += (dy / d) * m;
          settle(s, k);
        }
      }
    s.pickups = s.pickups.filter((p) => {
      if (Math.hypot(p.x - k.x, p.y - k.y) > R + 11) return true;
      if (p.kind === "fix") k.hp = Math.min(HP, k.hp + 1);
      if (p.kind === "bolt") k.fast = 5;
      if (p.kind === "tri") k.tri = 3;
      if (p.kind === "shield") k.shield = 5;
      ev.push({ kind: "pick", tank: k.id, what: p.kind, x: p.x, y: p.y });
      return false;
    });
  }

  // Shells: three small moves a frame so they never skip through a thin wall.
  for (const t of s.shells) {
    t.t -= dt;
    for (let n = 0; n < 3 && t.t > 0; n++) {
      const h = dt / 3;
      const nx = t.x + t.vx * h;
      const ny = t.y + t.vy * h;
      const wall = standing(s).find((q) => touches(nx, ny, SR, q));
      if (wall) {
        wall.hp--;
        t.t = 0;
        ev.push({ kind: "break", what: wall.kind, x: wall.x + wall.w / 2, y: wall.y + wall.h / 2, gone: wall.hp <= 0 });
        // A broken crate leaves something behind.
        if (wall.hp <= 0 && wall.kind === "crate") s.pickups.push({ id: s.nid++, x: wall.x + wall.w / 2, y: wall.y + wall.h / 2, kind: PICKS[Math.floor(rand(s) * PICKS.length)]! });
        break;
      }
      let bounced = false;
      if (blocked(s, nx, t.y, SR)) {
        t.vx *= -1;
        bounced = true;
      } else t.x = nx;
      if (blocked(s, t.x, ny, SR)) {
        t.vy *= -1;
        bounced = true;
      } else t.y = ny;
      if (bounced) {
        t.b--;
        if (t.b < 0) t.t = 0;
        else ev.push({ kind: "bounce", x: t.x, y: t.y });
      }
      for (const k of s.tanks) {
        const by = s.tanks[t.by];
        if (t.t > 0 && k.hp && by && foes(k, by) && Math.hypot(k.x - t.x, k.y - t.y) < R + SR - 1) {
          hit(s, k, t, ev);
          t.t = 0;
        }
      }
    }
  }
  s.shells = s.shells.filter((t) => t.t > 0);

  // A new pickup every few seconds, away from everyone.
  if (s.nextPickup <= 0 && s.pickups.length < 2) {
    s.nextPickup = 7;
    const free = grid(s);
    for (let i = 0; i < 40; i++) {
      const c = Math.floor(rand(s) * free.length);
      if (!free[c]) continue;
      const x = cellX(c);
      const y = cellY(c);
      if (s.tanks.some((k) => k.hp && Math.hypot(k.x - x, k.y - y) < 90)) continue;
      if (SLICKS.some((q) => Math.hypot(q.x - x, q.y - y) < q.r + 10)) continue;
      s.pickups.push({ id: s.nid++, x, y, kind: PICKS[Math.floor(rand(s) * PICKS.length)]! });
      break;
    }
  }

  // Over when one side is left, the clock runs out, or (on your own) you're out.
  const up = s.tanks.filter((k) => k.hp);
  const sides = new Set(up.map((k) => k.team));
  const me = s.tanks.find((k) => !k.bot);
  if (sides.size < 2 || s.time <= 0 || (me && !me.hp && s.tanks.every((k) => k.bot || !k.hp))) {
    s.over = true;
    // Most armour left wins; a tie is a draw.
    const teams = [...new Set(s.tanks.map((k) => k.team))];
    const armour = (t: number) => s.tanks.filter((k) => k.team === t).reduce((a, k) => a + k.hp, 0);
    const top = Math.max(...teams.map(armour));
    const best = teams.filter((t) => armour(t) === top);
    s.winner = best.length === 1 && top > 0 ? best[0]! : null;
    ev.push({ kind: "over", winner: s.winner });
  }
  return ev;
}

/** Where a shell fired from here would go, bounces and all: the dotted aim line. */
export function trace(s: TankState, x: number, y: number, a: number): [number, number][] {
  const pts: [number, number][] = [[x, y]];
  let vx = Math.cos(a) * 4;
  let vy = Math.sin(a) * 4;
  let b = BOUNCES;
  for (let i = 0; i < 190; i++) {
    let turned = false;
    if (blocked(s, x + vx, y, SR)) {
      vx *= -1;
      turned = true;
    } else x += vx;
    if (blocked(s, x, y + vy, SR)) {
      vy *= -1;
      turned = true;
    } else y += vy;
    if (turned) {
      pts.push([x, y]);
      if (--b < 0) break;
    }
  }
  pts.push([x, y]);
  return pts;
}

/** Where a tank's shell leaves the barrel (pulled in when it's up against a wall). */
export function muzzle(s: TankState, k: Tank): [number, number] {
  let d = 24;
  while (d > 6 && blocked(s, k.x + Math.cos(k.ta) * d, k.y + Math.sin(k.ta) * d, SR)) d -= 4;
  return [k.x + Math.cos(k.ta) * d, k.y + Math.sin(k.ta) * d];
}

/** The score for one player: hits and knockouts, and a big bonus for winning with armour and time left. Harder levels pay more. */
export function scoreOf(s: TankState, id = 0) {
  const k = s.tanks[id];
  if (!k) return 0;
  const won = s.over && s.winner === k.team;
  const base = k.hits * 100 + k.kos * 250 + (won ? 1000 + k.hp * 200 + Math.ceil(s.time) * 10 : 0);
  return Math.round(base * MULT[s.level]);
}
/** The most anyone could score: every hit, every knockout and a perfect win, on Boss. */
export const MAX_SCORE = Math.round((3 * HP * 100 + 3 * 250 + 1000 + HP * 200 + ROUND_SECONDS * 10) * MULT.hard);

