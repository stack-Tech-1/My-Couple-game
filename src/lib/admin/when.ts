/** Anyone whose last activity is this recent counts as "on Amah now" (the ping runs once a minute). */
export const ONLINE_MS = 2 * 60_000;

const TZ = "Africa/Lagos";
const dayKey = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: TZ });
const clock = (t: number) => new Date(t).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

/** "On now", "12 min ago", "Today, 3:40 PM", "Yesterday, 9:12 PM", "3 Dec, 9:12 PM". Lagos time. */
export function lastActiveLabel(iso: string | null, now = Date.now()): string {
  if (!iso) return "–";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "–";
  const ago = now - t;
  if (ago < ONLINE_MS) return "On now";
  if (ago < 60 * 60_000) return `${Math.max(2, Math.floor(ago / 60_000))} min ago`;
  if (dayKey(t) === dayKey(now)) return `Today, ${clock(t)}`;
  if (dayKey(t) === dayKey(now - 86_400_000)) return `Yesterday, ${clock(t)}`;
  const sameYear = new Date(t).toLocaleDateString("en-GB", { timeZone: TZ, year: "numeric" }) === new Date(now).toLocaleDateString("en-GB", { timeZone: TZ, year: "numeric" });
  const date = new Date(t).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
  return `${date}, ${clock(t)}`;
}

export const isOnline = (iso: string | null, now = Date.now()) => !!iso && now - Date.parse(iso) < ONLINE_MS;
