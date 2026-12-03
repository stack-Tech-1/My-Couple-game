/**
 * Amah's Tank Clash game server (a Cloudflare Worker). Each round of a match runs in its own
 * Durable Object, named after the session and round, using the same rules as Solo
 * (src/lib/solo/games/tank.ts). The server runs the rules; phones only send their controls,
 * so nobody can fake a hit from their own phone.
 *
 * GET /match?ticket=…  (WebSocket upgrade). The ticket is signed by Amah (see src/lib/tank/net.ts).
 */
import { DurableObject } from "cloudflare:workers";
import { newTank, step, type Input, type TankEvent, type TankState } from "../../../src/lib/solo/games/tank";
import { FRAME_SECONDS, TEAM_BOT_LEVEL, TICK_SECONDS, frameOf, readPass, roundSeed, signPass, tankRoster, type ClientMsg, type RoundResult, type ServerMsg, type Ticket } from "../../../src/lib/tank/net";

export interface Env {
  TANK_SECRET: string;
  MATCH: DurableObjectNamespace<Match>;
  /** Which sites may open a match (comma separated origins). Empty: any. */
  ALLOWED_ORIGINS?: string;
  /** Tests only: shorter rounds. */
  ROUND_SECONDS?: string;
}

const worker = {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/health") return new Response("ok");
    if (url.pathname !== "/match") return new Response("Not found", { status: 404 });
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    const origin = req.headers.get("Origin") ?? "";
    const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (allowed.length && !allowed.some((a) => origin === a || (a.startsWith("*.") && origin.endsWith(a.slice(1))))) return new Response("Not allowed", { status: 403 });
    const pass = url.searchParams.get("ticket") ?? "";
    const t = await readPass<Ticket>(env.TANK_SECRET, pass);
    if (!t || t.exp < Date.now() / 1000) return new Response("That pass has run out. Reload the game.", { status: 401 });
    const stub = env.MATCH.get(env.MATCH.idFromName(`${t.sid}:${t.r}`));
    return stub.fetch(new Request(`https://match/join?ticket=${encodeURIComponent(pass)}`, req));
  },
};
export default worker;

type Seat = { ws: WebSocket | null; name: string; input: Input & { hold: boolean }; shot: { aim: number | null } | null; left: number | null };

/** Close a round nobody is connected to after this long. */
const EMPTY_LIMIT_MS = 60_000;
/** Start without a player who hasn't come after this long: their tank sits still. */
const WAIT_LIMIT_MS = 45_000;

export class Match extends DurableObject<Env> {
  private ticket: Ticket | null = null;
  private seats: Seat[] = [];
  private slots: number[] = [];
  private s: TankState | null = null;
  private phase: "wait" | "count" | "play" | "over" = "wait";
  private timer: ReturnType<typeof setInterval> | null = null;
  private waitSince = 0;
  private events: TankEvent[] = [];
  private ticks = 0;
  private result: string | null = null;
  private winner: number | null = null;

  async fetch(req: Request): Promise<Response> {
    const pass = new URL(req.url).searchParams.get("ticket") ?? "";
    const t = await readPass<Ticket>(this.env.TANK_SECRET, pass);
    if (!t) return new Response("Bad pass", { status: 401 });
    if (!this.ticket) this.setUp(t);
    else if (t.k !== this.ticket.k || t.mode !== this.ticket.mode || t.sid !== this.ticket.sid || t.r !== this.ticket.r) return new Response("Wrong match", { status: 409 });
    const seat = this.seats[t.slot];
    if (!seat) return new Response("No such seat", { status: 400 });

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
    server.accept();
    // A second tab or a reconnect takes the seat over.
    try {
      seat.ws?.close(4000, "Opened somewhere else");
    } catch {
      // Already closed.
    }
    seat.ws = server;
    seat.left = null;
    server.addEventListener("message", (e) => this.onMessage(t.slot, server, e.data));
    const gone = () => {
      if (seat.ws !== server) return;
      seat.ws = null;
      seat.left = Date.now();
      seat.input = { x: 0, y: 0, aim: null, fire: false, hold: false };
    };
    server.addEventListener("close", gone);
    server.addEventListener("error", gone);

    const s = this.s!;
    this.send(server, {
      t: "hello",
      slot: t.slot,
      tank: this.slots[t.slot]!,
      tanks: s.tanks.map((k) => ({ id: k.id, name: k.name, team: k.team, look: k.look, bot: k.bot })),
      frame: frameOf(s, []),
    });
    if (this.phase === "over" && this.result) this.send(server, { t: "over", winner: this.winner, result: this.result });
    this.start();
    return new Response(null, { status: 101, webSocket: client });
  }

