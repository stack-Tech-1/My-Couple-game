import { NextResponse } from "next/server";
import { health } from "@/lib/admin/audit";
import { closeQuickGames, dateNightSoon, forgetSent, lettersUnsealed, meetCountdown, streakEvening } from "@/lib/engage/hourly";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Called every hour (.github/workflows/hourly.yml), with the CRON_SECRET as a bearer token.
 * Evening streak nudges, date night reminders, unsealed letters, the meeting countdown and old
 * quick games. Each part's result goes to the admin health page.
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
  const [streak, dates, letters, meet, quick] = await Promise.all([
    run("hourly_streak", () => streakEvening(now), "streak reminders"),
    run("hourly_date_nights", () => dateNightSoon(now), "date night reminders"),
    run("hourly_letters", () => lettersUnsealed(now), "letters unsealed"),
    run("hourly_meet", () => meetCountdown(now), "countdown reminders"),
    run("hourly_quick", () => closeQuickGames(now), "quick games closed"),
  ]);
  await forgetSent(now).catch(() => {});
  await health("hourly_job", true, "Ran");
  return NextResponse.json({ streak, dates, letters, meet, quick });
}
