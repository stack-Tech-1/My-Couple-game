"use server";

import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getUser } from "@/lib/room/server";
import { vapidKeys } from "@/lib/push/server";

/** The invite was sent (WhatsApp, the share sheet or a copied link): the card moves to "Sent". */
export async function markInviteSent(roomId: unknown): Promise<void> {
  const id = z.uuid().safeParse(roomId);
  if (!id.success) return;
  const user = await getUser();
  if (!user) return;
  const admin = supabaseAdmin();
  const { data: mine } = await admin.from("room_members").select("user_id").eq("room_id", id.data).eq("user_id", user.id).maybeSingle();
  if (!mine) return;
  await admin.from("rooms").update({ invite_sent_at: new Date().toISOString() }).eq("id", id.data).is("invite_sent_at", null);
}

/** The public half of the notification key, for "Tell me when they join". */
export async function pushPublicKey(): Promise<string | null> {
  return (await vapidKeys())?.publicKey ?? null;
}
