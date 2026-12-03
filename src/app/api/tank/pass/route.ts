import { z } from "zod";
import { ApiError, tankPass } from "@/lib/games/server";
import { handle, readJson } from "@/lib/games/http";

/** Tank Clash: a pass into the current round on the game server. */
export async function POST(req: Request) {
  return handle(async () => {
    const body = z.object({ sessionId: z.uuid() }).safeParse(await readJson(req));
    if (!body.success) throw new ApiError(404, "That game has wandered off.");
    return tankPass(body.data.sessionId);
  });
}
