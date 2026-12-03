"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { BOXES, H, HP, PROPS, SLICKS, W, muzzle, trace, type PickKind, type Tank, type TankEvent, type TankState } from "@/lib/solo/games/tank";
import { RATIO } from "@/components/solo/games/tank-art";
import { GameAudio } from "@/lib/game-audio";
import { useSideways } from "./TankSideways";

/**
 * Tank Clash's yard on screen: the Apapa container yard from above, drawn on a canvas with the
 * painted art in /public/games/tank (scripts/art/build-tank.mjs), the armour row and both thumb
 * pads. Solo and the live matches share it; what moves the tanks is the driver: the rules on the
 * phone for Solo, the game server for matches.
 */
const SOUNDS = ["ba-blast", "ba-bounce", "ba-steel", "ba-wood", "ba-rock", "ok-crash", "mq-power"];
/** Each tank's colour, for the names and armour pips. */
const INK: Record<string, string> = { yellow: "#ffc21a", red: "#ee5a45", blue: "#4f93e6", green: "#58c27d", purple: "#b583e0", cream: "#f2f0ea" };
const PICK_ART: Record<PickKind, string> = { fix: "p-spanner", bolt: "p-bolt", tri: "p-shells", shield: "p-shield" };
const PICK_NAME: Record<PickKind, string> = { fix: "a spanner: one armour back", bolt: "a bolt: speed", tri: "shells: three at once", shield: "a shield" };

const imgs = new Map<string, HTMLImageElement>();
function art(name: string) {
  if (!RATIO[name]) return null;
  let im = imgs.get(name);
  if (!im) {
    im = new Image();
    im.src = `/games/tank/${name}.webp`;
    imgs.set(name, im);
  }
  return im.complete && im.naturalWidth ? im : null;
}
const ALL_ART = Object.keys(RATIO).filter((n) => n !== "hero");

/** How the world sits on the canvas: a 2D transform [a, b, c, d, e, f] in canvas pixels. */
type Mat = [number, number, number, number, number, number];
/** Where a world point lands on the canvas. */
const at = (m: Mat, x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]] as const;

type Fx = { k: "flash" | "boom" | "smoke" | "spark"; x: number; y: number; t: number; m: number; a?: number; r?: number; vx?: number; vy?: number; c?: string };


