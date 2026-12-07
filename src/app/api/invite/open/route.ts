import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/room/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { countInviteOpen } from "@/lib/invite/server";

export const dynamic = "force-dynamic";

const body = z.object({ code: z.string().regex(/^[A-HJ-NP-Z2-9]{6}$/i) });

/**
 * The invite page saying "this link was opened", from the browser (link previews don't run
 * scripts, so they aren't counted). Only a count: nothing about who opened it is kept. The room's
 * own people opening their link don't count.
 */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return new NextResponse("Forbidden", { status: 403 });
  if (!req.headers.get("content-type")?.includes("application/json")) return new NextResponse("Unsupported", { status: 415 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new NextResponse("Bad request", { status: 400 });
  const code = parsed.data.code.toUpperCase();
  const user = await getUser();
  if (user) {
    const admin = supabaseAdmin();
    const { data: room } = await admin.from("rooms").select("id").eq("invite_code", code).maybeSingle();
    if (room) {
      const { data: mine } = await admin.from("room_members").select("user_id").eq("room_id", room.id).eq("user_id", user.id).maybeSingle();
      if (mine) return new NextResponse(null, { status: 204 });
    }
  }
  await countInviteOpen(code);
  return new NextResponse(null, { status: 204 });
}
