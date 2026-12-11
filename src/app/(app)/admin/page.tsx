import Link from "next/link";
import { getStats, inboxCounts, listUsers, seenCounts } from "@/lib/admin/server";
import { healthReport } from "@/lib/admin/health";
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
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** Change against the period before, or nothing when there's nothing to compare with. */
function Change({ now, before }: { now: number; before: number }) {
  if (!before) return <span className="text-[0.8rem] text-muted">New this period</span>;
  const p = Math.round(((now - before) / before) * 100);
  return (
    <span className={cn("text-[0.8rem] font-extrabold", p > 0 ? "text-[#2e7d4f] [html[data-theme=night]_&]:text-[#5fcf8c]" : p < 0 ? "text-accent-ink" : "text-muted")}>
      {p > 0 ? `Up ${p}%` : p < 0 ? `Down ${-p}%` : "No change"}
      <span className="font-semibold text-muted"> on the period before</span>
    </span>
  );
}

/** A tiny line of the daily values, under a figure. Decorative: the number above carries it. */
function Spark({ values, tone = "var(--fg)" }: { values: number[]; tone?: string }) {
  if (values.length < 2) return <div className="h-9" />;
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(2)},${(34 - (v / max) * 30).toFixed(2)}`).join(" ");
  return (
    <svg viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden className="mt-2 block h-9 w-full">
      <polygon points={`0,36 ${pts} 100,36`} fill={tone} opacity={0.1} />
      <polyline points={pts} fill="none" stroke={tone} strokeWidth={1.6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

function Kpi({ label, value, now, before, spark, href, children }: { label: string; value: string; now?: number; before?: number; spark?: number[]; href?: string; children?: React.ReactNode }) {
  const head = (
    <>
      <p className="text-[0.85rem] font-semibold text-muted">{label}</p>
      <p className="display mt-1 whitespace-nowrap text-[2rem] leading-none tabular-nums">{value}</p>
    </>
  );
  return (
    <section className="rounded-[20px] border border-line bg-raised p-4">
      {href ? (
        <Link prefetch={false} href={href} className="block hover:opacity-80">
          {head}
        </Link>
      ) : (
        head
      )}
      <div className="mt-1.5 min-h-[1.2rem]">{now !== undefined && before !== undefined ? <Change now={now} before={before} /> : null}</div>
      {spark ? <Spark values={spark} /> : <div className="h-9" />}
      {children ? <p className="mt-1.5 text-[0.78rem] text-muted">{children}</p> : null}
    </section>
  );
}

function Card({ title, note, children, className, id }: { title?: string; note?: React.ReactNode; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn("min-w-0 scroll-mt-24 rounded-[20px] border border-line bg-raised p-5", className)}>
      {title ? <h2 className="text-[1rem] font-bold">{title}</h2> : null}
      {note ? <p className="mt-0.5 text-[0.84rem] text-muted">{note}</p> : null}
      <div className={title || note ? "mt-4" : ""}>{children}</div>
    </section>
  );
}

const ActiveLink = ({ filter, children }: { filter: string; children: React.ReactNode }) => (
  <Link prefetch={false} href={`/admin/users?filter=${filter}`} className="underline underline-offset-2 hover:text-fg">
    {children}
  </Link>
);

export default async function AdminOverview({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { days: raw } = await searchParams;
  const days = RANGES.find((r) => String(r) === raw) ?? 30;
  const [stats, wide, gone, invites, online, seen, inbox, health] = await Promise.all([
    getStats(days),
    getStats(days * 2),
    deletionTotals(days),
    inviteFunnel(Math.max(2, Math.ceil(days / 7))),
    listUsers("", "online", 0),
    seenCounts(),
    inboxCounts(),
    healthReport(),
  ]);
  const catchupCopy = reminderEmail("catchup", "couple");

  if (!stats) {
    return <p className="py-16 text-center text-muted">The numbers didn&apos;t load. Refresh to try again.</p>;
  }
  const t = stats.totals;
  const series = (k: "signups" | "active" | "games" | "messages") => stats.daily.map((p) => ({ d: p.d, v: Number(p[k]) }));
  const vals = (k: "signups" | "active" | "games" | "messages") => stats.daily.map((p) => Number(p[k]));
  // The period before this one, from the double-length series.
  const prevDaily = wide ? wide.daily.slice(0, Math.max(0, wide.daily.length - stats.daily.length)) : [];
  const prev = (k: "signups" | "active" | "games" | "messages") => sum(prevDaily.map((p) => Number(p[k])));
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

  const now = new Date();
  const lagosHour = Number(now.toLocaleString("en-GB", { hour: "numeric", hour12: false, timeZone: "Africa/Lagos" }));
  const greeting = lagosHour < 12 ? "Good morning" : lagosHour < 17 ? "Good afternoon" : "Good evening";
  const dateLine = now.toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });
  const weekday = now.toLocaleString("en-GB", { weekday: "long", timeZone: "Africa/Lagos" });

  const needs: { n: string; title: string; sub: string; href: string; tone: string; cta: string }[] = [];
  if (inbox.reports) needs.push({ n: String(inbox.reports), title: inbox.reports === 1 ? "A report to look at" : `${inbox.reports} reports to look at`, sub: "Someone flagged something in a room", href: "/admin/inbox?tab=reports", tone: "bg-[#ff8a6e]", cta: "Open" });
  if (inbox.feedback + inbox.suggestions)
    needs.push({
      n: String(inbox.feedback + inbox.suggestions),
      title: "New feedback and cards",
      sub: [inbox.feedback ? plural(inbox.feedback, "new message") : "", inbox.suggestions ? plural(inbox.suggestions, "card", "cards") + " to approve" : ""].filter(Boolean).join(", "),
      href: inbox.feedback ? "/admin/inbox?tab=feedback" : "/admin/inbox?tab=suggestions",
      tone: "bg-[#f3d38a]",
      cta: "Inbox",
    });
  if (invites.catchup) needs.push({ n: String(invites.catchup), title: invites.catchup === 1 ? "A room waiting over 10 days" : "Rooms waiting over 10 days", sub: "The catch-up email only goes when you send it", href: "#invites", tone: "bg-[#c7d8bf]", cta: "Review" });
  if (health.problems.length) needs.push({ n: "!", title: health.problems[0]!, sub: health.problems.length > 1 ? `And ${health.problems.length - 1} more on Health` : "On the Health page", href: "/admin/health", tone: "bg-[#efe2d8]", cta: "Health" });

  const todayActive = vals("active").at(-1) ?? t.dau;
  const activeVals = vals("active");
  const best = activeVals.length ? stats.daily[activeVals.indexOf(Math.max(...activeVals))] : null;
  const bestLabel = best ? new Date(`${best.d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" }) : null;

  const funnelWeeks = invites.weeks.filter((w) => Date.parse(`${w.week}T00:00:00Z`) >= Date.now() - days * 864e5 - 7 * 864e5);
  const funnel = {
    made: sum(funnelWeeks.map((w) => w.made)),
    sent: sum(funnelWeeks.map((w) => w.sent)),
    opened: sum(funnelWeeks.map((w) => w.opened)),
    joined: sum(funnelWeeks.map((w) => w.joined)),
  };
  const seenMax = Math.max(1, seen.hour);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[0.95rem] font-semibold text-muted">{greeting}</p>
          <h1 className="display text-[clamp(2.2rem,4vw,2.9rem)] leading-none">Today</h1>
        </div>
        <nav aria-label="Date range" className="flex rounded-full border border-line bg-raised p-1">
          {RANGES.map((r) => (
            <Link
              prefetch={false}
              key={r}
              href={`/admin?days=${r}`}
              aria-current={r === days ? "true" : undefined}
              className={cn("rounded-full px-3.5 py-1.5 text-[0.85rem] font-bold", r === days ? "bg-fg text-bg" : "text-muted hover:text-fg")}
            >
              Last {r} days
            </Link>
          ))}
        </nav>
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        {/* The brief: one sentence, then what needs a person. */}
        <section aria-labelledby="brief-h" className="rounded-[22px] bg-[#5b1a2b] p-5 text-[#f6e9df] sm:p-6">
          <p className="text-[0.85rem] text-[#e4c8bd]">{dateLine} in Lagos</p>
          <h2 id="brief-h" className="display mt-1.5 max-w-[26ch] text-[clamp(1.5rem,2.6vw,2rem)] leading-[1.12]">
            {weekday}: {plural(todayActive, "person", "people")} active so far today
            {needs.length ? `, and ${plural(needs.length, "thing")} ${needs.length === 1 ? "needs" : "need"} you.` : ". Nothing needs you right now."}
          </h2>
          {needs.length ? (
            <ul className="mt-4 grid gap-2">
              {needs.map((n) => (
                <li key={n.title}>
                  <Link prefetch={false} href={n.href} className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 rounded-[14px] border border-white/15 bg-white/[0.07] px-3 py-2.5 hover:bg-white/[0.12]">
                    <span className={cn("display grid h-9 w-9 place-items-center rounded-[10px] text-[0.95rem] text-[#1c1416]", n.tone)}>{n.n}</span>
                    <span className="min-w-0">
                      <b className="block text-[0.92rem]">{n.title}</b>
                      <span className="block text-[0.82rem] text-[#e4c8bd]">{n.sub}</span>
                    </span>
                    <span className="text-[0.82rem] font-extrabold">{n.cta}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 rounded-[14px] border border-white/15 bg-white/[0.07] px-4 py-3 text-[0.9rem]">Inbox is clear, every room has its catch-up, and every check on Health is green.</p>
          )}
        </section>

        {/* Who's here right now. */}
        <section aria-labelledby="on-now-h" className="rounded-[22px] border border-line bg-raised p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="on-now-h" className="text-[1rem] font-bold">
                On Amah now
              </h2>
              <p className="text-[0.84rem] text-muted">Open on a screen in the last 2 minutes, as of this page load.</p>
            </div>
            <span className={cn("flex items-center gap-1.5 text-[0.82rem] font-extrabold", online.total ? "text-[#2e7d4f] [html[data-theme=night]_&]:text-[#5fcf8c]" : "text-muted")}>
              <span aria-hidden className={cn("h-2.5 w-2.5 rounded-full", online.total ? "animate-pulse bg-[#2e9d5b]" : "bg-line-strong")} />
              {online.total ? "Live" : "Quiet"}
            </span>
          </div>
          <p className="mt-3 flex items-baseline gap-2">
            <span className="display text-[3.4rem] leading-none tabular-nums">{online.total.toLocaleString()}</span>
            <span className="text-[0.9rem] text-muted">{online.total === 1 ? "person" : "people"} right now</span>
          </p>
          <ul className="mt-4 grid gap-2" aria-label="Had Amah open">
            {[
              ["Last 2 minutes", seen.now],
              ["Last 15 minutes", seen.m15],
              ["Last hour", seen.hour],
            ].map(([label, n]) => (
              <li key={label as string} className="grid grid-cols-[8.5rem_minmax(0,1fr)_3rem] items-center gap-3 text-[0.85rem]">
                <span className="text-muted">{label}</span>
                <span className="h-2.5 overflow-hidden rounded-full bg-sunk">
                  <span className="block h-full rounded-full bg-[#2e9d5b]" style={{ width: `${((n as number) / seenMax) * 100}%` }} />
                </span>
                <b className="text-right tabular-nums">{(n as number).toLocaleString()}</b>
              </li>
            ))}
          </ul>
          {online.rows.length ? (
            <ul className="mt-4 flex flex-wrap gap-2">
              {online.rows.map((r) => (
                <li key={r.id}>
                  <Link prefetch={false} href={`/admin/users?email=${encodeURIComponent(r.email)}`} className="inline-flex rounded-full border border-line px-3 py-1 text-[0.85rem] font-semibold hover:border-line-strong">
                    {r.display_name || r.email}
                  </Link>
                </li>
              ))}
              {online.total > online.rows.length ? (
                <li>
                  <Link prefetch={false} href="/admin/users?filter=online" className="inline-flex px-2 py-1 text-[0.85rem] font-semibold underline underline-offset-2">
                    See all {online.total.toLocaleString()}
                  </Link>
                </li>
              ) : null}
            </ul>
          ) : (
            <p className="mt-4 text-[0.88rem] text-muted">Nobody has Amah open right now.</p>
          )}
        </section>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="People" value={compact(t.users)} now={t.new_users} before={prev("signups")} spark={vals("signups")} href="/admin/users">
          +{t.new_users.toLocaleString()} joined in {days} days. {t.onboarded.toLocaleString()} set up.
        </Kpi>
        <Kpi label="Couples paired" value={compact(t.paired_rooms)} href="/admin/users?filter=paired">
          {pct(t.paired_rooms, t.rooms)} of {plural(t.rooms, "room")}
        </Kpi>
        <Kpi label="Active people" value={compact(t.active_users)} now={sum(vals("active"))} before={prev("active")} spark={vals("active")} href="/admin/users?filter=month">
          <ActiveLink filter="today">Today {t.dau}</ActiveLink> · <ActiveLink filter="week">7 days {t.wau}</ActiveLink> · <ActiveLink filter="month">30 days {t.mau}</ActiveLink>
        </Kpi>
        <Kpi label="Games started" value={compact(t.games)} now={t.games} before={prev("games")} spark={vals("games")} href="/admin/games">
          {plural(t.active_couples, "active couple")}
        </Kpi>
        <Kpi label="Chat messages" value={compact(t.messages)} now={t.messages} before={prev("messages")} spark={vals("messages")}>
          {t.voice_notes.toLocaleString()} voice notes, {t.stickers.toLocaleString()} stickers
        </Kpi>
      </div>

      <NewFeatureNumbers />

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card note={best && bestLabel && Math.max(...activeVals) > 0 ? `Best day in this period: ${bestLabel}, with ${plural(Math.max(...activeVals), "person", "people")}.` : undefined}>
          <TrendChart title="Active people per day" data={series("active")} unit="people" />
        </Card>
        <Card id="invites" title="How far invites get" note={`Couple rooms made in the last ${funnelWeeks.length} ${funnelWeeks.length === 1 ? "week" : "weeks"}. "Sent" and "Opened" are counted from December 2026 on.`}>
          {funnel.made ? (
            <ul className="grid gap-2.5">
              {[
                ["Room made", funnel.made],
                ["Invite sent", funnel.sent],
                ["Link opened", funnel.opened],
                ["Partner joined", funnel.joined],
              ].map(([label, n]) => (
                <li key={label as string} className="grid grid-cols-[7.5rem_minmax(0,1fr)_3rem] items-center gap-3 text-[0.88rem]">
                  <span>{label}</span>
                  <span className="h-7 rounded-[8px] bg-sunk">
                    <span className="flex h-full min-w-[2.2rem] items-center rounded-[8px] bg-accent px-2 text-[0.8rem] font-extrabold text-[#1c1416] tabular-nums" style={{ width: `${((n as number) / funnel.made) * 100}%` }}>
                      {(n as number).toLocaleString()}
                    </span>
                  </span>
                  <span className="text-right text-[0.82rem] font-bold text-muted">{pct(n as number, funnel.made)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[0.9rem] text-muted">No couple rooms made in this time.</p>
          )}
          <p className="mt-4 text-[0.84rem] text-muted">
            {plural(invites.waitingNow, "room is", "rooms are")} waiting for their person right now. New rooms get reminders by themselves (day 1, 3 and 7). Rooms older than ten days only get the catch-up email when you send it.
          </p>
          <div className="mt-3">
            <WaitingCatchup count={invites.catchup} title={catchupCopy.title} body={catchupCopy.body} />
          </div>
          <details className="mt-4 border-t border-line pt-3">
            <summary className="cursor-pointer text-[0.88rem] font-semibold">Week by week</summary>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-[0.85rem]">
                <caption className="sr-only">Invites by week</caption>
                <thead className="text-muted">
                  <tr>
                    <th className="py-1.5 font-semibold">Week of</th>
                    <th className="py-1.5 text-right font-semibold">Made</th>
                    <th className="py-1.5 text-right font-semibold">Sent</th>
                    <th className="py-1.5 text-right font-semibold">Opened</th>
                    <th className="py-1.5 text-right font-semibold">Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {invites.weeks.map((w) => (
                    <tr key={w.week} className="border-t border-line">
                      <td className="py-2">{new Date(`${w.week}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                      <td className="py-2 text-right tabular-nums">{w.made}</td>
                      <td className="py-2 text-right tabular-nums">{w.sent}</td>
                      <td className="py-2 text-right tabular-nums">{w.opened}</td>
                      <td className="py-2 text-right tabular-nums">
                        {w.joined} <span className="text-muted">({pct(w.joined, w.made)})</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Most played" note={`Games started in the last ${days} days, and how many were played to the end. After Dark isn't counted.`}>
          <BarList valueLabel="games started" rows={stats.games.map((g) => ({ label: gameMeta(g.game_id)?.name ?? g.game_id, value: g.started, note: `${pct(g.finished, g.started)} finished` }))} />
        </Card>
        <Card title="Do people come back?" note="Of everyone who signed up in a given week, the share who played, chatted or answered the Daily Question in each week after.">
          <RetentionGrid rows={stats.retention} />
        </Card>
        <Card title="Why people leave" note={`${plural(gone.total, "account")} deleted in ${days} days. Only totals are kept, never who.`}>
          {gone.total ? (
            <BarList valueLabel="accounts" rows={[...gone.reasons.filter((r) => r.n).sort((x, y) => y.n - x.n).map((r) => ({ label: r.label, value: r.n })), ...(gone.skipped ? [{ label: "Didn't say", value: gone.skipped }] : [])]} />
          ) : (
            <p className="text-[0.9rem] text-muted">Nobody has deleted their account in this time.</p>
          )}
          {gone.byTeam ? <p className="mt-3 text-[0.8rem] text-muted">Not counted above: {gone.byTeam} deleted by the team.</p> : null}
        </Card>
      </div>

      <h2 className="mt-8 text-[1rem] font-bold">More trends</h2>
      <div className="mt-3 grid gap-4 lg:grid-cols-2">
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
      </div>

      <p className="mt-6 text-[0.78rem] text-muted">
        Counts only. Nobody&apos;s messages, notes, answers, photos or After Dark activity are ever read or counted here. &ldquo;Active&rdquo; means opening Amah, making a game move, sending a chat message or answering the Daily Question that day (UTC).{" "}
        {t.suspended ? `${plural(t.suspended, "suspended account")}.` : ""} Updated {new Date(stats.generated_at).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" })}.
      </p>
    </div>
  );
}
