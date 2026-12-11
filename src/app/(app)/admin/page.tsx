import Link from "next/link";
import { getStats, listUsers } from "@/lib/admin/server";
import { deletionTotals } from "@/lib/safety/server";
import { gameMeta } from "@/games/catalog";
import { BarList, ColumnChart, RetentionGrid, TrendChart } from "@/components/admin/Charts";
import { compact } from "@/lib/format";
import { cn } from "@/lib/cn";
import { NewFeatureNumbers } from "@/components/admin/NewFeatureNumbers";
import { WaitingCatchup } from "@/components/admin/WaitingCatchup";
import { inviteFunnel } from "@/lib/invite/admin";
import { reminderEmail } from "@/lib/invite/reminder-copy";

const RANGES = [7, 30, 90] as const;

function Tile({ label, value, sub }: { label: string; value: number | string; sub?: React.ReactNode }) {
  return (
    <div className="rounded-[16px] border border-line bg-raised p-4">
      <p className="text-[0.82rem] text-muted">{label}</p>
      <p className="mt-1 text-[1.9rem] font-semibold leading-none">{typeof value === "number" ? compact(value) : value}</p>
      {sub ? <p className="mt-2 text-[0.78rem] text-muted">{sub}</p> : null}
    </div>
  );
}

const ActiveLink = ({ filter, children }: { filter: string; children: React.ReactNode }) => (
  <Link prefetch={false} href={`/admin/users?filter=${filter}`} className="underline underline-offset-2 hover:text-fg">
    {children}
  </Link>
);

function Card({ title, note, children, className }: { title?: string; note?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-[18px] border border-line bg-raised p-5", className)}>
      {title ? <h2 className="text-[0.95rem] font-semibold">{title}</h2> : null}
      {note ? <p className="mt-0.5 text-[0.8rem] text-muted">{note}</p> : null}
      <div className={title ? "mt-4" : undefined}>{children}</div>
    </section>
  );
}