/** The ground, oil, shadows, containers and props: drawn once, as they never move. */
function yard(scale: number) {
  const c = document.createElement("canvas");
  c.width = W * scale;
  c.height = H * scale;
  const g = c.getContext("2d")!;
  g.scale(scale, scale);
  const ground = art("ground");
  if (ground) g.drawImage(ground, 0, 0, W, H);
  else {
    g.fillStyle = "#9b958a";
    g.fillRect(0, 0, W, H);
  }
  const oil = art("oil");
  for (const s of SLICKS) {
    if (oil) g.drawImage(oil, s.x - s.r * 1.25, s.y - s.r * 0.95, s.r * 2.5, s.r * 1.9);
    else {
      g.fillStyle = "rgba(20,16,14,.6)";
      g.beginPath();
      g.ellipse(s.x, s.y, s.r, s.r * 0.75, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  // Painted lines round every container, like the bays in a real yard.
  g.strokeStyle = "rgba(255,199,44,.55)";
  g.lineWidth = 2;
  for (const q of BOXES) g.strokeRect(q.x - 6, q.y - 6, q.w + 12, q.h + 12);
  g.fillStyle = "rgba(20,14,12,.35)";
  for (const q of [...BOXES, ...PROPS]) {
    g.beginPath();
    g.roundRect(q.x + 4, q.y + 7, q.w, q.h, 4);
    g.fill();
  }
  for (const q of BOXES) {
    const im = art(`box-${q.look}`);
    const up = q.h > q.w;
    if (!im) {
      g.fillStyle = "#c8392b";
      g.fillRect(q.x, q.y, q.w, q.h);
      continue;
    }
    if (!up) g.drawImage(im, q.x, q.y, q.w, q.h);
    else {
      g.save();
      g.translate(q.x + q.w / 2, q.y + q.h / 2);
      g.rotate(Math.PI / 2);
      g.drawImage(im, -q.h / 2, -q.w / 2, q.h, q.w);
      g.restore();
    }
  }
  for (const q of PROPS) {
    const im = art(q.kind);
    if (im) {
      // Pictures keep their shape, centred on their spot.
      const r = RATIO[q.kind] ?? 1;
      const w = Math.max(q.w, q.h * r);
      const h = w / r;
      g.drawImage(im, q.x + q.w / 2 - w / 2, q.y + q.h / 2 - h / 2 - 2, w, h);
    } else {
      g.fillStyle = "#5a504a";
      g.fillRect(q.x, q.y, q.w, q.h);
    }
  }
  return c;
}

function drawTank(g: CanvasRenderingContext2D, k: Tank, me: boolean, now: number) {
  g.save();
  g.translate(k.x, k.y);
  if (!k.hp) {
    const wr = art(`wreck-${(k.id % 3) + 1}`);
    g.rotate(k.a);
    if (wr) g.drawImage(wr, -21, -16, 42, 42 / (RATIO[`wreck-${(k.id % 3) + 1}`] ?? 1.3));
    g.restore();
    return;
  }
  // You: a soft ring, so you never lose yourself in the fight.
  if (me) {
    g.strokeStyle = "rgba(255,250,235,.75)";
    g.lineWidth = 2;
    g.setLineDash([4, 5]);
    g.beginPath();
    g.arc(0, 0, 24, now * 1.5, now * 1.5 + Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
  }
  if (k.shield > 0) {
    g.fillStyle = `rgba(110,190,255,${0.22 + 0.08 * Math.sin(now * 10)})`;
    g.strokeStyle = "rgba(190,230,255,.9)";
    g.lineWidth = 2;
    g.beginPath();
    g.arc(0, 0, 22, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  g.fillStyle = "rgba(20,14,12,.35)";
  g.save();
  g.translate(3, 5);
  g.rotate(k.a);
  g.beginPath();
  g.roundRect(-19, -14, 38, 28, 6);
  g.fill();
  g.restore();
  if (k.safe > 0 && Math.floor(k.safe * 11) % 2) g.globalAlpha = 0.45;
  const body = art(`body-${k.look}`);
  const tur = art(`turret-${k.look}`);
  g.save();
  g.rotate(k.a);
  if (body) {
    const bw = 40;
    g.drawImage(body, -bw / 2, -bw / (RATIO[`body-${k.look}`] ?? 1.37) / 2, bw, bw / (RATIO[`body-${k.look}`] ?? 1.37));
  } else {
    g.fillStyle = INK[k.look] ?? "#ccc";
    g.fillRect(-18, -13, 36, 26);
  }
  g.restore();
  g.save();
  g.rotate(k.ta);
  // The turret's round end sits on the hull; the barrel reaches forward.
  const th = 21;
  if (tur) g.drawImage(tur, -th / 2, -th / 2, th * (RATIO[`turret-${k.look}`] ?? 1.34), th);
  else {
    g.fillStyle = "#3b3430";
    g.fillRect(0, -3, 22, 6);
    g.beginPath();
    g.arc(0, 0, 9, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  g.globalAlpha = 1;
  g.restore();
}

/** Names and spare shells, always upright on the screen, even when the yard is turned. */
function names(g: CanvasRenderingContext2D, s: TankState, meId: number, m: Mat) {
  const u = Math.hypot(m[0], m[1]);
  const turned = Math.abs(m[0]) < 1e-6;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.font = `800 ${11 * u}px Manrope, system-ui, sans-serif`;
  g.textAlign = "center";
  g.lineJoin = "round";
  const cw = g.canvas.width;
  for (const k of s.tanks) {
    if (!k.hp) continue;
    const [cx, cy] = at(m, k.x, k.y);
    const top = turned ? cy < 40 * u : k.y < 40;
    const nx = Math.max(22 * u, Math.min(cw - 22 * u, cx));
    const ny = top ? cy + 34 * u : cy - 25 * u;
    g.lineWidth = 3.5 * u;
    g.strokeStyle = "#1d1512";
    g.fillStyle = k.id === meId ? "#fff" : (INK[k.look] ?? "#fff");
    const label = k.id === meId ? "You" : k.name;
    g.strokeText(label, nx, ny);
    g.fillText(label, nx, ny);
    if (k.tri) {
      g.fillStyle = "#ffd257";
      for (let i = 0; i < k.tri; i++) {
        g.beginPath();
        g.arc(cx + (-6 + i * 6) * u, cy + 25 * u, 2.2 * u, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  g.restore();
}

/**
 * Sideways, the yard is wider than it is tall but a phone is wider still. The strips either side
 * show the yard carrying on past a fence (the floor mirrored, darker), so the picture fills the
 * screen without stretching the art, and the thumbs rest over them, not over the fight.
 */
function beyond(g: CanvasRenderingContext2D, floor: HTMLCanvasElement | null) {
  g.fillStyle = "#5d5850";
  g.fillRect(-W, -H, W * 3, H * 3);
  if (floor) {
    for (const [ty, sy] of [[0, -1], [2 * H, -1]] as const) {
      g.save();
      g.translate(0, ty);
      g.scale(1, sy);
      g.drawImage(floor, 0, 0, W, H);
      g.restore();
    }
  }
  g.fillStyle = "rgba(16,12,10,.5)";
  g.fillRect(-W, -H, W * 3, H);
  g.fillRect(-W, H, W * 3, H);
  // The fence: posts and wire along both short ends of the yard.
  g.strokeStyle = "rgba(235,228,210,.75)";
  g.lineWidth = 2;
  g.setLineDash([2, 4]);
  for (const y of [-3, H + 3]) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(W, y);
    g.stroke();
  }
  g.setLineDash([]);
  g.fillStyle = "#3d3832";
  for (let x = 0; x <= W; x += 30) {
    g.fillRect(x - 2, -6, 4, 6);
    g.fillRect(x - 2, H, 4, 6);
  }
}

function render(g: CanvasRenderingContext2D, m: Mat, turned: boolean, floor: HTMLCanvasElement | null, decal: HTMLCanvasElement, s: TankState, fx: Fx[], aim: number | null, shake: number, now: number, meId: number) {
  g.setTransform(...m);
  if (turned) beyond(g, floor);
  g.save();
  if (shake > 0) g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  if (floor) g.drawImage(floor, 0, 0, W, H);
  g.drawImage(decal, 0, 0, W, H);
  // Barriers and crates.
  for (const q of s.walls) {
    if (q.kind === "crate") {
      const im = art(q.hp > 0 ? "crate" : "crate-broken");
      if (im) g.drawImage(im, q.x - 2, q.y - 3, q.w + 4, q.h + 4);
      continue;
    }
    if (q.hp <= 0) continue;
    const im = art("barrier");
    g.fillStyle = "rgba(20,14,12,.3)";
    g.fillRect(q.x + 3, q.y + 7, q.w, q.h - 4);
    g.save();
    if (q.hp < 2) {
      // Cracked: knocked a little skew.
      g.translate(q.x + q.w / 2, q.y + q.h / 2);
      g.rotate(0.09);
      g.translate(-q.x - q.w / 2, -q.y - q.h / 2);
    }
    if (im) g.drawImage(im, q.x - 1, q.y - 2, q.w + 2, q.h + 4);
    else {
      g.fillStyle = "#e8e0d0";
      g.fillRect(q.x, q.y, q.w, q.h);
    }
    g.restore();
  }
  // Pickups, bobbing.
  for (const p of s.pickups) {
    const y = p.y + Math.sin(now * 3.3 + p.id) * 2;
    g.fillStyle = "rgba(20,14,12,.3)";
    g.beginPath();
    g.ellipse(p.x + 2, p.y + 11, 11, 4.5, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "rgba(255,240,190,.85)";
    g.beginPath();
    g.arc(p.x, y, 13 + Math.sin(now * 6) * 1.2, 0, Math.PI * 2);
    g.fill();
    const im = art(PICK_ART[p.kind]);
    if (im) {
      const r = RATIO[PICK_ART[p.kind]] ?? 1;
      const w = r >= 1 ? 22 : 22 * r;
      const h = w / r;
      g.drawImage(im, p.x - w / 2, y - h / 2, w, h);
    }
  }
  for (const k of s.tanks) if (!k.hp) drawTank(g, k, false, now);
  // Aiming by hand: the dotted line shows every bounce.
  const me = s.tanks[meId];
  if (aim != null && me?.hp) {
    const [mx, my] = muzzle(s, me);
    const pts = trace(s, mx, my, me.ta);
    g.strokeStyle = "rgba(255,255,255,.9)";
    g.lineWidth = 2.4;
    g.setLineDash([3, 7]);
    g.lineCap = "round";
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = "#ffd257";
    for (const [x, y] of pts.slice(1, -1)) {
      g.beginPath();
      g.arc(x, y, 3.4, 0, Math.PI * 2);
      g.fill();
    }
  }
  const shell = art("shell");
  for (const t of s.shells) {
    g.save();
    g.translate(t.x, t.y);
    g.rotate(Math.atan2(t.vy, t.vx));
    g.fillStyle = "rgba(255,214,120,.35)";
    g.fillRect(-16, -1.5, 12, 3);
    if (shell) g.drawImage(shell, -7, -2.6, 14, 5.2);
    else {
      g.fillStyle = "#e9b64a";
      g.fillRect(-5, -3, 10, 6);
    }
    g.restore();
  }
  for (const k of s.tanks) if (k.hp) drawTank(g, k, k.id === meId, now);
  const flash = art("flash");
  const boom = art("boom");
  const smoke = art("smoke");
  for (const f of fx) {
    const q = Math.max(0, f.t / f.m);
    if (f.k === "flash" && flash) {
      g.save();
      g.translate(f.x, f.y);
      g.rotate(f.a ?? 0);
      g.globalAlpha = q;
      g.drawImage(flash, -2, -7, 21, 14);
      g.restore();
    } else if (f.k === "boom") {
      const r = (f.r ?? 20) * (1.2 - q * 0.6);
      g.globalAlpha = Math.min(1, q * 1.6);
      if (boom) g.drawImage(boom, f.x - r, f.y - r, r * 2, r * 2);
      g.globalAlpha = 1;
    } else if (f.k === "smoke") {
      const r = f.r ?? 6;
      g.globalAlpha = q * 0.55;
      if (smoke) g.drawImage(smoke, f.x - r, f.y - r, r * 2, r * 2);
      g.globalAlpha = 1;
    } else if (f.k === "spark") {
      g.fillStyle = f.c ?? "#ffd257";
      g.globalAlpha = Math.min(1, q * 1.5);
      g.beginPath();
      g.arc(f.x, f.y, 2, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    }
  }
  g.restore();
  names(g, s, meId, m);
}

/** Your thumbs and keys this frame. `shot`: the fire pad was let go (aim null: at the nearest tank). */
export type Controls = { x: number; y: number; aim: number | null; hold: boolean; shot: { aim: number | null } | null };

/** What moves the yard. Called every frame; kept in a ref, so it may change between renders. */
export type ArenaDriver = {
  /** The yard to draw now. */
  state: () => TankState;
  /** Is the round on (not counting down, paused, waiting or over)? */
  running: () => boolean;
  /** Effects stop moving while paused. */
  paused?: () => boolean;
  /** Move the round on by dt seconds with your controls; returns what happened. Only called while running. */
  tick: (dt: number, mine: Controls) => TankEvent[];
};

export function TankArena({
  driver,
  meId,
  soundOn,
  overlay,
  onFrame,
  label,
  pauseCtl,
}: {
  driver: ArenaDriver;
  /** Which tank is yours. */
  meId: number;
  soundOn: boolean;
  /** Drawn over the yard: the countdown, a waiting message. */
  overlay?: ReactNode;
  /** After each running frame, with what happened in it. */
  onFrame?: (s: TankState, events: TankEvent[]) => void;
  /** Who else is in the yard, for screen readers. */
  label?: string;
  /** Solo only: pause and carry on from inside the game, as full screen hides the page's own. */
  pauseCtl?: { pause: () => void; resume: () => void };
}) {
  const sw = useSideways();
  const side = !!sw?.side;
  const sideRef = useRef(side);
  sideRef.current = side;
  const [pausedNow, setPausedNow] = useState(false);
  const drv = useRef(driver);
  drv.current = driver;
  const frameCb = useRef(onFrame);
  frameCb.current = onFrame;
  const meRef = useRef(meId);
  meRef.current = meId;
  const canvas = useRef<HTMLCanvasElement>(null);
  const hudOf = (s: TankState) => ({ time: Math.ceil(s.time), tanks: s.tanks.map((k) => ({ name: k.name, look: k.look, hp: k.hp })) });
  const [hud, setHud] = useState(() => hudOf(driver.state()));
  const [said, setSaid] = useState("");
  const input = useRef<{ x: number; y: number; aim: number | null; shot: { aim: number | null } | null; keys: Set<string> }>({ x: 0, y: 0, aim: null, shot: null, keys: new Set() });
  const [aiming, setAiming] = useState(false);
  const audio = useRef<GameAudio | null>(null);
  const stickKnob = useRef<HTMLDivElement>(null);
  const fireKnob = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const au = new GameAudio(soundOn);
    audio.current = au;
    au.preload(SOUNDS);
    return () => au.dispose();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one mixer for the round
  }, []);

  // Bring the whole yard and the pads into view as the round starts.
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = wrap.current;
    if (el && el.getBoundingClientRect().bottom > window.innerHeight) el.scrollIntoView({ block: "end", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, []);

  // The loop: rules, effects and drawing, every frame.
  useEffect(() => {
    // Upright and sideways each have their own canvas: draw on whichever is on screen.
    let cv = canvas.current!;
    let g = cv.getContext("2d")!;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    // Upright the canvas is the yard's own shape; sideways it fills the screen, turned.
    let m: Mat = [dpr, 0, 0, dpr, 0, 0];
    let turned = false;
    let sizeKey = "";
    let floorScale = 0;
    const fit = () => {
      if (canvas.current && canvas.current !== cv) {
        cv = canvas.current;
        g = cv.getContext("2d")!;
        sizeKey = "";
      }
      const sideNow = sideRef.current;
      const cw = cv.clientWidth;
      const ch = cv.clientHeight;
      const key = `${sideNow}:${cw}x${ch}`;
      if (key === sizeKey || !cw || !ch) return;
      sizeKey = key;
      turned = sideNow;
      if (!sideNow) {
        cv.width = W * dpr;
        cv.height = H * dpr;
        m = [dpr, 0, 0, dpr, 0, 0];
      } else {
        const r = Math.min(2, dpr);
        cv.width = Math.round(cw * r);
        cv.height = Math.round(ch * r);
        const u = Math.min(cv.height / W, cv.width / H);
        const ox = (cv.width - H * u) / 2;
        const oy = (cv.height - W * u) / 2;
        // World x runs up the screen, world y runs left to right.
        m = [0, -u, u, 0, ox, W * u + oy];
      }
    };
    let floor: HTMLCanvasElement | null = null;
    let loaded = 0;
    let pausedSeen = false;
    const decal = document.createElement("canvas");
    decal.width = W * 2;
    decal.height = H * 2;
    const dg = decal.getContext("2d")!;
    dg.scale(2, 2);
    // Start loading every picture; the yard is redrawn as they arrive.
    for (const n of ALL_ART) art(n);
    const tracks = new Map<number, { x: number; y: number }>();
    let fx: Fx[] = [];
    let shake = 0;
    let lastT = performance.now();
    let raf = 0;
    let hudAt = 0;

    const smoke = (x: number, y: number, t: number, r: number) => fx.push({ k: "smoke", x: x + (Math.random() - 0.5) * 6, y: y + (Math.random() - 0.5) * 6, vx: (Math.random() - 0.5) * 28, vy: -4 - Math.random() * 18, r, t, m: t });
    const spark = (x: number, y: number, n: number, c: string, v = 150) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = (0.3 + Math.random() * 0.7) * v;
        fx.push({ k: "spark", x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, c, t: 0.25 + Math.random() * 0.25, m: 0.5 });
      }
    };
    const scorch = (x: number, y: number, q: number) => {
      const gr = dg.createRadialGradient(x, y, 1, x, y, q);
      gr.addColorStop(0, "rgba(18,13,11,.7)");
      gr.addColorStop(1, "rgba(18,13,11,0)");
      dg.fillStyle = gr;
      dg.fillRect(x - q, y - q, q * 2, q * 2);
    };
    const nameOf = (id: number) => (id === meRef.current ? "You" : (drv.current.state().tanks[id]?.name ?? ""));

    const react = (e: TankEvent) => {
      const au = audio.current;
      const me = meRef.current;
      switch (e.kind) {
        case "fire":
          fx.push({ k: "flash", x: e.x, y: e.y, a: e.a, t: 0.1, m: 0.1 });
          for (let i = 0; i < 3; i++) smoke(e.x, e.y, 0.5, 5);
          au?.sfx("ba-blast", { volume: e.tank === me ? 0.45 : 0.18, rate: 1.4 + Math.random() * 0.2 });
          if (e.tank === me) navigator.vibrate?.(8);
          break;
        case "bounce":
          spark(e.x, e.y, 5, "#ffe08a", 110);
          au?.sfx("ba-bounce", { volume: 0.25 });
          break;
        case "blocked":
          spark(e.x, e.y, 6, "#bfe6ff");
          au?.sfx("ba-steel", { volume: 0.3 });
          break;
        case "hit":
          fx.push({ k: "boom", x: e.x, y: e.y, r: e.out ? 40 : 18, t: 0.45, m: 0.45 });
          spark(e.x, e.y, e.out ? 24 : 10, "#ffd257", e.out ? 220 : 150);
          for (let i = 0; i < (e.out ? 12 : 3); i++) smoke(e.x, e.y, 0.7 + Math.random() * 0.7, e.out ? 12 : 7);
          scorch(e.x, e.y, e.out ? 24 : 9);
          shake = Math.max(shake, e.out ? 9 : e.tank === me ? 6 : 3);
          au?.sfx(e.out ? "ok-crash" : "ba-steel", { volume: e.out ? 0.7 : 0.5 });
          if (e.tank === me) navigator.vibrate?.(e.out ? 120 : 45);
          if (e.out) setSaid(e.tank === me ? `${nameOf(e.by)} knocked you out.` : e.by === me ? `You knocked out ${nameOf(e.tank)}.` : `${nameOf(e.by)} knocked out ${nameOf(e.tank)}.`);
          else if (e.tank === me) setSaid(`Hit by ${nameOf(e.by)}.`);
          break;
        case "break":
          spark(e.x, e.y, 10, "#ffffff");
          if (e.gone) {
            fx.push({ k: "boom", x: e.x, y: e.y, r: 16, t: 0.4, m: 0.4 });
            for (let i = 0; i < 4; i++) smoke(e.x, e.y, 0.6, 7);
            if (e.what === "barrier") setSaid("A barrier is down. New short cut.");
          }
          au?.sfx(e.what === "crate" ? "ba-wood" : "ba-rock", { volume: 0.5 });
          break;
        case "pick":
          spark(e.x, e.y, 10, "#fff0b3", 110);
          if (e.tank === me) {
            au?.sfx("mq-power", { volume: 0.6 });
            setSaid(`You picked up ${PICK_NAME[e.what]}.`);
          }
          break;
        case "over":
          break;
      }
    };

    const frame = (ts: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.033, (ts - lastT) / 1000 || 0.016);
      lastT = ts;
      const d = drv.current;
      const now = ts / 1000;
      // The yard picture, redrawn as the art arrives.
      fit();
      const unit = Math.hypot(m[0], m[1]);
      const have = ALL_ART.filter((n) => art(n)).length;
      if (!floor || have !== loaded || Math.abs(unit - floorScale) > 0.01) {
        loaded = have;
        floorScale = unit;
        floor = yard(unit);
      }
      const p = !!d.paused?.();
      if (p !== pausedSeen) {
        pausedSeen = p;
        setPausedNow(p);
      }
      if (d.running()) {
        const i = input.current;
        let x = i.x;
        let y = i.y;
        const k = i.keys;
        if (k.has("ArrowLeft") || k.has("a")) x = -1;
        if (k.has("ArrowRight") || k.has("d")) x = 1;
        if (k.has("ArrowUp") || k.has("w")) y = -1;
        if (k.has("ArrowDown") || k.has("s")) y = 1;
        // Sideways, the screen's right is the yard's down and the screen's up is the yard's right.
        if (turned) [x, y] = [-y, x];
        const shot = i.shot;
        i.shot = null;
        const before = d.state().tanks.map((t) => ({ x: t.x, y: t.y }));
        const events = d.tick(dt, { x, y, aim: i.aim, hold: k.has(" "), shot });
        const s = d.state();
        for (const e of events) react(e);
        // Tyre tracks on the concrete.
        s.tanks.forEach((t, n) => {
          if (!t.hp) return;
          const lastMark = tracks.get(t.id) ?? before[n] ?? t;
          if (Math.hypot(t.x - lastMark.x, t.y - lastMark.y) < 6) return;
          tracks.set(t.id, { x: t.x, y: t.y });
          const slick = SLICKS.some((q) => Math.hypot(q.x - t.x, q.y - t.y) < q.r);
          dg.save();
          dg.translate(t.x, t.y);
          dg.rotate(t.a);
          dg.fillStyle = slick ? "rgba(15,12,10,.4)" : "rgba(40,32,27,.16)";
          for (const ty of [-13, 9]) dg.fillRect(-8, ty, 3, 4);
          dg.restore();
          if (t.fast > 0) smoke(t.x - Math.cos(t.a) * 18, t.y - Math.sin(t.a) * 18, 0.3, 3);
        });
        for (const t of s.tanks) if (!t.hp && Math.random() < dt * 3) smoke(t.x, t.y, 1.3, 8);
        frameCb.current?.(s, events);
        if (now - hudAt > 0.2 || s.over || events.some((e) => e.kind === "hit" || e.kind === "pick")) {
          hudAt = now;
          setHud(hudOf(s));
        }
      }
      // Effects keep moving, even after the end.
      if (!d.paused?.()) {
        for (const f of fx) {
          f.t -= dt;
          if (f.vx != null && f.vy != null) {
            f.x += f.vx * dt;
            f.y += f.vy * dt;
            if (f.k === "smoke") f.r = (f.r ?? 6) + dt * 9;
            else {
              f.vx *= 1 - dt * 3;
              f.vy *= 1 - dt * 3;
            }
          }
        }
        fx = fx.filter((f) => f.t > 0);
        shake = Math.max(0, shake - dt * 22);
      }
      render(g, m, turned, floor, decal, d.state(), fx, input.current.aim, shake, now, meRef.current);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Keyboard: arrows or WASD to drive, space to fire.
  useEffect(() => {
    const keys = input.current.keys;
    const watch = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " ", "a", "d", "w", "s"];
    const down = (e: KeyboardEvent) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (!watch.includes(k)) return;
      if ((e.target as HTMLElement | null)?.closest("input, textarea")) return;
      e.preventDefault();
      keys.add(k);
    };
    const up = (e: KeyboardEvent) => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    const clear = () => keys.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, []);

  /** A thumb pad: drag from wherever you touch it. */
  // Which finger is on each pad, and where it landed: kept across re-renders.
  const touches = useRef<Record<string, { id: number | null; sx: number; sy: number }>>({ stick: { id: null, sx: 0, sy: 0 }, fire: { id: null, sx: 0, sy: 0 } });
  const pad = (which: "stick" | "fire", knob: React.RefObject<HTMLDivElement | null>, move: (x: number, y: number) => void, up: (ok: boolean) => void) => {
    const t = touches.current[which]!;
    return {
      onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
        const id = (t.id = e.pointerId);
        try {
          e.currentTarget.setPointerCapture(id);
        } catch {
          // Older browsers: the pad still works while the thumb stays on it.
        }
        t.sx = e.clientX;
        t.sy = e.clientY;
        const r = e.currentTarget.getBoundingClientRect();
        const kn = knob.current;
        if (kn) {
          kn.style.left = `${t.sx - r.left}px`;
          kn.style.top = `${t.sy - r.top}px`;
          kn.style.transform = "";
          kn.hidden = false;
        }
      },
      onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.pointerId !== t.id) return;
        let x = (e.clientX - t.sx) / 38;
        let y = (e.clientY - t.sy) / 38;
        const m = Math.hypot(x, y);
        if (m > 1) {
          x /= m;
          y /= m;
        }
        if (knob.current) knob.current.style.transform = `translate(${x * 28}px, ${y * 28}px)`;
        move(x, y);
      },
      onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.pointerId !== t.id) return;
        t.id = null;
        if (knob.current) knob.current.hidden = true;
        up(true);
      },
      onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.pointerId !== t.id) return;
        t.id = null;
        if (knob.current) knob.current.hidden = true;
        up(false);
      },
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    };
  };
  const stick = pad(
    "stick",
    stickKnob,
    (x, y) => {
      input.current.x = x;
      input.current.y = y;
    },
    () => {
      input.current.x = 0;
      input.current.y = 0;
    },
  );
  const trigger = pad(
    "fire",
    fireKnob,
    (x, y) => {
      // A short drag is still a tap; a longer one aims by hand.
      if (Math.hypot(x, y) > 0.35) {
        input.current.aim = sideRef.current ? Math.atan2(x, -y) : Math.atan2(y, x);
        setAiming(true);
      }
    },
    (ok) => {
      const i = input.current;
      if (ok && drv.current.running()) i.shot = { aim: i.aim };
      i.aim = null;
      setAiming(false);
    },
  );

  const clock = `${Math.floor(hud.time / 60)}:${String(hud.time % 60).padStart(2, "0")}`;
  const myLook = hud.tanks[meId]?.look ?? "yellow";
  const yardLabel = `The container yard from above. You are the ${myLook} tank. ${label ? `${label} ` : ""}${hud.tanks.filter((t) => t.hp).length} tanks still rolling.`;
  const stickLabel = "Drive: drag in the direction you want to go. Arrow keys work too.";
  const fireLabel = "Fire: tap to fire at the nearest tank, or drag to aim and let go to fire. Space works too.";

  if (side) {
    return (
      // Sideways: the yard fills the screen and the controls float over it, see-through.
      <div ref={wrap} className="fixed inset-0 z-[90] select-none overflow-hidden bg-[#2b2824]" style={{ touchAction: "none" }}>
        <div data-tour="tank-yard" className="absolute inset-0">
          <canvas ref={canvas} className="block h-full w-full" role="img" aria-label={yardLabel} />
          {overlay}
          {aiming ? <p className="pointer-events-none absolute inset-x-0 top-14 text-center text-[0.85rem] font-bold text-white [text-shadow:0_1px_3px_#000]">Let go to fire</p> : null}
        </div>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
        {/* Thumbs: the whole lower left drives, the lower right fires. */}
        <div data-tour="tank-stick" {...stick} className="absolute bottom-0 left-0 h-[72%] w-[40%]" role="application" aria-label={stickLabel}>
          <div aria-hidden className="pointer-events-none absolute bottom-[12%] left-[16%] grid h-28 w-28 place-items-center rounded-full border-2 border-white/40 bg-white/10">
            <div className="h-11 w-11 rounded-full border-2 border-white/45 bg-white/15" />
          </div>
          <div ref={stickKnob} hidden className="pointer-events-none absolute -m-[28px] h-14 w-14 rounded-full bg-[#f3efe3]/70 shadow-[inset_0_-6px_0_rgba(207,200,180,.7)]" />
        </div>
        <div data-tour="tank-fire" {...trigger} className="absolute bottom-0 right-0 h-[66%] w-[32%]" role="application" aria-label={fireLabel}>
          <div aria-hidden className="pointer-events-none absolute bottom-[12%] right-[18%] grid h-[104px] w-[104px] place-items-center rounded-full border-2 border-[#ff8a75]/70 bg-[#d2432a]/35">
            <svg viewBox="0 0 40 40" className="h-10 w-10">
              <circle cx="20" cy="20" r="11" fill="none" stroke="#fff" strokeWidth="2.5" />
              <path d="M20 3v8M20 29v8M3 20h8M29 20h8" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
          </div>
          <div ref={fireKnob} hidden className="pointer-events-none absolute -m-[28px] h-14 w-14 rounded-full bg-[#d2432a]/75 shadow-[inset_0_-6px_0_rgba(147,40,26,.7)]" />
        </div>
        {/* Armour, the clock and the way out, in a slim see-through strip along the top. */}
        <div className="pointer-events-none absolute inset-x-0 top-2 flex justify-center px-2">
          <div className="pointer-events-auto flex max-w-full items-center gap-2 overflow-x-auto rounded-full bg-[rgba(12,38,54,.55)] px-2 py-1 backdrop-blur-[2px] [scrollbar-width:none]">
            {hud.tanks.map((t, i) => (
              <span key={i} className={`flex shrink-0 items-center gap-1.5 text-[0.72rem] font-extrabold text-[#f3efe3] ${t.hp ? "" : "opacity-40"}`}>
                <span className="max-w-[4.5rem] truncate">{i === meId ? "You" : t.name}</span>
                <span className="flex gap-[2px]" aria-label={`${t.hp} armour left`}>
                  {Array.from({ length: HP }, (_, n) => (
                    <i key={n} className="h-[6px] w-[9px] rounded-[2px]" style={{ background: n < t.hp ? INK[t.look] : "rgba(52,92,116,.8)" }} />
                  ))}
                </span>
              </span>
            ))}
            <span className="shrink-0 px-1 font-extrabold tabular-nums text-[#ffc21a]" aria-label={`${hud.time} seconds left`}>
              {clock}
            </span>
            {pauseCtl ? (
              <button type="button" onClick={pauseCtl.pause} className="shrink-0 rounded-full bg-white/20 px-2.5 py-0.5 text-[0.72rem] font-extrabold text-white">
                Pause
              </button>
            ) : null}
            <button type="button" onClick={sw?.leave} className="shrink-0 rounded-full bg-white/20 px-2.5 py-0.5 text-[0.72rem] font-extrabold text-white">
              Upright
            </button>
          </div>
        </div>
        {pauseCtl && pausedNow ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[rgba(12,20,26,.72)] text-white">
            <p className="display text-[1.7rem]">Paused</p>
            <button type="button" onClick={pauseCtl.resume} className="rounded-full bg-[#ffc21a] px-6 py-2.5 font-extrabold text-[#1d1512]">
              Carry on
            </button>
            <button type="button" onClick={sw?.leave} className="text-[0.85rem] font-semibold underline underline-offset-4">
              Play upright
            </button>
          </div>
        ) : null}
        {sw?.turn ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0c2636] px-8 text-center text-white" role="alert">
            <svg width="96" height="96" viewBox="0 0 120 120" aria-hidden>
              <rect x="38" y="20" width="44" height="80" rx="8" fill="none" stroke="#ffc21a" strokeWidth="5" />
              <path d="M96 70 a36 36 0 0 1 -30 34" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
              <path d="M60 98 l8 8 l-2 -11z" fill="#fff" />
            </svg>
            <p className="display text-[1.6rem] leading-tight">Turn your phone sideways</p>
            <button type="button" onClick={sw.leave} className="text-[0.9rem] font-semibold underline underline-offset-4">
              Play upright instead
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    // Sized so the armour row, the yard and both pads fit on one phone screen together.
    <div ref={wrap} className="mx-auto select-none" style={{ width: "min(100%, 440px, max(280px, calc((100svh - 330px) * 0.6667)))" }}>
      {sw ? (
        <button type="button" onClick={sw.enter} className="mb-2 flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#ffc21a] py-2 text-[0.9rem] font-extrabold text-[#1d1512]">
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
            <rect x="3" y="7" width="18" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
          Play sideways, full screen
        </button>
      ) : null}
      <div className="mb-2 flex items-stretch gap-1.5">
        {hud.tanks.map((t, i) => (
          <div key={i} className={`min-w-0 flex-1 rounded-[10px] bg-[#0c2636] px-1 pb-1 pt-1 text-center text-[0.72rem] font-extrabold leading-tight text-[#f3efe3] ${t.hp ? "" : "opacity-40"}`} style={{ borderBottom: `4px solid ${INK[t.look]}` }}>
            <span className="block truncate">{i === meId ? "You" : t.name}</span>
            <span className="mt-1 flex justify-center gap-[3px]" aria-label={`${t.hp} armour left`}>
              {Array.from({ length: HP }, (_, n) => (
                <i key={n} className="h-[6px] w-[11px] rounded-[2px]" style={{ background: n < t.hp ? INK[t.look] : "#345c74" }} />
              ))}
            </span>
          </div>
        ))}
        <div className="flex items-center rounded-[10px] bg-[#0c2636] px-2.5 font-extrabold tabular-nums text-[#ffc21a]" aria-label={`${hud.time} seconds left`}>
          {clock}
        </div>
      </div>
      <div data-tour="tank-yard" className="relative overflow-hidden rounded-[16px] border-4 border-[#1d1512] bg-[#8d8a83]" style={{ aspectRatio: `${W} / ${H}`, touchAction: "none" }}>
        <canvas ref={canvas} className="block h-full w-full" role="img" aria-label={yardLabel} />
        {overlay}
        {aiming ? <p className="pointer-events-none absolute inset-x-0 top-2 text-center text-[0.8rem] font-bold text-white [text-shadow:0_1px_3px_#000]">Let go to fire</p> : null}
      </div>
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
      <div className="mt-3 grid h-[118px] touch-none grid-cols-2 gap-3">
        <div data-tour="tank-stick" {...stick} className="relative grid place-items-center rounded-[18px] border-[3px] border-[#1f4c66] bg-[#0c2636] text-center text-[0.88rem] font-bold leading-snug text-[#9dc3d6]" role="application" aria-label={stickLabel}>
          Drag to drive
          <div ref={stickKnob} hidden className="pointer-events-none absolute -m-[28px] h-14 w-14 rounded-full bg-[#f3efe3] shadow-[inset_0_-6px_0_#cfc8b4]" />
        </div>
        <div data-tour="tank-fire" {...trigger} className="relative grid place-items-center rounded-[18px] border-[3px] border-[#8c2d20] bg-[#5a1c14] text-center text-[0.88rem] font-bold leading-snug text-[#ffd9cf]" role="application" aria-label={fireLabel}>
          <span>
            Tap to fire
            <br />
            Drag to aim a bounce
          </span>
          <div ref={fireKnob} hidden className="pointer-events-none absolute -m-[28px] h-14 w-14 rounded-full bg-[#d2432a] shadow-[inset_0_-6px_0_#93281a]" />
        </div>
      </div>
    </div>
  );
}

/** The big 3, 2, 1, Go over the yard. */
export function CountOverlay({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <span className="display text-[4.5rem] text-white [text-shadow:0_4px_0_#1c1416]">{n === 1 ? "Go!" : n - 1}</span>
    </div>
  );
}
