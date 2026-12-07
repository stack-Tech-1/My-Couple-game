"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/design/Button";
import { TextArea, TextField } from "@/design/Field";
import { toast } from "@/design/toast";
import { cn } from "@/lib/cn";
import { createAnnouncement, emailAnnouncement, emailAnnouncementMore, endAnnouncement, sendAnnouncementTest } from "@/lib/admin/actions";
import { Modal } from "@/design/Modal";
import type { AdminAnnouncement } from "@/lib/admin/server";
import { AnnouncementBar, type Announcement } from "@/components/room/AnnouncementBar";

const TONES: { key: Announcement["tone"]; label: string }[] = [
  { key: "info", label: "News" },
  { key: "celebrate", label: "Celebration" },
  { key: "heads_up", label: "Heads-up" },
];
const DURATIONS = [
  { days: 1, label: "1 day" },
  { days: 3, label: "3 days" },
  { days: 7, label: "1 week" },
  { days: 14, label: "2 weeks" },
  { days: 30, label: "30 days" },
  { days: null, label: "Until I end it" },
] as const;

function status(a: AdminAnnouncement): { label: string; live: boolean } {
  const now = Date.now();
  if (Date.parse(a.starts_at) > now) return { label: "Scheduled", live: false };
  if (a.ends_at && Date.parse(a.ends_at) <= now) return { label: "Ended", live: false };
  return { label: a.ends_at ? `Live until ${new Date(a.ends_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "Live", live: true };
}

export function AnnouncementTools({ items, emailReady, recipients }: { items: AdminAnnouncement[]; emailReady: boolean; recipients: number }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tone, setTone] = useState<Announcement["tone"]>("info");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [days, setDays] = useState<number | null>(7);
  const [audience, setAudience] = useState<"all" | "free" | "plus" | "waiting" | "away">("all");
  const [pending, start] = useTransition();
  const [alsoEmail, setAlsoEmail] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState<AdminAnnouncement | null>(null);
  const [sending, setSending] = useState(false);
  const people = `${recipients.toLocaleString()} ${recipients === 1 ? "person" : "people"}`;

  async function emailAll(id: string) {
    setSending(true);
    const res = await emailAnnouncement(id);
    setSending(false);
    setConfirmEmail(null);
    if (!res.ok) return void toast.error(res.error);
    toast.success(`Emailed to ${res.data.sent.toLocaleString()}.`, res.data.left ? `${res.data.left.toLocaleString()} still to go. Send the next batch tomorrow.` : undefined);
    router.refresh();
  }

  function emailMore(id: string) {
    start(async () => {
      const res = await emailAnnouncementMore(id);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`Emailed ${res.data.sent.toLocaleString()} more.`, res.data.left ? `${res.data.left.toLocaleString()} still to go. Send the next batch tomorrow.` : "Everyone has it now.");
      router.refresh();
    });
  }

  function test(id: string) {
    start(async () => {
      const res = await sendAnnouncementTest(id);
      if (!res.ok) return void toast.error(res.error);
      toast.success("Test sent.", `Check ${res.data.to}.`);
    });
  }

  function publish(e: FormEvent) {
    e.preventDefault();
    start(async () => {
      const res = await createAnnouncement({ title, body, tone, link_url: linkUrl, link_label: linkLabel, days, audience });
      if (!res.ok) return void toast.error(res.error);
      toast.success("Announcement is live.", audience === "all" ? "It shows on everyone's next page load." : "Only the group you picked sees it, and only they get the email.");
      if (alsoEmail) {
        const item = { id: res.data.id, title } as AdminAnnouncement;
        setConfirmEmail(item);
      }
      setAlsoEmail(false);
      setTitle("");
      setBody("");
      setLinkUrl("");
      setLinkLabel("");
      router.refresh();
    });
  }

  function end(id: string) {
    start(async () => {
      const res = await endAnnouncement(id);
      if (!res.ok) return void toast.error(res.error);
      router.refresh();
    });
  }

  const preview: Announcement = { id: "preview", title: title || "Your title", body: body || "Your message shows here.", tone, link_url: linkUrl || null, link_label: linkLabel || null };

  return (
    <div className="mt-8">
      <form onSubmit={publish} className="rounded-[18px] border border-line bg-raised p-5">
        <h2 className="text-[0.95rem] font-semibold">New announcement</h2>
        <div className="mt-4 flex flex-col gap-4">
          <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required placeholder="Ludo just landed" />
          <TextArea label="Message" value={body} onChange={(e) => setBody(e.target.value)} maxLength={600} rows={3} required placeholder="Roll the dice tonight. It's in the library under Head to head." hint={`${body.length}/600`} />
          <fieldset>
            <legend className="text-[0.82rem] font-semibold">Style</legend>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {TONES.map((t) => (
                <label key={t.key} className={cn("cursor-pointer rounded-full border-[1.5px] px-3.5 py-1.5 text-[0.85rem] font-semibold", tone === t.key ? "border-fg bg-fg text-bg" : "border-line text-muted hover:text-fg")}>
                  <input type="radio" name="tone" value={t.key} checked={tone === t.key} onChange={() => setTone(t.key)} className="sr-only" />
                  {t.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
            <TextField label="Link (optional)" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://… or /room" />
            <TextField label="Link text" value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} maxLength={30} placeholder="Take a look" />
          </div>
          <fieldset>
            <legend className="text-[0.82rem] font-semibold">Who sees it</legend>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {(
                [
                  ["all", "Everyone"],
                  ["free", "Free plan only"],
                  ["plus", "Amah Plus only"],
                  ["waiting", "Waiting for their person"],
                  ["away", "Away 14 days or more"],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className={cn("cursor-pointer rounded-full border-[1.5px] px-3.5 py-1.5 text-[0.85rem] font-semibold", audience === k ? "border-fg bg-fg text-bg" : "border-line text-muted hover:text-fg")}>
                  <input type="radio" name="audience" value={k} checked={audience === k} onChange={() => setAudience(k)} className="sr-only" />
                  {label}
                </label>
              ))}
            </div>
            <p className="mt-1 text-[0.78rem] text-muted">
              {audience === "away"
                ? "Email only: people who haven't opened Amah in 14 days (not counting anyone still waiting for their person, who get their own emails). No banner, since they're not in the app."
                : "The banner and the email both go only to this group."}
            </p>
          </fieldset>
          <label className="flex flex-col gap-1.5">
            <span className="text-[0.82rem] font-semibold">Show it for</span>
            <select
              value={days === null ? "forever" : String(days)}
              onChange={(e) => setDays(e.target.value === "forever" ? null : Number(e.target.value))}
              className="h-12 rounded-[var(--radius)] border-[1.5px] border-line bg-raised px-3 text-[1rem]"
            >
              {DURATIONS.map((d) => (
                <option key={d.label} value={d.days === null ? "forever" : String(d.days)}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className={cn("mt-5 flex items-start gap-3", !emailReady && "opacity-60")}>
          <input type="checkbox" className="mt-1 h-5 w-5 accent-[var(--accent)]" checked={alsoEmail} disabled={!emailReady} onChange={(e) => setAlsoEmail(e.target.checked)} />
          <span>
            <span className="block font-semibold">Also email it to everyone</span>
            <span className="block text-[0.82rem] text-muted">
              {emailReady ? `${people} will get it (everyone who hasn't opted out). You'll confirm before it sends.` : "Email isn't set up yet. Add SMTP_USER and SMTP_PASS in Vercel to turn this on."}
            </span>
          </span>
        </label>
        <p className="mt-6 text-[0.82rem] font-semibold">Preview</p>
        <div className="-mx-4 sm:-mx-8">
          <AnnouncementBar items={[preview]} />
        </div>
        <div className="mt-5 flex justify-end">
          <Button type="submit" loading={pending}>
            Publish
          </Button>
        </div>
      </form>

      <section aria-labelledby="past-h" className="mt-10">
        <h2 id="past-h" className="eyebrow border-t-[1.5px] border-line-strong pt-4 text-muted">
          Recent
        </h2>
        {items.length ? (
          <ul className="mt-2 divide-y divide-line">
            {items.map((a) => {
              const s = status(a);
              return (
                <li key={a.id} className="flex items-start gap-4 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{a.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-[0.88rem] text-muted">{a.body}</p>
                    <p className={cn("mt-1.5 text-[0.75rem] font-semibold", s.live ? "text-accent-ink" : "text-muted")}>
                      {s.label} · posted {new Date(a.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                      {a.emailed_at ? ` · emailed to ${a.emailed_count.toLocaleString()}` : ""}
                    </p>
                    {emailReady && !a.emailed_at ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button variant="ghost" size="sm" icon="envelope" onClick={() => test(a.id)} disabled={pending}>
                          Send me a test
                        </Button>
                        <Button variant="ghost" size="sm" icon="mail" onClick={() => setConfirmEmail(a)} disabled={pending}>
                          Email everyone
                        </Button>
                      </div>
                    ) : null}
                    {emailReady && a.emailed_at && a.emailed_count < recipients ? (
                      <div className="mt-2">
                        <Button variant="ghost" size="sm" icon="mail" onClick={() => emailMore(a.id)} disabled={pending}>
                          Email the next batch
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  {s.live || s.label === "Scheduled" ? (
                    <Button variant="outline" size="sm" onClick={() => end(a.id)} disabled={pending}>
                      End now
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-4 text-muted">Nothing posted yet.</p>
        )}
      </section>

      <Modal
        open={!!confirmEmail}
        onClose={() => !sending && setConfirmEmail(null)}
        title="Email everyone?"
        description={`"${confirmEmail?.title ?? ""}" goes to ${people}, up to 80 at a time (the email service allows 100 a day, and sign-in emails need some). Then press Email the next batch each day until everyone has it. Each email has an unsubscribe link. This can't be undone.`}
      >
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="ghost" onClick={() => confirmEmail && test(confirmEmail.id)} disabled={sending || pending}>
            Send me a test first
          </Button>
          <Button onClick={() => confirmEmail && void emailAll(confirmEmail.id)} loading={sending}>
            {sending ? "Sending…" : `Send to ${people}`}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
