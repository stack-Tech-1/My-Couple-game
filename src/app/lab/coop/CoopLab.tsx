"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { z } from "zod";
import { supabaseBrowser } from "@/lib/supabase/browser";
import {
  BLOCK,
  DOOR,
  DOOR_ZONE_X,
  FINISH_X,
  PLAYER,
  SOLIDS,
  WORLD,
  billedMessages,
  blockBox,
  moveBlock,
  pushersNeeded,
  sample,
  solidsFor,
  spawn,
  step,
  type Body,
  type Input,
  type Other,
  type Snap,
} from "@/lib/lab/coopSim";

/* Live co-op lag test. Every phone runs its own player and sends where it is a few times a second
 * over a Supabase broadcast channel (nothing is saved anywhere). The first person in the room runs
 * the heavy block. The panel shows round trips, how smooth updates arrive, and what Supabase would
 * bill for a game like this. */

const COLOURS = ["#e8563a", "#2f7fd1", "#f2b632", "#3a9a5b", "#9b4dca", "#e0559a", "#1aa3a3", "#7a5a3a"];
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const PRICE_PER_MILLION = 2.5; // US dollars after the plan's monthly allowance

const stateMsg = z.object({ i: z.string().max(16), x: z.number(), y: z.number(), p: z.number().int().min(-1).max(1), f: z.number().int().min(-1).max(1) });
const blockMsg = z.object({ x: z.number().min(BLOCK.minX).max(BLOCK.maxX) });
const pingMsg = z.object({ i: z.string().max(16), t: z.number() });
const pongMsg = z.object({ to: z.string().max(16), i: z.string().max(16), t: z.number() });
const presenceMeta = z.object({ name: z.string().max(32), joinedAt: z.number() });

type Peer = {
  id: string;
  name: string;
  joinedAt: number;
  buf: Snap[];
  last: { x: number; y: number } | null;
  shown: { x: number; y: number } | null;
  dx: number;
  push: number;
  facing: number;
  heardAt: number;
  arrivals: number[]; // receive times of recent updates, for rate and gaps
  rtts: number[];
};

type Stats = {
  peers: { id: string; name: string; colour: string; rtt: number | null; jitter: number | null; perSec: number; gap: number | null }[];
  sentPerSec: number;
  sentTotal: number;
  billedMine: number;
  projected10min: number;
  isHost: boolean;
  players: number;
};

const newCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join("");
const avg = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const spread = (a: number[]) => {
  if (a.length < 2) return 0;
  const m = avg(a);
  return Math.sqrt(avg(a.map((v) => (v - m) ** 2)));
};
const r1 = (n: number) => Math.round(n * 10) / 10;

export function CoopLab({ name }: { name: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [typed, setTyped] = useState("");

  useEffect(() => {
    const r = new URLSearchParams(window.location.search).get("r");
    if (r && /^[A-Z]{4}$/.test(r.toUpperCase())) setCode(r.toUpperCase());
  }, []);

  const go = (c: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set("r", c);
    window.history.replaceState(null, "", url);
    setCode(c);
  };

  if (!code) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-[520px] flex-col gap-6 px-5 py-10">
        <div>
          <p className="text-[0.85rem] font-semibold text-[#9b3a4a]">Staging only</p>
          <h1 className="display mt-1 text-[2.2rem] leading-[1.05]">Co-op lag test</h1>
          <p className="mt-3 text-[1rem] leading-relaxed text-fg-muted">
            One plain level for 2 to 4 phones. Run, jump, stand on each other, push the heavy block together, and get everyone through the door. It measures how live play feels on real networks before we design the real game.
          </p>
        </div>
        <button type="button" onClick={() => go(newCode())} className="rounded-full bg-[#1d1417] px-6 py-4 text-[1.05rem] font-semibold text-white">
          Start a test room
        </button>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const c = typed.trim().toUpperCase();
            if (/^[A-Z]{4}$/.test(c)) go(c);
          }}
        >
          <label className="sr-only" htmlFor="lab-code">
            Room code
          </label>
          <input
            id="lab-code"
            value={typed}
            onChange={(e) => setTyped(e.target.value.toUpperCase().slice(0, 4))}
            placeholder="Room code"
            autoComplete="off"
            className="min-w-0 flex-1 rounded-full border-[1.5px] border-line-strong bg-surface px-5 py-3 text-[1.05rem] uppercase tracking-[0.2em]"
          />
          <button type="submit" className="rounded-full border-[1.5px] border-line-strong px-5 py-3 font-semibold">
            Join
          </button>
        </form>
        <p className="text-[0.9rem] text-fg-muted">You play as {name}. Nothing in this test is saved.</p>
      </main>
    );
  }
  return <Level code={code} name={name} onLeave={() => setCode(null)} />;
}

