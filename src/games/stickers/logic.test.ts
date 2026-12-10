import { describe, expect, it } from "vitest";
import type { StickerMedia } from "@/lib/chat/types";
import { LEAD_MS, NEXT_AFTER_MS, PICK_MS, ROUNDS, STEP_MS, questionsFor, stickers, type StickersMove, type StickersState } from "./logic";
import { STICKER_QUESTIONS } from "@/content/stickers";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const C = "00000000-0000-4000-8000-00000000000c";
const ROOM = "00000000-0000-4000-8000-0000000000aa";
const starter = (n: number): StickerMedia => ({ sticker_id: `00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`, path: `starter/${"ab".repeat(16)}${n}.webp`, scope: "starter" });

function play(s: StickersState, move: StickersMove, by: string, now: number): StickersState {
  expect(stickers.validateMove(s, move, by, { now }), `${move.type} by ${by.slice(-1)}`).toBe(true);
  return stickers.applyMove(s, move, by, { now });
}

describe("Stickers", () => {
  const start = (players = [A, B, C], kind: "couple" | "friends" = "friends") => stickers.initialState("seed", players, {}, { now: 0, roomId: ROOM, roomKind: kind });

  it("asks only questions meant for this kind of room", () => {
    const couple = new Set(questionsFor(STICKER_QUESTIONS, "couple"));
    const friends = new Set(questionsFor(STICKER_QUESTIONS, "friends"));
    for (const q of start([A, B], "couple").questions) expect(couple.has(q)).toBe(true);
    for (const q of start().questions) expect(friends.has(q)).toBe(true);
    expect(start().questions).toHaveLength(ROUNDS);
  });

  it("keeps picks secret until the reveal, then drops everyone's", () => {
    let s = start();
    s = play(s, { type: "pick", round: 0, sticker: starter(1) }, A, 1000);
    const bView = stickers.viewFor(s, B);
    expect(bView.picked).toEqual([A]);
    expect(JSON.stringify(bView)).not.toContain(starter(1).path);
    expect(stickers.viewFor(s, A).myPick).toEqual(starter(1));

    s = play(s, { type: "pick", round: 0, sticker: starter(2) }, B, 2000);
    s = play(s, { type: "pick", round: 0, sticker: starter(3) }, C, 3000);
    const v = stickers.viewFor(s, B);
    expect(v.phase).toBe("reveal");
    expect(v.reveal!.order.sort()).toEqual([A, B, C].sort());
    expect(v.reveal!.revealAt).toBe(3000 + LEAD_MS);
    expect(v.reveal!.pileAt).toBe(3000 + LEAD_MS + 3 * STEP_MS);
    expect(v.reveal!.nextAt).toBe(v.reveal!.pileAt + NEXT_AFTER_MS);
  });

  it("starts the clock at the first pick, then closes it; whoever didn't pick sits it out", () => {
    let s = start();
    // Nobody has picked: no clock, so slow joiners never miss a question.
    expect(stickers.viewFor(s, A).deadline).toBeNull();
    expect(stickers.validateMove(s, { type: "tick", round: 0 }, B, { now: 10 * PICK_MS })).toBe(false);
    s = play(s, { type: "pick", round: 0, sticker: starter(1) }, A, 60_000);
    expect(stickers.viewFor(s, B).deadline).toBe(60_000 + PICK_MS);
    expect(stickers.validateMove(s, { type: "tick", round: 0 }, B, { now: 60_000 + PICK_MS - 1 })).toBe(false);
    s = play(s, { type: "tick", round: 0 }, B, 60_000 + PICK_MS);
    expect(stickers.viewFor(s, C).reveal!.order).toEqual([A]);
    expect(stickers.validateMove(s, { type: "pick", round: 0, sticker: starter(2) }, B, { now: 60_000 + PICK_MS + 10 })).toBe(false);
  });

  it("opens Next question only a few seconds after the pile is complete", () => {
    let s = start([A, B], "couple");
    s = play(s, { type: "pick", round: 0, sticker: starter(1) }, A, 0);
    s = play(s, { type: "pick", round: 0, sticker: starter(2) }, B, 0);
    const r = stickers.viewFor(s, A).reveal!;
    expect(stickers.validateMove(s, { type: "next", round: 0 }, A, { now: r.pileAt })).toBe(false);
    s = play(s, { type: "next", round: 0 }, B, r.nextAt);
    expect(stickers.viewFor(s, A)).toMatchObject({ index: 1, phase: "pick", myPick: null });
    expect(stickers.viewFor(s, A).history).toHaveLength(1);
  });

  it("counts laughs, one per person, never at yourself", () => {
    let s = start();
    for (const [p, n] of [[A, 1], [B, 2], [C, 3]] as const) s = play(s, { type: "pick", round: 0, sticker: starter(n) }, p, 0);
    const at = stickers.viewFor(s, A).reveal!.pileAt;
    expect(stickers.validateMove(s, { type: "laugh", round: 0, at: A }, A, { now: at })).toBe(false);
    s = play(s, { type: "laugh", round: 0, at: B }, A, at);
    s = play(s, { type: "laugh", round: 0, at: C }, A, at);
    s = play(s, { type: "laugh", round: 0, at: C }, B, at);
    expect(stickers.viewFor(s, A).reveal!.laughs).toEqual({ [A]: 0, [B]: 0, [C]: 2 });
  });

  it("refuses another room's stickers and odd paths", () => {
    const s = start();
    const theirs: StickerMedia = { sticker_id: starter(1).sticker_id, path: "00000000-0000-4000-8000-0000000000bb/stickers/x.webp", scope: "room" };
    const ours: StickerMedia = { ...theirs, path: `${ROOM}/stickers/x.webp` };
    expect(stickers.validateMove(s, { type: "pick", round: 0, sticker: theirs }, A, { now: 0 })).toBe(false);
    expect(stickers.validateMove(s, { type: "pick", round: 0, sticker: { ...starter(1), path: "starter/../secret.webp" } }, A, { now: 0 })).toBe(false);
    expect(stickers.validateMove(s, { type: "pick", round: 0, sticker: ours }, A, { now: 0 })).toBe(true);
  });

  it("ends after the last question with no winner", () => {
    let s = start([A, B], "couple");
    let now = 0;
    for (let i = 0; i < ROUNDS; i++) {
      s = play(s, { type: "pick", round: i, sticker: starter(1) }, A, now);
      s = play(s, { type: "tick", round: i }, A, (now += PICK_MS));
      now = stickers.viewFor(s, A).reveal!.nextAt;
      s = play(s, { type: "next", round: i }, B, now);
    }
    expect(stickers.isOver(s)).toEqual({ over: true, complete: true });
    expect(stickers.viewFor(s, A).history).toHaveLength(ROUNDS);
  });
});
