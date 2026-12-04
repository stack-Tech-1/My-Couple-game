"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { Avatar } from "@/design/Avatar";
import { Button } from "@/design/Button";
import { Icon } from "@/design/icons";
import { toast } from "@/design/toast";
import { cn } from "@/lib/cn";
import { refreshWhenFree } from "@/lib/realtime/actionsInFlight";
import { useRoom } from "@/lib/realtime/RoomProvider";
import { addDateNight, quickGame, removeDateNight, saveTouch, sendHeartbeat, sendRitual, setFreeStatus } from "@/lib/together/actions";
import { FREE_FOR, ritualNow, type FreeStatus, type NowPerson, type NowState } from "@/lib/together/now-types";

const EVENT = "together:changed";
/** Held this long, a press is a heartbeat. */
const HOLD_MS = 600;
/** Both holding this long at once is a touch. */
const TOUCH_MS = 900;
/** A heartbeat's rhythm on the other phone: lub-dub, pause. */
const BEAT = [70, 110, 70, 650];

const input = "h-11 rounded-[var(--radius)] border-[1.5px] border-line bg-bg px-3 text-[0.95rem] focus:border-line-strong focus:outline-none";

/** Runs a together action, then refreshes this room for both of you. */
function useAct() {
  const router = useRouter();
  const { send } = useRoom();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, onOk?: () => void) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error ?? "That didn't work.");
      send(EVENT, {});
      onOk?.();
      refreshWhenFree(() => router.refresh());
    });
  return { pending, run };
}

function vibrate(pattern: number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // No vibration here.
  }
}

/**
 * Hold the heart: while you hold it, their phone beats (if they have Amah open), and once you let
 * go they get a heartbeat. If you both hold at the same moment, it becomes a moment in the room.
 */
function HeartHold({ partnerName, iAmFirst }: { partnerName: string; iAmFirst: boolean }) {
  const { send, on } = useRoom();
  const reduce = useReducedMotion();
  const [holding, setHolding] = useState(false);
  const [theyHold, setTheyHold] = useState(false);
  const [touched, setTouched] = useState(false);
  const down = useRef(0);
  const beatTimer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const touchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastSent = useRef(0);

  // Their phone beats while they hold.
  useEffect(() => {
    const offDown = on("hb:down", () => {
      setTheyHold(true);
      if (document.visibilityState === "visible") {
        vibrate(BEAT);
        clearInterval(beatTimer.current);
        beatTimer.current = setInterval(() => vibrate(BEAT), 900);
      }
    });
    const offUp = on("hb:up", () => {
      setTheyHold(false);
      clearInterval(beatTimer.current);
      vibrate([]);
    });
    return () => {
      offDown();
      offUp();
      clearInterval(beatTimer.current);
    };
  }, [on]);

  // Both holding: a touch.
  useEffect(() => {
    clearTimeout(touchTimer.current);
    if (holding && theyHold && !touched) {
      touchTimer.current = setTimeout(() => {
        setTouched(true);
        vibrate([200, 80, 200]);
        // One of you saves it.
        if (iAmFirst) void saveTouch();
        setTimeout(() => setTouched(false), 4000);
      }, TOUCH_MS);
    }
    return () => clearTimeout(touchTimer.current);
  }, [holding, theyHold, touched, iAmFirst]);

  const start = () => {
    down.current = Date.now();
    setHolding(true);
    send("hb:down", {});
  };
  const end = useCallback(() => {
    if (!down.current) return;
    const held = Date.now() - down.current;
    down.current = 0;
    setHolding(false);
    send("hb:up", {});
    if (held >= HOLD_MS && Date.now() - lastSent.current > 8000) {
      lastSent.current = Date.now();
      void sendHeartbeat().then((r) => (r.ok ? toast.success(`Heartbeat sent to ${partnerName}.`) : toast.info(r.error)));
    }
  }, [send, partnerName]);

  return (
    <div className="flex flex-col items-center gap-2 py-2">
      <button
        type="button"
        onPointerDown={start}
        onPointerUp={end}
        onPointerLeave={end}
        onPointerCancel={end}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !e.repeat && start()}
        onKeyUp={(e) => (e.key === " " || e.key === "Enter") && end()}
        aria-label={`Hold to send ${partnerName} a heartbeat`}
        className="relative flex h-24 w-24 touch-none select-none items-center justify-center rounded-full border-[3px] border-accent bg-sunk shadow-[inset_0_-4px_0_rgba(0,0,0,.12)]"
      >
        {theyHold && !reduce ? (
          <motion.span aria-hidden className="absolute inset-0 rounded-full border-4 border-accent" animate={{ scale: [1, 1.35], opacity: [0.8, 0] }} transition={{ duration: 0.9, repeat: Infinity }} />
        ) : null}
        <motion.span animate={holding && !reduce ? { scale: [1, 1.18, 1, 1.12, 1] } : { scale: 1 }} transition={holding ? { duration: 0.9, repeat: Infinity } : { duration: 0.2 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/together/heartbeat.webp" alt="" draggable={false} className="h-16 w-16 object-contain drop-shadow-[0_3px_3px_rgba(0,0,0,.3)]" />
        </motion.span>
      </button>
      <p className="text-center text-[0.85rem] text-muted" aria-live="polite">
        {touched ? <span className="font-semibold text-fg">You touched at the same time.</span> : theyHold ? `${partnerName} is holding the heart. Hold it too.` : "Hold to send a heartbeat"}
      </p>
    </div>
  );
}

function Person({ p, name, avatar }: { p: NowPerson; name: string; avatar: { key: string; hue: number } }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="relative shrink-0">
        <Avatar name={name} motif={avatar.key as never} hue={avatar.hue} size={40} />
        {p.here ? (
          <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#1f7a4a] text-white ring-2 ring-[var(--bg,#fff)]" title="Here today">
            <Icon name="check" size={10} />
          </span>
        ) : null}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-semibold">{name}</span>
        <span className="block truncate text-[0.82rem] text-muted">{p.label ?? (p.here ? "Here today" : "Not here yet today")}</span>
      </span>
    </div>
  );
}

