"use client";

import { useEffect } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";

const EVERY_MS = 60_000;

/**
 * Records "Amah is open on this person's screen" about once a minute, on every signed-in page.
 * Only the time is stored (for the admin's "On Amah now" and last-active times), never the page.
 * Stops while the tab is hidden.
 */
export function ActivityPing() {
  useEffect(() => {
    const sb = supabaseBrowser();
    const ping = () => void sb.rpc("touch_activity").then(() => {});
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      ping();
      clearInterval(timer);
      timer = setInterval(ping, EVERY_MS);
    };
    const onVis = () => {
      if (document.visibilityState === "visible") start();
      else clearInterval(timer);
    };
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
  return null;
}
