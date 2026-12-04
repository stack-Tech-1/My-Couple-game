"use client";

import { useEffect } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { sayArrived } from "@/lib/push/actions";

const EVERY_MS = 45_000;
/** Back after this long away counts as "just opened Amah" (for partners who turned that on). */
const AWAY_MS = 3 * 3600_000;
const LAST_HERE = "amah:last-here";

/** True if Amah was last open on this device hours ago. Marks it open now. */
function backAfterAWhile(): boolean {
  try {
    const last = Number(localStorage.getItem(LAST_HERE) ?? 0);
    localStorage.setItem(LAST_HERE, String(Date.now()));
    return last > 0 && Date.now() - last > AWAY_MS;
  } catch {
    return false;
  }
}

/**
 * Tells the server "I'm looking at Amah right now", so notifications skip things this person is
 * already seeing. Writes straight to Supabase (no server round trip), only while the tab is
 * visible, and marks them away the moment it's hidden.
 */
export function Heartbeat({ userId }: { userId: string }) {
  useEffect(() => {
    const sb = supabaseBrowser();
    const beat = (here: boolean) =>
      void sb
        .from("user_presence")
        .upsert({ user_id: userId, seen_at: here ? new Date().toISOString() : new Date(0).toISOString() })
        .then(() => {});
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      // Back after hours away: their partner may want to know.
      if (backAfterAWhile()) void sayArrived();
      beat(true);
      clearInterval(timer);
      timer = setInterval(() => {
        beat(true);
        backAfterAWhile();
      }, EVERY_MS);
    };
    const onVis = () => {
      if (document.visibilityState === "visible") start();
      else {
        clearInterval(timer);
        beat(false);
      }
    };
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", () => beat(false));
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [userId]);
  return null;
}
