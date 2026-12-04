"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Button } from "@/design/Button";
import { Icon } from "@/design/icons";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type Mode = "android" | "ios" | "ios-other" | null;

const KEY = "amah:install-dismissed";
const SNOOZE_DAYS = 14;
/** iPhones get no notifications at all until Amah is on the home screen, so ask again sooner. */
const IOS_SNOOZE_DAYS = 4;

function snoozed(days: number): boolean {
  try {
    const at = Number(localStorage.getItem(KEY) ?? 0);
    return Date.now() - at < days * 86_400_000;
  } catch {
    return false;
  }
}

function standalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** iPhone/iPad: no install event, so we explain Share → Add to Home Screen instead. */
function iosBrowser(): "ios" | "ios-other" | null {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (!ios) return null;
  // Chrome, Firefox and Edge on iPhone put Share in the address bar instead of at the bottom.
  return /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua) ? "ios-other" : "ios";
}

function ShareGlyph() {
  return (
    <svg aria-label="(the square with an arrow)" role="img" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="inline -translate-y-[2px]">
      <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  );
}

/**
 * Invites people to add Amah to their home screen: it opens full-screen like an app, works offline,
 * and (on iPhone) it's the only way notifications can reach them. Snoozes for two weeks on "Not now".
 */
export function InstallPrompt() {
  const [mode, setMode] = useState<Mode>(null);

  useEffect(() => {
    if (standalone() || snoozed(iosBrowser() ? IOS_SNOOZE_DAYS : SNOOZE_DAYS)) return;
    const pick = () => setMode((window as Window & { __amahInstall?: Event }).__amahInstall ? "android" : iosBrowser());
    pick();
    const installed = () => setMode(null);
    window.addEventListener("amah:installable", pick);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("amah:installable", pick);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  function later() {
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {
      // storage blocked: it'll ask again next visit
    }
    setMode(null);
  }

  async function install() {
    const e = (window as Window & { __amahInstall?: InstallEvent }).__amahInstall;
    if (!e) return setMode(null);
    await e.prompt();
    const { outcome } = await e.userChoice;
    (window as Window & { __amahInstall?: Event }).__amahInstall = undefined;
    if (outcome === "dismissed") later();
    else setMode(null);
  }

  return (
    <AnimatePresence>
      {mode ? (
        <motion.section
          aria-label="Install Amah"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, height: 0, marginTop: 0 }}
          className="mt-6 flex flex-wrap items-center gap-4 cloth p-4 sm:flex-nowrap"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-accent text-on-accent">
            <Icon name="heart" size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Put Amah on your home screen</p>
            {mode === "android" ? (
              <p className="text-[0.88rem] text-muted">It opens like an app, loads faster and can let you know when it&apos;s your turn.</p>
            ) : (
              <>
                <p className="text-[0.88rem] text-muted">On iPhone, it&apos;s the only way to get notifications and the number on the app icon. Three taps:</p>
                <ol className="mt-2 grid list-decimal gap-1 pl-5 text-[0.88rem]">
                  <li>
                    Tap <span className="font-semibold">Share</span> <ShareGlyph /> {mode === "ios" ? "at the bottom of Safari" : "in the address bar"}.
                  </li>
                  <li>
                    Scroll down and tap <span className="font-semibold">Add to Home Screen</span>.
                  </li>
                  <li>Open Amah from your home screen and turn on notifications.</li>
                </ol>
              </>
            )}
          </div>
          <div className="flex w-full justify-end gap-2 sm:w-auto">
            <Button variant="ghost" size="sm" onClick={later}>
              {mode === "android" ? "Not now" : "Got it"}
            </Button>
            {mode === "android" ? (
              <Button size="sm" onClick={() => void install()}>
                Install
              </Button>
            ) : null}
          </div>
        </motion.section>
      ) : null}
    </AnimatePresence>
  );
}
