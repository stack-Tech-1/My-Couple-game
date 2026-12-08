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

type Audience = AdminAnnouncement["audience"];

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

const GROUPS: [Audience, string][] = [
  ["all", "Everyone"],
  ["free", "Free plan only"],
  ["plus", "Amah Plus only"],
  ["waiting", "Waiting for their person"],
  ["away", "Away 14 days or more"],
];
const GROUP_LABEL = Object.fromEntries(GROUPS) as Record<Audience, string>;
/** Groups that only get the email: they aren't in the app to see a banner. */
const EMAIL_ONLY = new Set<Audience>(["away"]);

const BATCH = 80;
const peopleN = (n: number) => `${n.toLocaleString()} ${n === 1 ? "person" : "people"}`;

function status(a: AdminAnnouncement): { label: string; live: boolean } {
  if (EMAIL_ONLY.has(a.audience)) return { label: "Email only, no banner", live: false };
  const now = Date.now();
  if (Date.parse(a.starts_at) > now) return { label: "Scheduled", live: false };
  if (a.ends_at && Date.parse(a.ends_at) <= now) return { label: "Banner ended", live: false };
  return { label: a.ends_at ? `Banner live until ${new Date(a.ends_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "Banner live", live: true };
}

export function AnnouncementTools({
  items,
  emailReady,
  counts,
  left,
}: {
  items: AdminAnnouncement[];
  emailReady: boolean;
  counts: Record<Audience, number> | null;
  left: Record<string, number>;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tone, setTone] = useState<Announcement["tone"]>("info");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [days, setDays] = useState<number | null>(7);
  const [audience, setAudience] = useState<Audience>("all");
  const [pending, start] = useTransition();
  const [alsoEmail, setAlsoEmail] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState<AdminAnnouncement | null>(null);
  const [sending, setSending] = useState(false);
  const size = (g: Audience) => counts?.[g] ?? 0;
  const emailOnly = EMAIL_ONLY.has(audience);

  async function emailAll(id: string) {
    setSending(true);
    const res = await emailAnnouncement(id);
    setSending(false);
    setConfirmEmail(null);
    if (!res.ok) return void toast.error(res.error);
    toast.success(`Emailed ${peopleN(res.data.sent)}.`, res.data.left ? `${res.data.left.toLocaleString()} still to go. Press "Email the next" tomorrow.` : "Everyone in the group has it.");
    router.refresh();
  }

  function emailMore(id: string) {
    start(async () => {
      const res = await emailAnnouncementMore(id);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`Emailed ${peopleN(res.data.sent)} more.`, res.data.left ? `${res.data.left.toLocaleString()} still to go. Send the next batch tomorrow.` : "Everyone in the group has it now.");
      router.refresh();
    });
  }

  function test(id: string) {
    start(async () => {
      const res = await sendAnnouncementTest(id);
      if (!res.ok) return void toast.error(res.error);
      toast.success("Test sent to you.", `Check ${res.data.to}. Nobody else got it.`);
    });
  }

  function publish(e: FormEvent) {
    e.preventDefault();
    start(async () => {
      const res = await createAnnouncement({ title, body, tone, link_url: linkUrl, link_label: linkLabel, days: emailOnly ? 30 : days, audience });
      if (!res.ok) return void toast.error(res.error);
      toast.success(
        emailOnly ? "Saved. Nothing has been sent yet." : "Announcement is live.",
        emailOnly ? `Find it under Recent: send yourself a test, then email the group.` : audience === "all" ? "It shows on everyone's next page load." : `Only "${GROUP_LABEL[audience]}" sees it.`,
      );
      if (alsoEmail) setConfirmEmail({ id: res.data.id, title, audience } as AdminAnnouncement);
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
  const confirmSize = confirmEmail ? size(confirmEmail.audience) : 0;
  const confirmNow = Math.min(BATCH, confirmSize);

  return (
    <div className="mt-8">
      <form onSubmit={publish} className="rounded-[18px] border border-line bg-raised p-5">
        <h2 className="text-[0.95rem] font-semibold">New announcement</h2>
        <div className="mt-4 flex flex-col gap-4">
          <fieldset>
            <legend className="text-[0.82rem] font-semibold">Who it&apos;s for</legend>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {GROUPS.map(([k, label]) => (
                <label key={k} className={cn("cursor-pointer rounded-full border-[1.5px] px-3.5 py-1.5 text-[0.85rem] font-semibold", audience === k ? "border-fg bg-fg text-bg" : "border-line text-muted hover:text-fg")}>
                  <input type="radio" name="audience" value={k} checked={audience === k} onChange={() => setAudience(k)} className="sr-only" />
                  {label}
                  {counts ? <span className={cn("ml-1.5 tabular font-normal", audience === k ? "opacity-75" : "opacity-70")}>{size(k).toLocaleString()}</span> : null}
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-[0.8rem] text-muted">
              {emailOnly
                ? "Email only: people who haven't opened Amah in 14 days, leaving out anyone still waiting for their person (they get their own emails). No banner, since they're not in the app."
                : audience === "all"
                  ? "Everyone sees the banner. The email, if you send it, goes to everyone who hasn't turned emails off."
                  : "Only this group sees the banner, and only they get the email."}
              {counts ? ` The number is how many in the group get emails from Amah.` : ""}
            </p>
          </fieldset>
          <TextField label={emailOnly ? "Subject" : "Title"} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required placeholder="Ludo just landed" />
          <TextArea label="Message" value={body} onChange={(e) => setBody(e.target.value)} maxLength={600} rows={emailOnly ? 6 : 3} required placeholder="Roll the dice tonight. It's in the library under Head to head." hint={`${body.length}/600`} />
          {emailOnly ? null : (
            <fieldset>
              <legend className="text-[0.82rem] font-semibold">Banner style</legend>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {TONES.map((t) => (
                  <label key={t.key} className={cn("cursor-pointer rounded-full border-[1.5px] px-3.5 py-1.5 text-[0.85rem] font-semibold", tone === t.key ? "border-fg bg-fg text-bg" : "border-line text-muted hover:text-fg")}>
                    <input type="radio" name="tone" value={t.key} checked={tone === t.key} onChange={() => setTone(t.key)} className="sr-only" />
                    {t.label}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
            <TextField label="Link (optional)" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://… or /room" />
            <TextField label={emailOnly ? "Button text" : "Link text"} value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} maxLength={30} placeholder={emailOnly ? "Open Amah" : "Take a look"} />
          </div>
          {emailOnly ? null : (
            <label className="flex flex-col gap-1.5">
              <span className="text-[0.82rem] font-semibold">Show the banner for</span>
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
          )}
        </div>
        {emailOnly ? (
          <p className="mt-5 rounded-[12px] bg-sunk px-4 py-3 text-[0.85rem] text-muted">
            Saving doesn&apos;t send anything. It goes under Recent, where you send yourself a test first, then email the {peopleN(size(audience))} in this group.
          </p>
        ) : (
          <>
            <label className={cn("mt-5 flex items-start gap-3", !emailReady && "opacity-60")}>
              <input type="checkbox" className="mt-1 h-5 w-5 accent-[var(--accent)]" checked={alsoEmail} disabled={!emailReady} onChange={(e) => setAlsoEmail(e.target.checked)} />
              <span>
                <span className="block font-semibold">Also email it to this group</span>
                <span className="block text-[0.82rem] text-muted">
                  {emailReady
                    ? `${peopleN(size(audience))} in "${GROUP_LABEL[audience]}" will get it. You'll confirm before anything sends.`
                    : "Email isn't set up yet. Add SMTP_USER and SMTP_PASS in Vercel to turn this on."}
                </span>
              </span>
            </label>
            <p className="mt-6 text-[0.82rem] font-semibold">Banner preview</p>
            <div className="-mx-4 sm:-mx-8">
              <AnnouncementBar items={[preview]} />
            </div>
          </>
        )}
        <div className="mt-5 flex justify-end">
          <Button type="submit" loading={pending}>
            {emailOnly ? "Save" : "Publish"}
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
              const group = size(a.audience);
              const remaining = a.emailed_at ? (left[a.id] ?? 0) : group;
              const next = Math.min(BATCH, remaining);
              return (
                <li key={a.id} className="flex items-start gap-4 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-[0.75rem] font-semibold text-muted">
                      For: <span className="text-fg">{GROUP_LABEL[a.audience]}</span>
                    </p>
                    <p className="mt-0.5 font-semibold">{a.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-[0.88rem] text-muted">{a.body}</p>
                    <p className={cn("mt-1.5 text-[0.75rem] font-semibold", s.live ? "text-accent-ink" : "text-muted")}>
                      {s.label} · posted {new Date(a.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                    </p>
                    {emailReady ? (
                      <p className="mt-1 text-[0.8rem] text-muted">
                        {a.emailed_at
                          ? remaining
                            ? `Emailed ${a.emailed_count.toLocaleString()} so far. ${remaining.toLocaleString()} still to go.`
                            : `Emailed to ${peopleN(a.emailed_count)}. Everyone in the group has it.`
                          : `Not emailed yet. ${peopleN(group)} in this group get emails.`}
                      </p>
                    ) : null}
                    {emailReady && !a.emailed_at ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button variant="ghost" size="sm" icon="envelope" onClick={() => test(a.id)} disabled={pending}>
                          Send me a test
                        </Button>
                        <Button variant="ghost" size="sm" icon="mail" onClick={() => setConfirmEmail(a)} disabled={pending || !group}>
                          Email this group ({group.toLocaleString()})
                        </Button>
                      </div>
                    ) : null}
                    {emailReady && a.emailed_at && remaining > 0 ? (
                      <div className="mt-2">
                        <Button variant="ghost" size="sm" icon="mail" onClick={() => emailMore(a.id)} disabled={pending}>
                          Email the next {next.toLocaleString()}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  {s.live || s.label === "Scheduled" ? (
                    <Button variant="outline" size="sm" onClick={() => end(a.id)} disabled={pending}>
                      End banner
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
        title={`Email "${confirmEmail ? GROUP_LABEL[confirmEmail.audience] : ""}"?`}
        description={`"${confirmEmail?.title ?? ""}" goes to the ${peopleN(confirmSize)} in this group who get emails from Amah, and nobody else. ${
          confirmSize > BATCH ? `${confirmNow} go now; press "Email the next" each day for the other ${(confirmSize - confirmNow).toLocaleString()}. ` : ""
        }Each email has an unsubscribe link. This can't be undone.`}
      >
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="ghost" onClick={() => confirmEmail && test(confirmEmail.id)} disabled={sending || pending}>
            Send me a test first
          </Button>
          <Button onClick={() => confirmEmail && void emailAll(confirmEmail.id)} loading={sending} disabled={!confirmSize}>
            {sending ? "Sending…" : `Send to ${peopleN(confirmNow)}${confirmSize > BATCH ? " now" : ""}`}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
