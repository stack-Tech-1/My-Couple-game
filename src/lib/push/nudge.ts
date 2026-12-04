import "server-only";
import { after } from "next/server";
import { friendlyError } from "@/lib/errors";
import type { ActionResult } from "@/lib/room/types";
import { supabaseServer } from "@/lib/supabase/server";
import { displayName, notifyPartner } from "./server";

/**
 * "Thinking of you": a heart from this person to the others in a room. Saved as them (so only a
 * member can, and the hourly limit applies), then a notification to whoever is away.
 */
export async function nudgeRoom(roomId: string, userId: string): Promise<ActionResult> {
  const { error } = await (await supabaseServer()).from("nudges").insert({ room_id: roomId, from_user: userId });
  if (error) return error.message.includes("rate limited") ? { ok: false, error: "That's a lot of love for one hour. Save some for later." } : { ok: false, error: friendlyError(error) };
  after(async () => {
    const name = await displayName(userId);
    await notifyPartner(roomId, userId, "nudges", {
      title: `${name} is thinking of you`,
      body: "Send one back with a tap.",
      url: `/room/${roomId}`,
      tag: "nudge",
      room: roomId,
      actions: [{ id: "heart", title: "Send one back" }],
    });
  });
  return { ok: true, data: null };
}
