"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { markSeen } from "@/lib/push/seen";

/** The page you're on counts as seen: notifications that pointed here go, and the icon recounts. */
export function NotificationSweep() {
  const path = usePathname();
  const search = useSearchParams().toString();
  useEffect(() => {
    const here = () => markSeen({ path: path + (search ? `?${search}` : "") });
    here();
    const onVis = () => document.visibilityState === "visible" && here();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [path, search]);
  return null;
}