  private setUp(t: Ticket) {
    this.ticket = t;
    const { players, slots } = tankRoster(t.names, t.mode);
    this.slots = slots;
    const secs = Number(this.env.ROUND_SECONDS) || undefined;
    this.s = newTank(roundSeed(t.k, t.r), TEAM_BOT_LEVEL, players, secs);
    this.seats = t.names.map((name) => ({ ws: null, name, input: { x: 0, y: 0, aim: null, fire: false, hold: false }, shot: null, left: null }));
    this.waitSince = Date.now();
  }

  private onMessage(slot: number, ws: WebSocket, raw: unknown) {
    if (typeof raw !== "string" || raw.length > 300) return;
    let m: ClientMsg;
    try {
      m = JSON.parse(raw) as ClientMsg;
    } catch {
      return;
    }
    const seat = this.seats[slot]!;
    const num = (n: unknown, lo: number, hi: number) => (typeof n === "number" && Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : 0);
    const angle = (a: unknown) => (typeof a === "number" && Number.isFinite(a) ? a : null);
    if (m.t === "in") seat.input = { x: num(m.x, -1, 1), y: num(m.y, -1, 1), aim: angle(m.aim), fire: false, hold: m.hold === true };
    else if (m.t === "fire") seat.shot = { aim: angle(m.aim) };
    else if (m.t === "ping") this.send(ws, { t: "pong", at: num(m.at, 0, Number.MAX_SAFE_INTEGER) });
  }

  private send(ws: WebSocket | null, m: ServerMsg) {
    if (!ws) return;
    try {
      ws.send(JSON.stringify(m));
    } catch {
      // The socket closed under us; its close handler tidies up.
    }
  }
  private all(m: ServerMsg) {
    const raw = JSON.stringify(m);
    for (const seat of this.seats) {
      try {
        seat.ws?.send(raw);
      } catch {
        // As above.
      }
    }
  }

  /** One clock for the whole round: waiting, the countdown, play and the goodbye. */
  private start() {
    if (this.timer) return;
    let countFrom = 0;
    let shown = 3;
    let lastSeen = Date.now();
    let last = Date.now();
    this.timer = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const here = this.seats.filter((q) => q.ws);
      // Nobody connected for a while (everyone left, or the others never came): close the round.
      if (here.length) lastSeen = now;
      else if (now - lastSeen > EMPTY_LIMIT_MS) return this.finish();
      if (this.phase === "wait") {
        const missing = this.seats.filter((q) => !q.ws);
        if (!missing.length || (now - this.waitSince > WAIT_LIMIT_MS && here.length)) {
          this.phase = "count";
          countFrom = now;
          shown = 3;
          this.all({ t: "count", n: 3 });
        } else if (this.ticks++ % 30 === 0) this.all({ t: "wait", for: missing.map((q) => q.name) });
        return;
      }
      if (this.phase === "count") {
        const n = 3 - Math.floor((now - countFrom) / 650);
        if (n <= 0) this.phase = "play";
        else if (n !== shown) {
          shown = n;
          this.all({ t: "count", n });
        }
        return;
      }
      if (this.phase === "play") {
        const s = this.s!;
        const inputs: Record<number, Input> = {};
        this.seats.forEach((q, i) => {
          const shot = q.shot;
          q.shot = null;
          inputs[this.slots[i]!] = { x: q.input.x, y: q.input.y, aim: shot ? shot.aim : q.input.aim, fire: !!shot || q.input.hold };
        });
        this.events.push(...step(s, inputs, Math.min(dt, TICK_SECONDS * 2)));
        this.ticks++;
        if (this.ticks % Math.round(FRAME_SECONDS / TICK_SECONDS) === 0 || s.over) {
          this.all({ t: "f", ...frameOf(s, this.events) });
          this.events = [];
        }
        if (s.over) void this.end();
      }
    }, TICK_SECONDS * 1000);
  }

  private async end() {
    if (this.phase === "over") return;
    this.phase = "over";
    const t = this.ticket!;
    const s = this.s!;
    const result: RoundResult = { k: t.k, r: t.r, w: s.winner, st: this.slots.map((id) => ({ hits: s.tanks[id]!.hits, kos: s.tanks[id]!.kos, hp: s.tanks[id]!.hp })) };
    this.winner = s.winner;
    this.result = await signPass(this.env.TANK_SECRET, result);
    this.all({ t: "over", winner: s.winner, result: this.result });
    // Stay a little while for anyone reconnecting, then let the round go.
    setTimeout(() => this.finish(), 20_000);
  }

  private finish() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const q of this.seats) {
      try {
        q.ws?.close(1000, "Round over");
      } catch {
        // Already gone.
      }
      q.ws = null;
    }
  }
}
