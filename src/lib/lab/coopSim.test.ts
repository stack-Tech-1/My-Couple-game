import { describe, expect, it } from "vitest";
import { BLOCK, PLAYER, WORLD, billedMessages, moveBlock, pushersNeeded, sample, solidsFor, spawn, step, type Body } from "./coopSim";

const idle = { left: false, right: false, jump: false };
const run = (b: Body, input = idle, frames = 60, others: Parameters<typeof step>[4] = [], blockX: number = BLOCK.startX) => {
  let push: -1 | 0 | 1 = 0;
  for (let i = 0; i < frames; i++) push = step(b, input, 1 / 60, solidsFor(blockX, false), others).push;
  return push;
};

describe("co-op lag test physics", () => {
  it("stands on the floor", () => {
    const b = spawn(0);
    run(b);
    expect(b.y).toBeCloseTo(WORLD.floor - PLAYER.h);
    expect(b.grounded).toBe(true);
  });

  it("cannot clear the tall step alone, but can from a friend's head", () => {
    const b = spawn(0);
    b.x = 900;
    let top = b.y;
    run(b, { ...idle, jump: true }, 1);
    for (let i = 0; i < 60; i++) {
      step(b, idle, 1 / 60, solidsFor(BLOCK.startX, false), []);
      top = Math.min(top, b.y);
    }
    const reach = WORLD.floor - (top + PLAYER.h); // how high the feet got
    expect(reach).toBeLessThan(165);
    expect(reach + PLAYER.h).toBeGreaterThan(165);
  });

  it("lands on another player's head and rides along", () => {
    const b = spawn(0);
    b.x = 300;
    b.y = 300;
    b.vy = 0;
    b.grounded = false;
    const friend = { id: "f", x: 300, y: WORLD.floor - PLAYER.h, dx: 0 };
    run(b, idle, 40, [friend]);
    expect(b.ride).toBe("f");
    expect(b.y).toBeCloseTo(friend.y - PLAYER.h);
    const x0 = b.x;
    run(b, idle, 1, [{ ...friend, dx: 5 }]);
    expect(b.x).toBeCloseTo(x0 + 5);
  });

  it("reports a push against the block and is stopped by it", () => {
    const b = spawn(0);
    b.x = BLOCK.startX - PLAYER.w - 2;
    const push = run(b, { ...idle, right: true }, 10);
    expect(push).toBe(1);
    expect(b.x + PLAYER.w).toBeLessThanOrEqual(BLOCK.startX + 0.001);
  });

  it("only moves the block when enough people push", () => {
    expect(moveBlock(500, [1], 2, 0.1).vx).toBe(0);
    expect(moveBlock(500, [1, 1], 2, 0.1).x).toBeGreaterThan(500);
    expect(moveBlock(BLOCK.maxX, [1, 1], 2, 0.1).x).toBe(BLOCK.maxX);
    expect(pushersNeeded(1)).toBe(1);
    expect(pushersNeeded(4)).toBe(2);
  });

  it("blends between snapshots and holds at the newest", () => {
    const buf = [
      { at: 0, x: 0, y: 0 },
      { at: 100, x: 100, y: 10 },
    ];
    expect(sample(buf, 50)).toEqual({ x: 50, y: 5 });
    expect(sample(buf, 500)).toEqual({ x: 100, y: 10 });
    expect(sample([], 0)).toBeNull();
  });

  it("counts Supabase messages as one send plus one per listener", () => {
    expect(billedMessages(10, 3)).toBe(40);
  });
});
