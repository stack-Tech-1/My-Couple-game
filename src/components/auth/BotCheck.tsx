"use client";

import { useEffect, useRef } from "react";

/** Cloudflare Turnstile's public key. Empty until it's set up: then there's simply no check. */
export const BOT_CHECK_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

type Turnstile = {
  render: (el: HTMLElement, o: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
const api = () => (window as unknown as { turnstile?: Turnstile }).turnstile;

let loading: Promise<void> | null = null;
function load(): Promise<void> {
  if (api()) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      s.remove();
      reject(new Error("blocked"));
    };
    document.head.append(s);
  });
  return loading;
}

/**
 * Checks there's a person signing in, not a bot. Usually invisible; now and then Cloudflare shows
 * a box to tick. Each token works once, so `round` goes up to ask for a fresh one.
 */
export function BotCheck({ round, onToken, onProblem }: { round: number; onToken: (token: string | null) => void; onProblem: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const cb = useRef({ onToken, onProblem });
  useEffect(() => {
    cb.current = { onToken, onProblem };
  });

  useEffect(() => {
    let id: string | null = null;
    let gone = false;
    load().then(
      () => {
        if (gone || !box.current) return;
        id = api()!.render(box.current, {
          sitekey: BOT_CHECK_KEY,
          appearance: "interaction-only",
          theme: document.documentElement.dataset.theme === "night" ? "dark" : "light",
          callback: (t: string) => cb.current.onToken(t),
          "expired-callback": () => cb.current.onToken(null),
          "error-callback": () => {
            cb.current.onToken(null);
            cb.current.onProblem();
            return true;
          },
        });
      },
      () => !gone && cb.current.onProblem(),
    );
    return () => {
      gone = true;
      if (id) api()?.remove(id);
    };
  }, [round]);

  return <div ref={box} className="empty:hidden" />;
}