function Level({ code, name, onLeave }: { code: string; name: string; onLeave: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const myId = useRef(Math.random().toString(36).slice(2, 10)).current;
  const joinedAt = useRef(Date.now()).current;
  const me = useRef<Body>(spawn(0));
  const input = useRef<Input>({ left: false, right: false, jump: false });
  const myPush = useRef(0);
  const peers = useRef(new Map<string, Peer>());
  const roster = useRef<{ id: string; name: string; joinedAt: number }[]>([{ id: myId, name, joinedAt }]);
  const block = useRef({ x: BLOCK.startX as number, buf: [] as Snap[] });
  const doorOpen = useRef(false);
  const startedAt = useRef(Date.now());
  const doneAt = useRef<number | null>(null);
  const channel = useRef<RealtimeChannel | null>(null);
  const sent = useRef<number[]>([]);
  const sentTotal = useRef(0);
  const billed = useRef(0);

  const [rate, setRate] = useState(15);
  const [smooth, setSmooth] = useState(true);
  const [fakeLag, setFakeLag] = useState(0);
  const [live, setLive] = useState<"connecting" | "live" | "dropped">("connecting");
  const [stats, setStats] = useState<Stats | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const settings = useRef({ rate, smooth, fakeLag });
  settings.current = { rate, smooth, fakeLag };

  const isHost = () => [...roster.current].sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id))[0]?.id === myId;
  const colourOf = (id: string) => {
    const order = [...roster.current].sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id));
    const i = order.findIndex((p) => p.id === id);
    return COLOURS[(i < 0 ? 0 : i) % COLOURS.length]!;
  };

  const send = useCallback(
    (event: string, payload: unknown) => {
      const ch = channel.current;
      if (!ch) return;
      void ch.send({ type: "broadcast", event, payload });
      const now = Date.now();
      sent.current.push(now);
      sentTotal.current += 1;
      billed.current += billedMessages(1, Math.max(0, roster.current.length - 1));
    },
    [],
  );

  const resetLevel = useCallback(() => {
    const order = [...roster.current].sort((a, b) => a.joinedAt - b.joinedAt);
    me.current = spawn(Math.max(0, order.findIndex((p) => p.id === myId)));
    block.current = { x: BLOCK.startX, buf: [] };
    doorOpen.current = false;
    startedAt.current = Date.now();
    doneAt.current = null;
    setDone(null);
  }, [myId]);

  // Network.
  useEffect(() => {
    const supabase = supabaseBrowser();
    let cancelled = false;
    const peer = (id: string): Peer => {
      let p = peers.current.get(id);
      if (!p) {
        p = { id, name: "Someone", joinedAt: 0, buf: [], last: null, shown: null, dx: 0, push: 0, facing: 1, heardAt: 0, arrivals: [], rtts: [] };
        peers.current.set(id, p);
      }
      return p;
    };
    // The optional fake delay lets a good connection feel like a bad one.
    const later = (fn: () => void) => {
      const d = settings.current.fakeLag;
      if (d > 0) setTimeout(fn, d);
      else fn();
    };

    const connect = async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      const ch = supabase.channel(`lab-coop:${code}`, { config: { broadcast: { self: false }, presence: { key: myId } } });
      ch.on("broadcast", { event: "s" }, ({ payload }) =>
        later(() => {
          const m = stateMsg.safeParse(payload);
          if (!m.success || m.data.i === myId) return;
          const p = peer(m.data.i);
          const now = performance.now();
          p.buf.push({ at: now, x: m.data.x, y: m.data.y });
          if (p.buf.length > 30) p.buf.splice(0, p.buf.length - 30);
          p.last = { x: m.data.x, y: m.data.y };
          p.push = m.data.p;
          p.facing = m.data.f;
          p.heardAt = now;
          p.arrivals.push(now);
          if (p.arrivals.length > 60) p.arrivals.shift();
        }),
      )
        .on("broadcast", { event: "b" }, ({ payload }) =>
          later(() => {
            const m = blockMsg.safeParse(payload);
            if (!m.success || isHost()) return;
            block.current.buf.push({ at: performance.now(), x: m.data.x, y: 0 });
            if (block.current.buf.length > 30) block.current.buf.shift();
          }),
        )
        .on("broadcast", { event: "ping" }, ({ payload }) =>
          later(() => {
            const m = pingMsg.safeParse(payload);
            if (m.success && m.data.i !== myId) send("pong", { to: m.data.i, i: myId, t: m.data.t });
          }),
        )
        .on("broadcast", { event: "pong" }, ({ payload }) =>
          later(() => {
            const m = pongMsg.safeParse(payload);
            if (!m.success || m.data.to !== myId) return;
            const p = peer(m.data.i);
            p.rtts.push(Date.now() - m.data.t);
            if (p.rtts.length > 10) p.rtts.shift();
          }),
        )
        .on("broadcast", { event: "reset" }, () => later(resetLevel))
        .on("presence", { event: "sync" }, () => {
          const state = ch.presenceState();
          const list: { id: string; name: string; joinedAt: number }[] = [];
          for (const [id, metas] of Object.entries(state)) {
            const m = presenceMeta.safeParse(metas.at(-1));
            if (m.success) list.push({ id, name: m.data.name, joinedAt: m.data.joinedAt });
          }
          if (!list.some((p) => p.id === myId)) list.push({ id: myId, name, joinedAt });
          roster.current = list.slice(0, 8);
          for (const p of list) if (p.id !== myId) Object.assign(peer(p.id), { name: p.name, joinedAt: p.joinedAt });
          for (const id of [...peers.current.keys()]) if (!list.some((p) => p.id === id)) peers.current.delete(id);
        })
        .subscribe(async (status) => {
          if (cancelled) return;
          if (status === "SUBSCRIBED") {
            setLive("live");
            await ch.track({ name, joinedAt });
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setLive("dropped");
        });
      channel.current = ch;
    };
    void connect();
    return () => {
      cancelled = true;
      const ch = channel.current;
      channel.current = null;
      if (ch) void supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- isHost reads refs
  }, [code, myId, name, joinedAt, send, resetLevel]);

  // Sending: my position (and the block, when I run it), only when something changed or once a second.
  useEffect(() => {
    let lastKey = "";
    let lastAt = 0;
    let lastBlock = -1;
    let lastBlockAt = 0;
    const t = setInterval(() => {
      const now = Date.now();
      const b = me.current;
      const msg = { i: myId, x: Math.round(b.x), y: Math.round(b.y), p: myPush.current, f: b.facing };
      const key = `${msg.x},${msg.y},${msg.p},${msg.f}`;
      if (key !== lastKey || now - lastAt > 1000) {
        send("s", msg);
        lastKey = key;
        lastAt = now;
      }
      if (isHost()) {
        const bx = Math.round(block.current.x);
        if (bx !== lastBlock || now - lastBlockAt > 1000) {
          send("b", { x: bx });
          lastBlock = bx;
          lastBlockAt = now;
        }
      }
    }, 1000 / rate);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- isHost reads refs
  }, [rate, myId, send]);

  // Round trips: a ping every 2 seconds; each phone answers.
  useEffect(() => {
    const t = setInterval(() => send("ping", { i: myId, t: Date.now() }), 2000);
    return () => clearInterval(t);
  }, [myId, send]);

  // Keyboard.
  useEffect(() => {
    const set = (e: KeyboardEvent, on: boolean) => {
      const k = e.key.toLowerCase();
      if (k === "arrowleft" || k === "a") input.current.left = on;
      else if (k === "arrowright" || k === "d") input.current.right = on;
      else if (k === "arrowup" || k === "w" || k === " ") input.current.jump = on;
      else return;
      e.preventDefault();
    };
    const down = (e: KeyboardEvent) => set(e, true);
    const up = (e: KeyboardEvent) => set(e, false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // Simulation and drawing.
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ro = new ResizeObserver(() => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = Math.round(c.clientWidth * dpr);
      c.height = Math.round(c.clientHeight * dpr);
    });
    ro.observe(c);
    let raf = 0;
    let prev = performance.now();
    let acc = 0;
    const DT = 1 / 60;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      acc = Math.min(acc + (now - prev) / 1000, 0.25);
      prev = now;
      const { smooth: sm, rate: hz } = settings.current;
      // Show others a little in the past so there are two updates to blend between.
      const delay = sm ? Math.max(80, 1.6 * (1000 / hz)) : 0;

      while (acc >= DT) {
        acc -= DT;
        const t = performance.now() - delay;
        const others: Other[] = [];
        for (const p of peers.current.values()) {
          const pos = sm ? sample(p.buf, t) : p.last;
          if (!pos) continue;
          const dx = p.shown ? pos.x - p.shown.x : 0;
          p.shown = pos;
          p.dx = dx;
          others.push({ id: p.id, x: pos.x, y: pos.y, dx });
        }
        if (!isHost()) {
          const bpos = sm ? sample(block.current.buf, t) : block.current.buf.at(-1) ?? null;
          if (bpos) block.current.x = bpos.x;
        }
        const solids = solidsFor(block.current.x, doorOpen.current);
        const res = step(me.current, input.current, DT, solids, others);
        myPush.current = res.push;
        if (isHost()) {
          const pushes = [res.push, ...[...peers.current.values()].map((p) => p.push)];
          block.current.x = moveBlock(block.current.x, pushes, pushersNeeded(roster.current.length), DT).x;
        }
        const xs = [me.current.x, ...[...peers.current.values()].map((p) => p.shown?.x ?? 0)];
        if (!doorOpen.current && xs.every((x) => x > DOOR_ZONE_X)) doorOpen.current = true;
        if (doneAt.current === null && doorOpen.current && xs.every((x) => x > FINISH_X)) {
          doneAt.current = Date.now();
          setDone(doneAt.current - startedAt.current);
        }
      }
      draw(c);
    };

    const draw = (cv: HTMLCanvasElement) => {
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      const cw = cv.width;
      const ch = cv.height;
      const players = [{ id: myId, x: me.current.x, y: me.current.y, facing: me.current.facing }, ...[...peers.current.values()].filter((p) => p.shown).map((p) => ({ id: p.id, x: p.shown!.x, y: p.shown!.y, facing: p.facing }))];
      const minX = Math.min(...players.map((p) => p.x));
      const maxX = Math.max(...players.map((p) => p.x)) + PLAYER.w;
      const span = Math.max(760, maxX - minX + 320);
      const scale = Math.min(cw / span, ch / WORLD.h);
      const viewW = cw / scale;
      const camX = Math.min(Math.max((minX + maxX) / 2 - viewW / 2, -20), WORLD.w + 20 - viewW);
      const camY = WORLD.h - ch / scale;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#cfe3ec";
      ctx.fillRect(0, 0, cw, ch);
      ctx.setTransform(scale, 0, 0, scale, -camX * scale, -camY * scale);

      // Level.
      ctx.fillStyle = "#3b4a3f";
      for (const s of SOLIDS) ctx.fillRect(s.x, s.y, s.w, s.h);
      const bb = blockBox(block.current.x);
      ctx.fillStyle = "#8a6a45";
      ctx.fillRect(bb.x, bb.y, bb.w, bb.h);
      ctx.fillStyle = "#fff";
      ctx.font = "600 16px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`Push with ${pushersNeeded(roster.current.length)}`, bb.x + bb.w / 2, bb.y + bb.h / 2 + 6);
      // Door zone and door.
      ctx.fillStyle = "rgba(242,182,50,.18)";
      ctx.fillRect(DOOR_ZONE_X, 0, DOOR.x - DOOR_ZONE_X, WORLD.floor);
      if (!doorOpen.current) {
        ctx.fillStyle = "#5b1a2b";
        ctx.fillRect(DOOR.x, DOOR.y, DOOR.w, DOOR.h);
      }
      ctx.fillStyle = "#1d1417";
      ctx.fillText(doorOpen.current ? "Door open" : "Door opens when everyone is here", (DOOR_ZONE_X + DOOR.x) / 2, 300);
      ctx.fillStyle = "rgba(58,154,91,.22)";
      ctx.fillRect(FINISH_X, 0, WORLD.w - FINISH_X, WORLD.floor);
      ctx.fillStyle = "#1d1417";
      ctx.fillText("Finish", (FINISH_X + WORLD.w) / 2, 300);
      ctx.fillText("Too high alone. Stand on a head, or push the block here.", 1000 - 10, 300);

      // Players.
      for (const p of players) {
        ctx.fillStyle = colourOf(p.id);
        ctx.beginPath();
        ctx.roundRect(p.x, p.y, PLAYER.w, PLAYER.h, 7);
        ctx.fill();
        ctx.fillStyle = "#fff";
        const ex = p.facing > 0 ? p.x + 22 : p.x + 8;
        ctx.fillRect(ex, p.y + 12, 6, 8);
        ctx.fillStyle = "#1d1417";
        ctx.font = `${p.id === myId ? 700 : 500} 14px system-ui, sans-serif`;
        ctx.fillText(p.id === myId ? "You" : peers.current.get(p.id)?.name ?? "", p.x + PLAYER.w / 2, p.y - 8);
      }
    };

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads refs only
  }, [myId]);

  // Numbers panel, twice a second.
  useEffect(() => {
    const t = setInterval(() => {
      const now = Date.now();
      const pnow = performance.now();
      sent.current = sent.current.filter((s) => now - s < 3000);
      const sentPerSec = sent.current.length / 3;
      const players = roster.current.length;
      const peerRows = [...peers.current.values()].map((p) => {
        const recent = p.arrivals.filter((a) => pnow - a < 3000);
        const gaps = recent.slice(1).map((a, i) => a - recent[i]!);
        return {
          id: p.id,
          name: p.name,
          colour: colourOf(p.id),
          rtt: p.rtts.length ? Math.round(avg(p.rtts)) : null,
          jitter: p.rtts.length > 1 ? Math.round(spread(p.rtts)) : null,
          perSec: r1(recent.length / 3),
          gap: gaps.length ? Math.round(Math.max(...gaps)) : null,
        };
      });
      // Every phone sends about as much as this one; each send is billed once plus once per listener.
      const projected10min = Math.round(sentPerSec * players * players * 600);
      if (canvasRef.current) canvasRef.current.dataset.block = String(Math.round(block.current.x));
      setStats({ peers: peerRows, sentPerSec: r1(sentPerSec), sentTotal: sentTotal.current, billedMine: billed.current, projected10min, isHost: isHost(), players });
    }, 500);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads refs only
  }, []);

  const hold = (key: keyof Input) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      input.current[key] = true;
    },
    onPointerUp: () => {
      input.current[key] = false;
    },
    onPointerCancel: () => {
      input.current[key] = false;
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
  const cost = stats ? (stats.projected10min / 1_000_000) * PRICE_PER_MILLION : 0;

  return (
    <main className="mx-auto flex min-h-dvh max-w-[1100px] flex-col gap-3 px-3 py-3 select-none">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h1 className="text-[1.05rem] font-bold">Co-op lag test</h1>
          <span className="rounded-full bg-sunk px-3 py-1 text-[0.9rem] font-semibold tracking-[0.15em]">{code}</span>
          <span className={live === "live" ? "text-[0.85rem] text-[#3a9a5b]" : "text-[0.85rem] text-[#c0392b]"}>
            {live === "live" ? "Connected" : live === "connecting" ? "Connecting…" : "Connection dropped"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={share} className="rounded-full border-[1.5px] border-line-strong px-4 py-1.5 text-[0.9rem] font-semibold">
            {copied ? "Link copied" : "Copy invite link"}
          </button>
          <button
            type="button"
            onClick={() => {
              send("reset", {});
              resetLevel();
            }}
            className="rounded-full border-[1.5px] border-line-strong px-4 py-1.5 text-[0.9rem] font-semibold"
          >
            Restart level
          </button>
          <button type="button" onClick={onLeave} className="rounded-full px-3 py-1.5 text-[0.9rem] font-semibold text-fg-muted">
            Leave
          </button>
        </div>
      </header>

      <div className="relative">
        <canvas ref={canvasRef} role="img" aria-label="Test level" className="aspect-[16/9] max-h-[62dvh] w-full touch-none rounded-[14px] bg-[#cfe3ec]" />
        {done !== null ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-[14px] bg-black/45 text-white">
            <p className="text-[1.6rem] font-bold">Everyone made it in {fmt(done)}</p>
            <button
              type="button"
              onClick={() => {
                send("reset", {});
                resetLevel();
              }}
              className="rounded-full bg-white px-5 py-2 font-semibold text-[#1d1417]"
            >
              Play again
            </button>
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-3 touch-none">
        <div className="flex gap-3">
          <button type="button" aria-label="Move left" {...hold("left")} className="h-16 w-16 rounded-full bg-[#1d1417] text-[1.6rem] text-white active:scale-95">
            ◀
          </button>
          <button type="button" aria-label="Move right" {...hold("right")} className="h-16 w-16 rounded-full bg-[#1d1417] text-[1.6rem] text-white active:scale-95">
            ▶
          </button>
        </div>
        <p className="hidden text-center text-[0.85rem] text-fg-muted sm:block">Keyboard: arrows or A and D to move, Space or W to jump</p>
        <button type="button" aria-label="Jump" {...hold("jump")} className="h-16 w-24 rounded-full bg-[#e8563a] text-[1.05rem] font-bold text-white active:scale-95">
          Jump
        </button>
      </div>

      <section aria-label="Network numbers" className="grid gap-3 rounded-[14px] border-[1.5px] border-line p-4 md:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0">
          <h2 className="text-[0.95rem] font-bold">Others in the room</h2>
          {stats && stats.peers.length ? (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-[0.88rem]">
                <thead className="text-fg-muted">
                  <tr>
                    <th className="py-1 pr-3 font-medium">Player</th>
                    <th className="py-1 pr-3 font-medium">Round trip</th>
                    <th className="py-1 pr-3 font-medium">Wobble</th>
                    <th className="py-1 pr-3 font-medium">Updates a second</th>
                    <th className="py-1 font-medium">Longest gap</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.peers.map((p) => (
                    <tr key={p.id} className="border-t border-line">
                      <td className="py-1.5 pr-3">
                        <span className="mr-2 inline-block h-3 w-3 rounded-sm align-middle" style={{ background: p.colour }} />
                        {p.name}
                      </td>
                      <td className="py-1.5 pr-3 tabular-nums">{p.rtt === null ? "…" : `${p.rtt} ms`}</td>
                      <td className="py-1.5 pr-3 tabular-nums">{p.jitter === null ? "…" : `±${p.jitter} ms`}</td>
                      <td className="py-1.5 pr-3 tabular-nums">{p.perSec}</td>
                      <td className="py-1.5 tabular-nums">{p.gap === null ? "…" : `${p.gap} ms`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-2 text-[0.9rem] text-fg-muted">Nobody else yet. Send the invite link to someone on another phone, ideally on mobile data.</p>
          )}
          <p className="mt-3 text-[0.82rem] leading-relaxed text-fg-muted">
            Round trip: from this phone to theirs and back, through Supabase. Wobble: how much that changes. Updates only send while someone moves, so a player standing still shows few. Longest gap over the last 3 seconds shows freezes.
          </p>
        </div>
        <div className="min-w-0 text-[0.9rem]">
          <h2 className="text-[0.95rem] font-bold">This phone</h2>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-fg-muted">Players</dt>
            <dd className="tabular-nums">{stats?.players ?? 1}{stats?.isHost ? " (you run the block)" : ""}</dd>
            <dt className="text-fg-muted">Sending</dt>
            <dd className="tabular-nums">{stats?.sentPerSec ?? 0} a second</dd>
            <dt className="text-fg-muted">Sent so far</dt>
            <dd className="tabular-nums">{stats?.sentTotal ?? 0}</dd>
            <dt className="text-fg-muted">Billed so far</dt>
            <dd className="tabular-nums">{(stats?.billedMine ?? 0).toLocaleString()} messages (from this phone)</dd>
            <dt className="text-fg-muted">10 minutes like this</dt>
            <dd className="tabular-nums">
              about {(stats?.projected10min ?? 0).toLocaleString()} messages, ${cost.toFixed(2)} past the monthly allowance
            </dd>
          </dl>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
            <label className="flex items-center gap-2">
              <span className="text-fg-muted">Updates</span>
              <select id="lab-rate" value={rate} onChange={(e) => setRate(Number(e.target.value))} className="rounded-md border border-line bg-surface px-2 py-1">
                <option value={10}>10 a second</option>
                <option value={15}>15 a second</option>
                <option value={20}>20 a second</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              <span className="text-fg-muted">Fake delay</span>
              <select id="lab-lag" value={fakeLag} onChange={(e) => setFakeLag(Number(e.target.value))} className="rounded-md border border-line bg-surface px-2 py-1">
                <option value={0}>None</option>
                <option value={100}>+100 ms</option>
                <option value={200}>+200 ms</option>
                <option value={400}>+400 ms</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              <input id="lab-smooth" type="checkbox" checked={smooth} onChange={(e) => setSmooth(e.target.checked)} />
              <span>Smoothing</span>
            </label>
          </div>
        </div>
      </section>
    </main>
  );
}