const STATUS: { s: FreeStatus; label: string }[] = [
  { s: "work", label: "At work" },
  { s: "free", label: "Free now" },
  { s: "done", label: "Done for the day" },
];

function Art({ src, size }: { src: string; size: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" width={size} height={size} className="shrink-0 object-contain drop-shadow-[0_3px_3px_rgba(0,0,0,.25)]" style={{ width: size, height: size }} />;
}

const at = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** The couple's "right now": where you both are, a heartbeat, a quick game, and what's coming. */
export function NowCard({ now, saveHref }: { now: NowState; saveHref: string | null }) {
  const { bundle } = useRoom();
  const router = useRouter();
  const act = useAct();
  const quick = useTransition();
  const [freeFor, setFreeFor] = useState<number>(30);
  const [pickFree, setPickFree] = useState(false);
  const [line, setLine] = useState("");
  const [planning, setPlanning] = useState(false);
  const [when, setWhen] = useState("");
  const [dateNote, setDateNote] = useState("");
  const [hour, setHour] = useState<number | null>(null);
  useEffect(() => setHour(new Date().getHours()), []);

  const me = bundle.me.profile;
  const partner = bundle.partner?.profile;
  if (!partner) return null;
  const ritual = hour === null ? null : ritualNow(hour);
  const mineDone = ritual ? !!now.me[ritual] : false;
  const theirs = ritual ? now.partner[ritual] : null;

  const status = (s: FreeStatus | null, minutes?: number) => act.run(() => setFreeStatus(s, minutes), () => setPickFree(false));
  const startQuick = () =>
    quick[1](async () => {
      const res = await quickGame();
      if (!res.ok) return void toast.error(res.error);
      router.push(res.data.url);
    });
  const plan = (e: FormEvent) => {
    e.preventDefault();
    act.run(() => addDateNight(new Date(when).toISOString(), dateNote), () => {
      setPlanning(false);
      setWhen("");
      setDateNote("");
    });
  };

  return (
    <section aria-labelledby="now-h" className="cloth p-5 sm:p-6">
      <h2 id="now-h" className="eyebrow text-muted">
        Right now
      </h2>

      {now.meet ? (
        <div className="mt-2 flex items-center gap-3">
        <Art src="/together/meet.webp" size={52} />
        <p className="display min-w-0 text-[1.6rem] leading-tight">
          {now.meet.days <= 0 ? (
            <>Today you see each other. Enjoy every minute.</>
          ) : (
            <>
              {now.meet.days} {now.meet.days === 1 ? "day" : "days"} <span className="text-muted">until {now.meet.title}</span>
            </>
          )}
        </p>
        </div>
      ) : null}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Person p={now.partner} name={partner.display_name} avatar={{ key: partner.avatar_key, hue: partner.avatar_hue }} />
        <Person p={now.me} name="You" avatar={{ key: me.avatar_key, hue: me.avatar_hue }} />
      </div>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Your status">
        {STATUS.map(({ s, label }) => (
          <button
            key={s}
            type="button"
            aria-pressed={now.me.status === s}
            disabled={act.pending}
            onClick={() => (s === "free" ? setPickFree((v) => !v) : status(now.me.status === s ? null : s))}
            className={cn("rounded-full border-[1.5px] px-3 py-1.5 text-[0.85rem] font-semibold", now.me.status === s ? "border-fg bg-fg text-bg" : "border-line hover:border-line-strong")}
          >
            {label}
          </button>
        ))}
      </div>
      {pickFree ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-[0.85rem] text-muted">For</span>
          {FREE_FOR.map((m) => (
            <button key={m} type="button" aria-pressed={freeFor === m} onClick={() => setFreeFor(m)} className={cn("rounded-full border-[1.5px] px-3 py-1 text-[0.85rem] font-semibold", freeFor === m ? "border-line-strong bg-sunk" : "border-line")}>
              {m === 60 ? "an hour" : `${m} min`}
            </button>
          ))}
          <Button size="sm" loading={act.pending} onClick={() => status("free", freeFor)}>
            Tell {partner.display_name}
          </Button>
        </div>
      ) : null}

      <div className="mt-5 grid items-center gap-4 border-t border-line pt-5 sm:grid-cols-[auto_1fr]">
        <HeartHold partnerName={partner.display_name} iAmFirst={me.id < partner.id} />
        <div className="flex flex-col gap-3">
          <Button variant="outline" icon="bolt" loading={quick[0]} onClick={startQuick}>
            A quick one
          </Button>
          <p className="-mt-1 text-[0.8rem] text-muted">A short game for a break. It closes if nobody moves in 10 minutes.</p>
        </div>
      </div>

      {ritual ? (
        <div className="mt-5 border-t border-line pt-5">
          {theirs ? (
            <p className="mb-3 flex items-center gap-3 rounded-[12px] bg-sunk px-4 py-3 text-[0.95rem]">
              <Art src={ritual === "morning" ? "/together/morning.webp" : "/together/night.webp"} size={44} />
              <span className="min-w-0">
              <span className="font-semibold">
                {ritual === "morning" ? "Good morning" : "Good night"} from {partner.display_name}
              </span>
              {theirs.note ? <span className="block text-muted">“{theirs.note}”</span> : null}
              </span>
            </p>
          ) : null}
          {mineDone ? (
            <p className="text-[0.88rem] text-muted">You said {ritual === "morning" ? "good morning" : "good night"} today.</p>
          ) : (
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                act.run(() => sendRitual(ritual, line), () => setLine(""));
              }}
            >
              <label htmlFor="ritual-line" className="sr-only">
                Add a line (optional)
              </label>
              <input id="ritual-line" value={line} onChange={(e) => setLine(e.target.value)} maxLength={140} placeholder="Add a line, if you like" className={cn(input, "min-w-[10rem] flex-1")} />
              <Button type="submit" size="sm" icon={ritual === "morning" ? "sun" : "moon"} loading={act.pending} className="h-11">
                {ritual === "morning" ? "Say good morning" : "Say good night"}
              </Button>
            </form>
          )}
        </div>
      ) : null}

      {saveHref ? (
        <p className="mt-5 rounded-[12px] border border-line px-4 py-3 text-[0.9rem]">
          You missed yesterday and the streak stopped.{" "}
          <Link href={saveHref} className="font-semibold underline underline-offset-2">
            Save it by sending {partner.display_name} a love note
          </Link>
          . Once a month.
        </p>
      ) : null}

      <div className="mt-5 border-t border-line pt-4">
        {now.dateNight ? (
          <div className="flex items-center gap-3">
            <Art src="/together/date-night.webp" size={44} />
            <p className="min-w-0 flex-1 text-[0.92rem]" suppressHydrationWarning>
              <span className="font-semibold">Date night</span> {at(now.dateNight.at)}
              {now.dateNight.note ? <span className="block truncate text-muted">{now.dateNight.note}</span> : null}
            </p>
            <button type="button" onClick={() => act.run(() => removeDateNight(now.dateNight!.id))} aria-label="Cancel date night" className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-sunk hover:text-fg">
              <Icon name="close" size={14} />
            </button>
          </div>
        ) : planning ? (
          <form onSubmit={plan} className="flex flex-wrap gap-2">
            <label htmlFor="date-when" className="sr-only">
              When
            </label>
            <input id="date-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={input} required />
            <label htmlFor="date-note" className="sr-only">
              What are you doing? (optional)
            </label>
            <input id="date-note" value={dateNote} onChange={(e) => setDateNote(e.target.value)} maxLength={80} placeholder="Jollof and Whot?" className={cn(input, "min-w-[8rem] flex-1")} />
            <Button type="submit" size="sm" loading={act.pending} className="h-11">
              Plan it
            </Button>
          </form>
        ) : (
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <button type="button" onClick={() => setPlanning(true)} className="text-[0.9rem] font-semibold underline underline-offset-2">
              Plan a date night
            </button>
            <Link href="/room/new?name=Double%20date" className="text-[0.9rem] font-semibold underline underline-offset-2">
              Start a double date with another couple
            </Link>
          </div>
        )}
      </div>

    </section>
  );
}
