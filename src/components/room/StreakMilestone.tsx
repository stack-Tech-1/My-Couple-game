"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/design/Modal";
import { STREAK_MILESTONES } from "@/lib/together/now-types";
import { SharePoster } from "./SharePoster";

const SAID: Record<number, string> = {
  7: "A whole week, every single day. That's a habit now.",
  30: "A month of showing up for each other. The plant in Our place has grown tall.",
  100: "A hundred days. The plant in Our place has flowered.",
  365: "A full year of days together. There's nothing quite like it.",
};

/** A streak milestone (7, 30, 100, 365 days): celebrated once, with a poster to share. */
export function StreakMilestone({ roomId, streak }: { roomId: string; streak: number }) {
  const [open, setOpen] = useState(false);
  const hit = (STREAK_MILESTONES as readonly number[]).includes(streak) ? streak : null;
  const key = `amah:milestone:${roomId}:${hit}`;
  useEffect(() => {
    if (!hit) return;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, String(Date.now()));
    } catch {
      return;
    }
    setOpen(true);
  }, [hit, key]);
  if (!hit) return null;
  return (
    <Modal open={open} onClose={() => setOpen(false)} title={`${hit} days in a row`} description={SAID[hit]}>
      <div className="flex justify-center py-2">
        <SharePoster roomId={roomId} label="Share our streak" variant="accent" />
      </div>
    </Modal>
  );
}
