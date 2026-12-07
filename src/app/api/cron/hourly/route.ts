import { NextResponse } from "next/server";
import { health } from "@/lib/admin/audit";
import { inviteReminders } from "@/lib/invite/reminders";
import { closeQuickGames, dateNightSoon, forgetSent, gameNightSoon, gangEvening, lettersUnsealed, meetCountdown, streakEvening } from "@/lib/engage/hourly";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Called every 15 minutes (.github/workflows/hourly.yml), with the CRON_SECRET as a bearer token.
 * Evening streak nudges (couples and friend rooms), date night and game night reminders, unsealed
 * letters, the meeting countdown, old quick games, and reminders for rooms still waiting for someone. Everything is sent once only. Each part's result goes to the admin health page.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new NextResponse("Unauthorized", { status: 401 });
  const at = process.env.AMAH_ENV === "test" ? new URL(req.url).searchParams.get("at") : null;
  const now = at && !Number.isNaN(Date.parse(at)) ? Date.parse(at) : Date.now();
  const run = async (key: string, job: () => Promise<number>, what: string): Promise<number | null> => {
    try {
      const n = await job();
      await health(key, true, `${n} ${what}`);
      return n;
    } catch (e) {
      await health(key, false, e instanceof Error ? e.message : "failed");
      return null;
    }
  };
  const [streak, gang, dates, nights, letters, meet, quick, invites] = await Promise.all([
    run("hourly_streak", () => streakEvening(now), "streak reminders"),
    run("hourly_gang_streak", () => gangEvening(now), "gang streak reminders"),
    run("hourly_date_nights", () => dateNightSoon(now), "date night reminders"),
    run("hourly_game_nights", () => gameNightSoon(now), "game night reminders"),
    run("hourly_letters", () => lettersUnsealed(now), "letters unsealed"),
    run("hourly_meet", () => meetCountdown(now), "countdown reminders"),
    run("hourly_quick", () => closeQuickGames(now), "quick games closed"),
    run("hourly_invites", () => inviteReminders(now), "waiting-room reminders"),
  ]);
  await forgetSent(now).catch(() => {});
  await health("hourly_job", true, "Ran");
  return NextResponse.json({ streak, gang, dates, nights, letters, meet, quick, invites });
}
