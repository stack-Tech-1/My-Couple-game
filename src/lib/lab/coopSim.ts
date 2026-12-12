/**
 * Live co-op lag test: one plain level and the physics every phone runs for its own player.
 * Plain shapes only. This is a network test, not a game design.
 *
 * World units are pixels on a 2400 x 540 level, y grows downwards, the floor top is y = 500.
 */

export const WORLD = { w: 2400, h: 540, floor: 500 } as const;
export const PLAYER = { w: 36, h: 44 } as const;
export const PHYS = {
  gravity: 2200,
  jump: 760, // about 131 px high: not enough for the 165 px wall alone
  run: 260,
  maxFall: 1100,
  blockSpeed: 120,
} as const;

export type Box = { x: number; y: number; w: number; h: number };

/** Ground, edges and the tall step. The door is added separately while it is shut. */
export const SOLIDS: Box[] = [
  { x: -40, y: 0, w: 40, h: WORLD.h }, // left edge
  { x: WORLD.w, y: 0, w: 40, h: WORLD.h }, // right edge
  { x: -40, y: WORLD.floor, w: WORLD.w + 80, h: 40 }, // floor
  { x: 1000, y: 335, w: 700, h: 165 }, // the tall step: 165 px, needs a friend's head or the block
];

export const BLOCK = { w: 100, h: 90, startX: 560, minX: 0, maxX: 900 } as const; // maxX: flush against the step
export const DOOR: Box = { x: 2100, y: 0, w: 30, h: WORLD.floor };
/** Everyone past this line opens the door; everyone past FINISH_X ends the level. */
export const DOOR_ZONE_X = 1760;
export const FINISH_X = 2180;

export const blockBox = (x: number): Box => ({ x, y: WORLD.floor - BLOCK.h, w: BLOCK.w, h: BLOCK.h });

export type Body = { x: number; y: number; vx: number; vy: number; grounded: boolean; facing: 1 | -1; ride: string | null };
export type Input = { left: boolean; right: boolean; jump: boolean };
/** Another player as this phone sees them right now (smoothed position). */
export type Other = { id: string; x: number; y: number; dx: number };

export const spawn = (slot: number): Body => ({ x: 140 + (slot % 4) * 60, y: WORLD.floor - PLAYER.h, vx: 0, vy: 0, grounded: true, facing: 1, ride: null });

const overlap = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/**
 * One fixed step for this phone's own player. Others are one-way platforms: you can land on a head,
 * jump up through someone, and walk past each other. Returns which way the player is pushing the
 * block (-1, 0, 1) so the host can count pushers.
 */
export function step(b: Body, input: Input, dt: number, solids: Box[], others: Other[]): { push: -1 | 0 | 1 } {
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  b.vx = dir * PHYS.run;
  if (dir) b.facing = dir as 1 | -1;

  // Riding someone's head: move with them.
  if (b.ride) {
    const under = others.find((o) => o.id === b.ride);
    if (under) b.x += under.dx;
  }

  if (input.jump && b.grounded) {
    b.vy = -PHYS.jump;
    b.grounded = false;
    b.ride = null;
  }
  b.vy = Math.min(PHYS.maxFall, b.vy + PHYS.gravity * dt);

  // Horizontal move, then resolve against solids.
  let push: -1 | 0 | 1 = 0;
  b.x += b.vx * dt;
  for (const s of solids) {
    const me = { x: b.x, y: b.y, w: PLAYER.w, h: PLAYER.h };
    if (!overlap(me, s)) continue;
    if (b.vx > 0) b.x = s.x - PLAYER.w;
    else if (b.vx < 0) b.x = s.x + s.w;
    else b.x = b.x + PLAYER.w / 2 < s.x + s.w / 2 ? s.x - PLAYER.w : s.x + s.w;
    if ((s as Box & { block?: true }).block && dir) push = dir as 1 | -1;
  }

  // Vertical move.
  const prevBottom = b.y + PLAYER.h;
  b.y += b.vy * dt;
  b.grounded = false;
  b.ride = null;
  for (const s of solids) {
    const me = { x: b.x, y: b.y, w: PLAYER.w, h: PLAYER.h };
    if (!overlap(me, s)) continue;
    if (b.vy > 0) {
      b.y = s.y - PLAYER.h;
      b.grounded = true;
    } else if (b.vy < 0) b.y = s.y + s.h;
    b.vy = 0;
  }
  // Heads: land only when falling onto them from above.
  if (b.vy >= 0 && !b.grounded) {
    for (const o of others) {
      const top = o.y;
      const bottom = b.y + PLAYER.h;
      const hOverlap = b.x < o.x + PLAYER.w - 6 && b.x + PLAYER.w > o.x + 6;
      // A little slack so a head that rises under you (they jumped) still holds you.
      if (hOverlap && prevBottom <= top + 14 && bottom >= top) {
        b.y = top - PLAYER.h;
        b.vy = 0;
        b.grounded = true;
        b.ride = o.id;
        break;
      }
    }
  }
  if (b.y > WORLD.h + 200) Object.assign(b, spawn(0));
  return { push };
}

/** Host only: how far the block moves this step given everyone's push. */
export function moveBlock(x: number, pushes: number[], needed: number, dt: number): { x: number; vx: number } {
  const right = pushes.filter((p) => p > 0).length;
  const left = pushes.filter((p) => p < 0).length;
  const dir = right >= needed && right > left ? 1 : left >= needed && left > right ? -1 : 0;
  const vx = dir * PHYS.blockSpeed;
  const nx = Math.min(BLOCK.maxX, Math.max(BLOCK.minX, x + vx * dt));
  return { x: nx, vx: nx === x ? 0 : vx };
}

/** How many people must push together: two, unless you are testing alone. */
export const pushersNeeded = (players: number) => Math.min(2, Math.max(1, players));

export const solidsFor = (blockX: number, doorOpen: boolean): Box[] => [
  ...SOLIDS,
  { ...blockBox(blockX), block: true } as Box,
  ...(doorOpen ? [] : [DOOR]),
];

/** Snapshot buffer for smoothing other players: render a little in the past and blend between updates. */
export type Snap = { at: number; x: number; y: number };
export function sample(buf: Snap[], at: number): { x: number; y: number } | null {
  if (buf.length === 0) return null;
  if (at <= buf[0]!.at) return { x: buf[0]!.x, y: buf[0]!.y };
  for (let i = buf.length - 1; i >= 0; i--) {
    const a = buf[i]!;
    if (a.at <= at) {
      const b = buf[i + 1];
      if (!b) return { x: a.x, y: a.y }; // past the newest: hold still rather than guess
      const t = (at - a.at) / (b.at - a.at || 1);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
  }
  return { x: buf[0]!.x, y: buf[0]!.y };
}

/** Supabase bills each broadcast once when sent plus once per phone that receives it. */
export const billedMessages = (sends: number, listeners: number) => sends * (1 + listeners);
