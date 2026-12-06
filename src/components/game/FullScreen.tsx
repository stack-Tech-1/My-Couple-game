"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AdireFill, type Motif } from "@/design/adire";
import { Icon, type IconName } from "@/design/icons";
import { cn } from "@/lib/cn";

/**
 * Full screen for games: the game alone on the screen, on its own surface, with a slim strip
 * (Exit, the game's name, its few controls and chat). Remembered on this phone: once someone uses
 * it, their next games open full screen until they leave it.
 *
 * It's two things at once:
 *  - Amah's own focus mode: a layer over the whole app (its header and tab bar disappear). Works
 *    everywhere, iPhone included.
 *  - The browser's full screen (no address bar), where the phone allows it (not iPhone Safari).
 *    Browsers only allow that from a tap, so a remembered choice asks for it on the first tap.
 *
 * The page itself goes full screen (not just the game), so chat, How to play and the result still
 * open on top of it.
 */
const KEY = "amah:fullscreen";

function remembered(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
function remember(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: it just won't be remembered.
  }
}
async function browserFull(on: boolean) {
  try {
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
    if (on && !document.fullscreenElement) {
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: "hide" });
      else await el.webkitRequestFullscreen?.();
    } else if (!on && document.fullscreenElement) await document.exitFullscreen();
  } catch {
    // Not allowed here (iPhone Safari, or no tap yet): focus mode alone still works.
  }
}

export function useFullScreen(enabled = true) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (enabled && remembered()) setOn(true);
  }, [enabled]);
  // A remembered choice: the browser's full screen needs a tap, so take the first one.
  useEffect(() => {
    if (!on) return;
    const first = () => void browserFull(true);
    window.addEventListener("pointerdown", first, { once: true });
    return () => window.removeEventListener("pointerdown", first);
  }, [on]);
  // The page underneath mustn't scroll while the game covers it.
  useEffect(() => {
    if (!on) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [on]);
  // Leaving the game leaves the browser's full screen too.
  useEffect(() => () => void browserFull(false), []);
  const enter = useCallback(() => {
    remember(true);
    setOn(true);
    void browserFull(true);
  }, []);
  const exit = useCallback(() => {
    remember(false);
    setOn(false);
    void browserFull(false);
  }, []);
  return { on: enabled && on, enter, exit };
}

/** The button that turns it on, for a game's header. */
export function FullScreenButton({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label="Full screen" title="Full screen" className={cn("inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-sunk", className)}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
      </svg>
    </button>
  );
}

/** What the game sits on: a card table, a wooden table, a scene, or its own colour and print. */
export type Surface = { kind: "picture"; src: string; dim?: number } | { kind: "print"; motif: Motif; bg: string; ink: string };

const CARD_TABLE = new Set(["whot", "memory-match"]);
const WOOD_TABLE = new Set(["ludo", "chess", "draughts", "ayo", "connect-four", "naija-landlord", "spell-am", "box-am", "tic-tac-toe"]);

/** The surface for a game: card games on the card table, board games on the wooden one, the rest on their own print. */
export function surfaceFor(gameId: string, look: { motif: Motif; bg: string; ink: string }): Surface {
  if (CARD_TABLE.has(gameId)) return { kind: "picture", src: "/posters/plates/cards.webp" };
  if (WOOD_TABLE.has(gameId)) return { kind: "picture", src: "/posters/plates/wood.webp" };
  if (gameId === "tank-yard") return { kind: "picture", src: "/games/tank/hero.webp", dim: 0.45 };
  return { kind: "print", ...look };
}

export type StripAction = { icon: IconName; label: string; onClick: () => void; pressed?: boolean };

/**
 * Wraps a game. Off, it changes nothing. On, it lays the game over the whole app on its surface,
 * with the strip on top. The game stays mounted either way (no restart when switching).
 */
export function FullScreenFrame({ on, title, surface, actions = [], chat, onExit, children }: { on: boolean; title: string; surface: Surface; actions?: StripAction[]; chat?: { unread: number } | null; onExit: () => void; children: ReactNode }) {
  return (
    <div className={cn(on && "fixed inset-0 z-[80] flex flex-col overflow-hidden")}>
      {/* The game: always first, so switching never remounts it. */}
      <div className={cn(on && "order-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-[max(16px,env(safe-area-inset-bottom))] pt-4")}>
        <div className={cn(on && "mx-auto w-full max-w-[600px] rounded-[28px] bg-bg shadow-[0_24px_50px_-18px_rgba(0,0,0,.6)]")}>{children}</div>
      </div>
      {on ? (
        <div aria-hidden className="absolute inset-0 -z-10">
          {surface.kind === "picture" ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={surface.src} alt="" className="h-full w-full object-cover" />
              {surface.dim ? <div className="absolute inset-0" style={{ background: `rgba(10,8,12,${surface.dim})` }} /> : null}
            </>
          ) : (
            <AdireFill motif={surface.motif} bg={surface.bg} ink={surface.ink} scale={1.15} />
          )}
        </div>
      ) : null}
      {on ? (
        <div className="order-1 flex h-[52px] shrink-0 items-center gap-2 bg-[rgba(28,20,22,.9)] px-3 pt-[env(safe-area-inset-top)] text-[#fbf6ee]" style={{ minHeight: "calc(52px + env(safe-area-inset-top))" }}>
          <button type="button" onClick={onExit} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/15 px-3 text-[0.85rem] font-bold">
            <Icon name="close" size={14} /> Exit
          </button>
          <p className="display min-w-0 flex-1 truncate text-center text-[1.05rem]">{title}</p>
          {actions.map((a) => (
            <button key={a.label} type="button" onClick={a.onClick} aria-label={a.label} aria-pressed={a.pressed} title={a.label} className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/15">
              <Icon name={a.icon} size={16} />
            </button>
          ))}
          {chat ? (
            <button type="button" onClick={() => window.dispatchEvent(new Event("amah:open-chat"))} aria-label={chat.unread ? `Chat, ${chat.unread} unread` : "Chat"} className="relative inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/15">
              <Icon name="chat" size={16} />
              {chat.unread ? <span className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-[#e8563a] px-1 text-center text-[0.65rem] font-extrabold leading-[18px]">{chat.unread > 9 ? "9+" : chat.unread}</span> : null}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** The chat's unread count, as the tab bar hears it. */
export function useChatUnread(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const on = (e: Event) => setN(Number((e as CustomEvent).detail) || 0);
    window.addEventListener("amah:chat-unread", on);
    return () => window.removeEventListener("amah:chat-unread", on);
  }, []);
  return n;
}
