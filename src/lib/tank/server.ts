import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import { readPass, signPass, type RoundResult, type Ticket } from "./net";
import type { TankYardState } from "@/games/tank-yard/logic";

/** Tank Clash's link to the game server: the shared secret, and where the server is. */
export const tankServer = () => {
  const secret = process.env.TANK_SECRET ?? "";
  const url = process.env.NEXT_PUBLIC_TANK_URL ?? "";
  return secret && url ? { secret, url } : null;
};

/** A pass into this round of the match, for one of its players. Lasts ten minutes. */
export async function tankTicket(sessionId: string, userId: string, names: string[]): Promise<{ url: string; round: number } | null> {
  const srv = tankServer();
  if (!srv) return null;
  const { data } = await supabaseAdmin().from("game_secrets").select("state").eq("session_id", sessionId).single();
  const s = data?.state as TankYardState | undefined;
  if (!s || s.done) return null;
  const slot = s.players.indexOf(userId);
  if (slot < 0) return null;
  const t: Ticket = { sid: sessionId, r: s.round, k: s.key, slot, names, mode: s.mode, exp: Math.floor(Date.now() / 1000) + 600 };
  const pass = await signPass(srv.secret, t);
  return { url: `${srv.url.replace(/\/$/, "")}/match?ticket=${encodeURIComponent(pass)}`, round: s.round };
}

/** A round's result, if the game server really signed it. */
export async function readTankResult(move: unknown): Promise<RoundResult | null> {
  const srv = tankServer();
  const result = (move as { result?: unknown } | null)?.result;
  if (!srv || typeof result !== "string") return null;
  return readPass<RoundResult>(srv.secret, result);
}
