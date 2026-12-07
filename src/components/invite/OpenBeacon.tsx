"use client";

import { useEffect } from "react";

/** Tells Amah an invite link was opened: once per browser per code. */
export function OpenBeacon({ code }: { code: string }) {
  useEffect(() => {
    const key = `amah:invite-opened:${code}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      // Storage blocked: count it anyway.
    }
    void fetch("/api/invite/open", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }), keepalive: true }).catch(() => {});
  }, [code]);
  return null;
}
