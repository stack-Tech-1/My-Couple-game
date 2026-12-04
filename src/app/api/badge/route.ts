import { NextResponse } from "next/server";
import { getUser } from "@/lib/room/server";
import { waitingCount } from "@/lib/push/badge";

export const dynamic = "force-dynamic";

/** The number for the app icon: how many things are waiting for the signed-in person. */
export async function GET() {
  const user = await getUser();
  const n = user ? await waitingCount(user.id) : 0;
  return NextResponse.json({ n }, { headers: { "cache-control": "no-store" } });
}
