import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import { formatScore, soloGame } from "@/lib/solo/catalog";

const CODE = /^[A-HJ-NP-Z2-9]{6}$/;
const TOKEN = /^[A-Za-z0-9_-]{10,40}$/;

export type PublicInvite = {
  roomId: string;
  kind: "couple" | "friends";
  /** The room's own name, or null when it's still the default. */
  roomName: string | null;
  /** Only the inviter's first name and avatar: nothing else about them. */
  inviter: { name: string; avatar_key: string; avatar_hue: number };
  members: number;
  full: boolean;
};

/**
 * What a signed-out person may see from an invite code: who sent it (first name and avatar),
 * the room's name, and whether there's a seat. The code itself is the secret.
 */
export async function publicInvite(rawCode: string): Promise<PublicInvite | null> {
  const code = rawCode.trim().toUpperCase();
  if (!CODE.test(code)) return null;
  const admin = supabaseAdmin();
  const { data: room } = await admin.from("rooms").select("id, kind, name, owner_id, created_by").eq("invite_code", code).maybeSingle();
  if (!room) return null;
  const owner = (room.owner_id ?? room.created_by) as string | null;
  const [{ count }, { data: p }] = await Promise.all([
    admin.from("room_members").select("user_id", { count: "exact", head: true }).eq("room_id", room.id),
    owner ? admin.from("profiles").select("display_name, avatar_key, avatar_hue").eq("id", owner).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const members = count ?? 0;
  const kind = room.kind as "couple" | "friends";
  const name = String(p?.display_name ?? "").trim().split(/\s+/)[0] || "Someone";
  const roomName = String(room.name ?? "").trim();
  return {
    roomId: room.id as string,
    kind,
    roomName: roomName && roomName !== "Our room" ? roomName : null,
    inviter: { name, avatar_key: (p?.avatar_key as string) ?? "fig", avatar_hue: (p?.avatar_hue as number) ?? 12 },
    members,
    full: members >= (kind === "couple" ? 2 : 8),
  };
}

export type InviteDare = { token: string; gameId: string; gameName: string; target: string };

/** A dare riding on an invite: a Solo challenge from whoever made the room, still open. */
export async function inviteDare(rawToken: string | null | undefined, roomId: string): Promise<InviteDare | null> {
  if (!rawToken || !TOKEN.test(rawToken)) return null;
  const admin = supabaseAdmin();
  const { data: c } = await admin.from("solo_challenges").select("token, from_user, to_user, game_id, target, status, expires_at").eq("token", rawToken).maybeSingle();
  if (!c || c.to_user || c.status !== "open" || Date.parse(c.expires_at as string) < Date.now()) return null;
  const { data: member } = await admin.from("room_members").select("user_id").eq("room_id", roomId).eq("user_id", c.from_user).maybeSingle();
  if (!member) return null;
  const game = soloGame(c.game_id as string);
  if (!game) return null;
  return { token: c.token as string, gameId: game.id, gameName: game.name, target: formatScore(game, c.target as number) };
}

/** Counts an opened invite link (never who opened it). */
export async function countInviteOpen(code: string): Promise<void> {
  if (!CODE.test(code.trim().toUpperCase())) return;
  await supabaseAdmin().rpc("invite_opened", { p_code: code });
}

/** Someone's couple room, if it's still waiting for their person. */
export async function waitingCoupleRoom(uid: string): Promise<{ id: string; code: string } | null> {
  const admin = supabaseAdmin();
  const { data: mine } = await admin.from("room_members").select("room_id").eq("user_id", uid);
  const ids = (mine ?? []).map((m) => m.room_id as string);
  if (!ids.length) return null;
  const { data: room } = await admin.from("rooms").select("id, invite_code").eq("kind", "couple").in("id", ids).limit(1).maybeSingle();
  if (!room?.invite_code) return null;
  const { count } = await admin.from("room_members").select("user_id", { count: "exact", head: true }).eq("room_id", room.id);
  return (count ?? 0) < 2 ? { id: room.id as string, code: room.invite_code as string } : null;
}

/** Members of many rooms, asked in small groups so the request stays short. */
export async function membersOf(roomIds: string[]): Promise<{ room_id: string; user_id: string }[]> {
  const admin = supabaseAdmin();
  const out: { room_id: string; user_id: string }[] = [];
  for (let i = 0; i < roomIds.length; i += 150) {
    const { data } = await admin.from("room_members").select("room_id, user_id").in("room_id", roomIds.slice(i, i + 150));
    out.push(...((data ?? []) as { room_id: string; user_id: string }[]));
  }
  return out;
}
