import { listAnnouncements } from "@/lib/admin/server";
import { AnnouncementTools } from "@/components/admin/AnnouncementTools";
import { audienceCounts, emailConfigured, emailsLeft } from "@/lib/email/send";
import { TickerEditor } from "@/components/admin/TickerEditor";
import { tickerConfig, tickerNews } from "@/lib/engage/ticker.server";

// Emailing a group runs inside the server action; give it room.
export const maxDuration = 300;

export default async function AdminAnnouncements() {
  const ready = emailConfigured();
  const [items, counts, ticker, news] = await Promise.all([listAnnouncements(), ready ? audienceCounts() : Promise.resolve(null), tickerConfig(), tickerNews()]);
  // For the recent ones already emailed: how many in their group are still to get it.
  const left: Record<string, number> = {};
  if (ready) {
    const emailed = items.filter((a) => a.emailed_at).slice(0, 10);
    const n = await Promise.all(emailed.map((a) => emailsLeft(a.id)));
    emailed.forEach((a, i) => (left[a.id] = n[i]!));
  }
  return (
    <div className="max-w-3xl">
      <h1 className="display text-[2.6rem] leading-none">Announcements</h1>
      <p className="mt-2 text-[0.9rem] text-muted">
        A banner at the top of every room for the group you pick, until it ends or each person dismisses it. You can also email it to that group, a batch a day. Good for new games, events and maintenance notices.
      </p>
      <AnnouncementTools items={items} emailReady={ready} counts={counts} left={left} />
      <TickerEditor initial={ticker} preview={news} />
    </div>
  );
}
