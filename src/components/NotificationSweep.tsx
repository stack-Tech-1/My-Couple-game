"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { markSeen } from "@/lib/push/seen";

/** Ask the server how much is waiting, and put that number on the app icon. */
async function refreshBadge() {
  try {
    const res = await fetch("/api/badge", { cache: "no-store" });
    if (!res.ok) return;
    const { n } = (await res.json()) as { n: number };
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (n > 0) await nav.setAppBadge?.(n);
    else await nav.clearAppBadge?.();
    markSeen({ badge: n });
  } catch {
    // Offline, or no badges here.
  }
}

/**
 * The page you're on counts as seen: notifications that pointed here go, and the number on the
 * app icon is brought up to date. Anything can ask for a recount with the "amah:badge" event
 * (the chat does, once messages are read).
 */
export function NotificationSweep() {
  const path = usePathname();
  const search = useSearchParams().toString();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Give whatever this page marks as read a moment to save before counting.
    const recount = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void refreshBadge(), 1500);
    };
    const here = () => {
      markSeen({ path: path + (search ? `?${search}` : "") });
      recount();
    };
    here();
    const onVis = () => document.visibilityState === "visible" && here();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("amah:badge", recount);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("amah:badge", recount);
    };
  }, [path, search]);
  return null;
}
