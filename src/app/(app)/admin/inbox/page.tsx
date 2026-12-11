import Link from "next/link";
import { listFeedback, listReports, listSuggestions, type AdminFeedback, type AdminReport, type AdminSuggestion } from "@/lib/admin/server";
import { FeedbackItem, ReportItem, SuggestionItem } from "@/components/admin/InboxItems";
import { supabaseAdmin } from "@/lib/supabase/server";
import { cn } from "@/lib/cn";

/** Three lanes across all three kinds: what's new, what someone is on, and what's settled. */
const LANES = [
  { key: "new", label: "New", feedback: ["new"], suggestions: ["pending"], reports: ["new"] },
  { key: "doing", label: "Looking at it", feedback: ["in_progress"], suggestions: [] as string[], reports: ["reviewing"] },
  { key: "done", label: "Done", feedback: ["done", "wont_do"], suggestions: ["approved", "rejected"], reports: ["resolved", "dismissed"] },
] as const;
const KINDS = [
  { key: "all", label: "Everything" },
  { key: "reports", label: "Reports" },
  { key: "feedback", label: "Feedback" },
  { key: "suggestions", label: "Suggested cards" },
] as const;
type Kind = (typeof KINDS)[number]["key"];
type Lane = (typeof LANES)[number];

// Older links used ?tab=…&status=…: they still land in the right place.
const OLD_STATUS: Record<string, Lane["key"]> = { new: "new", pending: "new", in_progress: "doing", reviewing: "doing", done: "done", wont_do: "done", approved: "done", rejected: "done", resolved: "done", dismissed: "done" };

async function countIn(table: string, statuses: readonly string[]): Promise<number> {
  if (!statuses.length) return 0;
  const { count } = await supabaseAdmin().from(table).select("id", { count: "exact", head: true }).in("status", [...statuses]);
  return count ?? 0;
}

export default async function AdminInbox({ searchParams }: { searchParams: Promise<{ lane?: string; kind?: string; tab?: string; status?: string }> }) {
  const sp = await searchParams;
  const kind: Kind = (KINDS.find((k) => k.key === (sp.kind ?? sp.tab))?.key ?? "all") as Kind;
  const lane = LANES.find((l) => l.key === (sp.lane ?? OLD_STATUS[sp.status ?? ""])) ?? LANES[0];
  const wants = (k: Exclude<Kind, "all">) => kind === "all" || kind === k;

  const [counts, kindCounts, feedback, suggestions, reports] = await Promise.all([
    Promise.all(LANES.map(async (l) => (wants("feedback") ? await countIn("feedback", l.feedback) : 0) + (wants("suggestions") ? await countIn("suggestions", l.suggestions) : 0) + (wants("reports") ? await countIn("reports", l.reports) : 0))),
    Promise.all([countIn("reports", lane.reports), countIn("feedback", lane.feedback), countIn("suggestions", lane.suggestions)]),
    wants("feedback") ? Promise.all(lane.feedback.map((s) => listFeedback(s))).then((x) => x.flat()) : Promise.resolve([] as AdminFeedback[]),
    wants("suggestions") ? Promise.all(lane.suggestions.map((s) => listSuggestions(s))).then((x) => x.flat()) : Promise.resolve([] as AdminSuggestion[]),
    wants("reports") ? Promise.all(lane.reports.map((s) => listReports(s))).then((x) => x.flat()) : Promise.resolve([] as AdminReport[]),
  ]);
  const [reportN, feedbackN, cardN] = kindCounts;
  const items = [
    ...reports.map((r) => ({ at: r.created_at, key: `r${r.id}`, el: <ReportItem key={`r${r.id}`} r={r} /> })),
    ...feedback.map((f) => ({ at: f.created_at, key: `f${f.id}`, el: <FeedbackItem key={`f${f.id}`} f={f} /> })),
    ...suggestions.map((s) => ({ at: s.created_at, key: `s${s.id}`, el: <SuggestionItem key={`s${s.id}`} s={s} /> })),
  ].sort((a, b) => (lane.key === "new" ? a.at.localeCompare(b.at) : b.at.localeCompare(a.at)));
  // New: oldest first, so nothing waits forever. Settled: newest first.

  const href = (over: { lane?: string; kind?: string }) => {
    const p = new URLSearchParams();
    const l = over.lane ?? lane.key;
    const k = over.kind ?? kind;
    if (l !== "new") p.set("lane", l);
    if (k !== "all") p.set("kind", k);
    const s = p.toString();
    return `/admin/inbox${s ? `?${s}` : ""}`;
  };

  return (
    <div className="max-w-4xl">
      <h1 className="display text-[clamp(2.2rem,4vw,2.9rem)] leading-none">Inbox</h1>
      <p className="mt-2 text-[0.9rem] text-muted">What people are telling you: reports to review, feedback to answer, and cards they&apos;ve suggested.</p>

      <nav aria-label="Inbox lanes" className="mt-6 grid grid-cols-3 gap-2 sm:gap-3">
        {LANES.map((l, i) => {
          const on = l.key === lane.key;
          return (
            <Link
              prefetch={false}
              key={l.key}
              href={href({ lane: l.key })}
              aria-current={on ? "page" : undefined}
              className={cn("rounded-[18px] border p-3 sm:p-4", on ? "border-fg bg-fg text-bg" : "border-line bg-raised hover:border-line-strong")}
            >
              <span className="block text-[0.82rem] font-bold sm:text-[0.9rem]">{l.label}</span>
              <span className="display mt-1 block text-[1.9rem] leading-none tabular-nums sm:text-[2.3rem]">{counts[i]!.toLocaleString()}</span>
            </Link>
          );
        })}
      </nav>

      <nav aria-label="Inbox sections" className="mt-4 flex flex-wrap gap-2">
        {KINDS.map((k) => {
          const n = k.key === "reports" ? reportN : k.key === "feedback" ? feedbackN : k.key === "suggestions" ? cardN : null;
          return (
            <Link
              prefetch={false}
              key={k.key}
              href={href({ kind: k.key })}
              aria-current={k.key === kind ? "page" : undefined}
              className={cn("rounded-full px-3.5 py-1.5 text-[0.88rem] font-semibold", k.key === kind ? "bg-fg text-bg" : "border border-line text-muted hover:text-fg")}
            >
              {k.label}
              {n ? <span className={cn("ml-1.5 rounded-full px-1.5 text-[0.72rem]", k.key === "reports" && lane.key === "new" ? "bg-accent-ink text-bg" : "bg-sunk text-fg")}>{n}</span> : null}
            </Link>
          );
        })}
      </nav>

      <ul className="mt-6 flex flex-col gap-4">{items.map((i) => i.el)}</ul>
      {!items.length ? (
        <p className="py-12 text-center text-muted">
          {lane.key === "new" ? "Nothing new. You're all caught up." : lane.key === "doing" ? "Nothing in progress right now." : "Nothing settled yet."}
        </p>
      ) : null}
      {lane.key === "done" && items.length >= 100 ? <p className="mt-4 text-center text-[0.82rem] text-muted">Showing the most recent of each kind.</p> : null}
    </div>
  );
}
