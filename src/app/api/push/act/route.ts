import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/room/server";
import { nudgeRoom } from "@/lib/push/nudge";

export const dynamic = "force-dynamic";

const body = z.object({ act: z.literal("heart"), room: z.uuid() });

/**
 * A button pressed on a notification, sent by Amah's service worker with the person's own sign-in.
 * Only "send a heart back" for now. Same-site JSON only, so another site can't press it for them.
 */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return new NextResponse("Forbidden", { status: 403 });
  if (!req.headers.get("content-type")?.includes("application/json")) return new NextResponse("Unsupported", { status: 415 });
  const user = await getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new NextResponse("Bad request", { status: 400 });
  const res = await nudgeRoom(parsed.data.room, user.id);
  return NextResponse.json(res, { status: res.ok ? 200 : 429 });
}
