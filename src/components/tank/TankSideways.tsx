"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Tank Clash sideways: full screen and turned to landscape, like Mama Put. Wraps the arena so a
 * match stays sideways between rounds (the arena itself is remade each round). Upright is still
 * there for anyone who'd rather hold the phone that way.
 */
type Sideways = {
  /** Playing sideways now. */
  side: boolean;
  /** Sideways, but the phone is held upright (an iPhone can't turn it for us). */
  turn: boolean;
  enter: () => void;
  leave: () => void;
};

const Ctx = createContext<Sideways | null>(null);
export const useSideways = () => useContext(Ctx);

const coarse = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

export function TankSideways({ active = true, children }: { active?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [side, setSide] = useState(false);
  const [portrait, setPortrait] = useState(false);
  const usedFull = useRef(false);

  const leave = useCallback(() => {
    try {
      (screen.orientation as ScreenOrientation & { unlock?: () => void }).unlock?.();
      if (document.fullscreenElement) void document.exitFullscreen();
    } catch {
      // Already out.
    }
    usedFull.current = false;
    setSide(false);
  }, []);

  const enter = useCallback(async () => {
    try {
      const el = box.current;
      if (el && !document.fullscreenElement && el.requestFullscreen) {
        await el.requestFullscreen({ navigationUI: "hide" });
        usedFull.current = true;
      }
      // Android turns the screen for us; browsers that can't just carry on.
      await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape");
    } catch {
      // No full screen or lock here (an iPhone): the "turn your phone" screen does the job.
    }
    setSide(true);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(orientation: portrait)");
    const on = () => setPortrait(coarse() && mq.matches);
    on();
    mq.addEventListener("change", on);
    // Leaving full screen (the phone's back button) goes back to upright.
    const fs = () => {
      if (!document.fullscreenElement && usedFull.current) {
        usedFull.current = false;
        setSide(false);
      }
    };
    document.addEventListener("fullscreenchange", fs);
    return () => {
      mq.removeEventListener("change", on);
      document.removeEventListener("fullscreenchange", fs);
    };
  }, []);

  // The match is over (or the game closes): back to the page.
  useEffect(() => {
    if (!active && side) leave();
  }, [active, side, leave]);
  useEffect(() => () => leave(), [leave]);

  // Without real full screen (an iPhone), the page mustn't scroll under the yard.
  useEffect(() => {
    if (!side) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, [side]);

  return (
    <Ctx.Provider value={{ side, turn: side && portrait, enter: () => void enter(), leave }}>
      <div ref={box}>{children}</div>
    </Ctx.Provider>
  );
}