export default async function AdminOverview({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { days: raw } = await searchParams;
  const days = RANGES.find((r) => String(r) === raw) ?? 30;
  const [stats, gone, invites, online] = await Promise.all([getStats(days), deletionTotals(days), inviteFunnel(), listUsers("", "online", 0)]);
  const catchupCopy = reminderEmail("catchup", "couple");

  if (!stats) {
    return <p className="py-16 text-center text-muted">The numbers didn&apos;t load. Refresh to try again.</p>;
  }
  const t = stats.totals;
  const series = (k: "signups" | "active" | "games" | "messages") => stats.daily.map((p) => ({ d: p.d, v: Number(p[k]) }));
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-[2.6rem] leading-none">Overview</h1>
          <p className="mt-2 max-w-xl text-[0.9rem] text-muted">Counts only. Nobody&apos;s messages, notes, answers, photos or After Dark activity are ever read or counted here.</p>
        </div>
        {/* One filter row, above everything it scopes. */}
        <nav aria-label="Date range" className="flex rounded-full border border-line bg-raised p-1">
          {RANGES.map((r) => (
            <Link prefetch={false}
              key={r}
              href={`/admin?days=${r}`}
              aria-current={r === days ? "true" : undefined}
              className={cn("rounded-full px-3.5 py-1.5 text-[0.85rem] font-semibold", r === days ? "bg-fg text-bg" : "text-muted hover:text-fg")}
            >
              Last {r} days
            </Link>
          ))}
        </nav>
      </div>

      <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile label="People" value={t.users} sub={`+${t.new_users.toLocaleString()} in ${days} days · ${t.onboarded.toLocaleString()} set up`} />
        <Tile label="Couples paired" value={t.paired_rooms} sub={`${pct(t.paired_rooms, t.rooms)} of ${t.rooms.toLocaleString()} rooms`} />
        <Tile
          label="Active people"
          value={t.active_users}
          sub={
            <>
              <ActiveLink filter="today">Today {t.dau}</ActiveLink> · <ActiveLink filter="week">7 days {t.wau}</ActiveLink> · <ActiveLink filter="month">30 days {t.mau}</ActiveLink>
            </>
          }
        />
        <Tile label="Games started" value={t.games} sub={`${t.active_couples.toLocaleString()} active couples`} />
        <Tile label="Chat messages" value={t.messages} sub={`${t.voice_notes.toLocaleString()} voice · ${t.stickers.toLocaleString()} stickers`} />
      </div>

      <OnNow rows={online.rows} total={online.total} />

      <NewFeatureNumbers />

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <TrendChart title="Active people per day" data={series("active")} unit="people" />
        </Card>
        <Card>
          <ColumnChart title="New sign-ups per day" data={series("signups")} unit="sign-ups" />
        </Card>
        <Card>
          <TrendChart title="Games started per day" data={series("games")} unit="games" />
        </Card>
        <Card>
          <TrendChart title="Chat messages per day" data={series("messages")} unit="messages" />
        </Card>
        <Card>
          <ColumnChart title="Accounts deleted per day" data={gone.daily} unit="accounts" />
        </Card>
        <Card title="Why people delete their account" note={`${gone.total.toLocaleString()} deleted in ${days} days. Only totals are kept, never who. Counting started when this was added.`}>
          {gone.total ? (
            <BarList valueLabel="accounts" rows={[...gone.reasons.filter((r) => r.n).sort((x, y) => y.n - x.n).map((r) => ({ label: r.label, value: r.n })), ...(gone.skipped ? [{ label: "Didn't say", value: gone.skipped }] : [])]} />
          ) : (
            <p className="text-[0.9rem] text-muted">Nobody has deleted their account in this time.</p>
          )}
          {gone.byTeam ? <p className="mt-3 text-[0.8rem] text-muted">Not counted above: {gone.byTeam} deleted by the team.</p> : null}
        </Card>
      </div>

      <Card
        className="mt-4"
        title="Getting their person in"
        note={`Rooms made each week, and how far the invite got. "Sent" and "Opened" are counted from December 2026 on. ${invites.waitingNow} ${invites.waitingNow === 1 ? "room is" : "rooms are"} waiting right now.`}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] text-left text-[0.85rem]">
            <caption className="sr-only">Invites by week</caption>
            <thead className="text-muted">
              <tr>
                <th className="py-1.5 font-semibold">Week of</th>
                <th className="py-1.5 text-right font-semibold">Rooms made</th>
                <th className="py-1.5 text-right font-semibold">Invite sent</th>
                <th className="py-1.5 text-right font-semibold">Link opened</th>
                <th className="py-1.5 text-right font-semibold">Joined</th>
              </tr>
            </thead>
            <tbody>
              {invites.weeks.map((w) => (
                <tr key={w.week} className="border-t border-line">
                  <td className="py-2">{new Date(`${w.week}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                  <td className="py-2 text-right tabular">{w.made}</td>
                  <td className="py-2 text-right tabular">{w.sent}</td>
                  <td className="py-2 text-right tabular">{w.opened}</td>
                  <td className="py-2 text-right tabular">
                    {w.joined} <span className="text-muted">({pct(w.joined, w.made)})</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <p className="text-[0.85rem] text-muted">New waiting rooms get reminders by themselves (day 1, 3 and 7). Rooms older than ten days only get the catch-up email when you send it.</p>
          <WaitingCatchup count={invites.catchup} title={catchupCopy.title} body={catchupCopy.body} />
        </div>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1.1fr] [&>*]:min-w-0">
        <Card title="Most played" note={`Games started in the last ${days} days, and how many were played to the end. After Dark isn't counted.`}>
          <BarList
            valueLabel="games started"
            rows={stats.games.map((g) => ({ label: gameMeta(g.game_id)?.name ?? g.game_id, value: g.started, note: `${pct(g.finished, g.started)} finished` }))}
          />
        </Card>
        <Card title="Do people come back?" note="Of everyone who signed up in a given week, the share who played, chatted or answered the Daily Question in each week after.">
          <RetentionGrid rows={stats.retention} />
        </Card>
      </div>

      <p className="mt-6 text-[0.78rem] text-muted">
        “Active” means making a game move, sending a chat message or answering the Daily Question that day (UTC). {t.suspended ? `${t.suspended} suspended account${t.suspended === 1 ? "" : "s"}.` : ""} Updated{" "}
        {new Date(stats.generated_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}.
      </p>
    </div>
  );
}

/** Who has Amah open right now (in the last 2 minutes), as of this page load. */
function OnNow({ rows, total }: { rows: { id: string; email: string; display_name: string | null }[]; total: number }) {
  return (
    <section aria-labelledby="on-now-h" className="mt-3 rounded-[16px] border border-line bg-raised p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="on-now-h" className="flex items-center gap-2 text-[0.95rem] font-semibold">
          <span aria-hidden className={cn("h-2.5 w-2.5 rounded-full", total ? "bg-[#2e9d5b]" : "bg-line-strong")} />
          On Amah now: {total.toLocaleString()}
        </h2>
        <p className="text-[0.78rem] text-muted">Amah open on their screen in the last 2 minutes. Refresh to update.</p>
      </div>
      {rows.length ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Link prefetch={false} href={`/admin/users?email=${encodeURIComponent(r.email)}#manage`} className="inline-flex rounded-full border border-line px-3 py-1 text-[0.85rem] font-semibold hover:border-line-strong">
                {r.display_name || r.email}
              </Link>
            </li>
          ))}
          {total > rows.length ? (
            <li>
              <Link prefetch={false} href="/admin/users?filter=online" className="inline-flex px-2 py-1 text-[0.85rem] font-semibold underline underline-offset-2">
                See all {total.toLocaleString()}
              </Link>
            </li>
          ) : null}
        </ul>
      ) : (
        <p className="mt-2 text-[0.88rem] text-muted">Nobody has Amah open right now.</p>
      )}
    </section>
  );
}
