import "server-only";
import nodemailer from "nodemailer";
import { APP_NAME, siteUrl } from "@/lib/config";
import { supabaseAdmin } from "@/lib/supabase/server";
import { renderAnnouncement } from "./template";
import { inAudience, type Audience } from "@/lib/admin/audience";
import { oneClickUrl, unsubscribeUrl } from "./unsubscribe";

/**
 * Email goes out over SMTP. With Gmail: SMTP_USER is the address, SMTP_PASS a 16-character app
 * password (Google Account → Security → App passwords). Gmail allows roughly 500 a day; for more,
 * point SMTP_HOST/SMTP_PORT at a provider like Resend, Brevo or Postmark.
 */
export function emailConfigured(): boolean {
  return !!(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function transport() {
  const port = Number(process.env.SMTP_PORT || 465);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER!, pass: process.env.SMTP_PASS!.replace(/\s+/g, "") },
    pool: true,
    maxConnections: 3,
  });
}

const from = () => process.env.EMAIL_FROM || `${APP_NAME} <${process.env.SMTP_USER}>`;

type Announcement = { id: string; title: string; body: string; tone: "info" | "celebrate" | "heads_up"; link_url: string | null; link_label: string | null };
type Recipient = { id: string; email: string; display_name: string };

function message(a: Announcement, r: Recipient) {
  const site = siteUrl();
  const unsub = unsubscribeUrl(r.id);
  const link = a.link_url ? { url: a.link_url.startsWith("/") ? `${site}${a.link_url}` : a.link_url, label: a.link_label ?? "Open Amah" } : { url: `${site}/room`, label: "Open Amah" };
  const { subject, html, text } = renderAnnouncement({ name: r.display_name, title: a.title, body: a.body, tone: a.tone, link, siteUrl: site, unsubscribeUrl: unsub });
  return {
    from: from(),
    to: r.email,
    subject,
    html,
    text,
    // One-click unsubscribe (RFC 8058): Gmail and Apple Mail show their own button for it.
    headers: { "List-Unsubscribe": `<${oneClickUrl(r.id)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

async function loadAnnouncement(id: string): Promise<Announcement | null> {
  const { data } = await supabaseAdmin().from("announcements").select("id, title, body, tone, link_url, link_label").eq("id", id).maybeSingle();
  return (data as Announcement | null) ?? null;
}

/** Send one copy to a single address (the admin's own), to check how it looks. */
export async function sendTestEmail(announcementId: string, to: Recipient): Promise<void> {
  const a = await loadAnnouncement(announcementId);
  if (!a) throw new Error("That announcement is gone.");
  const t = transport();
  try {
    await t.sendMail({ ...message(a, to), subject: `[Test] ${a.title}` });
  } finally {
    t.close();
  }
}

/**
 * How many emails one press sends. The email provider's free plan allows 100 a day, and sign-in
 * emails need some of those, so a big list goes out a batch a day ("Email the next batch").
 */
export const EMAIL_BATCH = 80;

/** Everyone in an announcement's group who still wants emails from Amah, oldest accounts first. */
async function groupFor(announcementId: string): Promise<Recipient[]> {
  const admin = supabaseAdmin();
  const [{ data, error }, { data: row }] = await Promise.all([admin.rpc("admin_email_recipients"), admin.from("announcements").select("audience").eq("id", announcementId).maybeSingle()]);
  if (error) throw error;
  const all = (data ?? []) as Recipient[];
  const keep = await inAudience(all.map((p) => p.id), ((row?.audience as Audience | undefined) ?? "all"));
  return all.filter((p) => keep.has(p.id));
}

/** Who an announcement has already been emailed to. */
async function alreadySent(announcementId: string): Promise<Set<string>> {
  const { data } = await supabaseAdmin().from("announcement_recipients").select("user_id").eq("announcement_id", announcementId).limit(100000);
  return new Set((data ?? []).map((r) => r.user_id as string));
}

/** How many people in the announcement's group are still to get the email. */
export async function emailsLeft(announcementId: string): Promise<number> {
  const [group, sent] = await Promise.all([groupFor(announcementId), alreadySent(announcementId)]);
  return group.filter((p) => !sent.has(p.id)).length;
}

/**
 * Email an announcement to the next batch of its group who haven't had it yet. Each person sent
 * to is written down, so a list sent over several days never skips anyone or sends twice, even if
 * the group changes in between. Stops at the first refusal (the day's limit), so the rest can go
 * tomorrow. `from` only matters for announcements emailed before the list was kept.
 */
export async function emailEveryone(announcementId: string, from = 0): Promise<{ sent: number; failed: number; left: number }> {
  const admin = supabaseAdmin();
  const a = await loadAnnouncement(announcementId);
  if (!a) throw new Error("That announcement is gone.");
  const [group, had] = await Promise.all([groupFor(announcementId), alreadySent(announcementId)]);
  const todo = had.size || !from ? group.filter((p) => !had.has(p.id)) : group.slice(from);
  const people = todo.slice(0, EMAIL_BATCH);

  const t = transport();
  const ok: boolean[] = [];
  let next = 0;
  let stop = false;
  // Three at a time over the pooled connections; the first refusal stops the batch.
  const worker = async () => {
    while (!stop && next < people.length) {
      const i = next++;
      try {
        await t.sendMail(message(a, people[i]!));
        ok[i] = true;
      } catch {
        ok[i] = false;
        stop = true;
      }
    }
  };
  try {
    await Promise.all([worker(), worker(), worker()]);
  } finally {
    t.close();
  }
  // An announcement emailed before the list was kept: write down the ones its earlier batches reached.
  const earlier = !had.size && from ? group.slice(0, from) : [];
  const done = [...earlier, ...people.filter((_, i) => ok[i] === true)];
  if (done.length) await admin.from("announcement_recipients").upsert(done.map((p) => ({ announcement_id: announcementId, user_id: p.id })), { ignoreDuplicates: true });
  const sent = done.length - earlier.length;
  const failed = ok.filter((x) => x === false).length;
  const total = had.size + done.length;
  await admin.from("announcements").update({ emailed_at: new Date().toISOString(), emailed_count: total }).eq("id", announcementId);
  return { sent, failed, left: Math.max(0, todo.length - sent) };
}

export async function recipientCount(): Promise<number> {
  const { data } = await supabaseAdmin().rpc("admin_email_recipients");
  return ((data ?? []) as unknown[]).length;
}

/** How many people each group's email would reach (everyone in it who hasn't turned emails off). */
export async function audienceCounts(): Promise<Record<Audience, number>> {
  const { data } = await supabaseAdmin().rpc("admin_email_recipients");
  const ids = ((data ?? []) as Recipient[]).map((p) => p.id);
  const groups: Audience[] = ["all", "free", "plus", "waiting", "away"];
  const sizes = await Promise.all(groups.map(async (g) => (await inAudience(ids, g)).size));
  return Object.fromEntries(groups.map((g, i) => [g, sizes[i]!])) as Record<Audience, number>;
}

/** One transactional email (receipts and the like). Quietly does nothing if email isn't set up. */
export async function sendTransactional(m: { to: string; subject: string; html: string; text: string }): Promise<boolean> {
  if (!emailConfigured()) return false;
  const t = transport();
  try {
    await t.sendMail({ from: from(), ...m });
    return true;
  } finally {
    t.close();
  }
}

/** Tell someone the team replied to their feedback. Transactional: sent even if they opted out of announcements. */
export async function sendFeedbackReplyEmail(to: Recipient, reply: string): Promise<void> {
  if (!emailConfigured()) return;
  const site = siteUrl();
  const { html, text } = renderAnnouncement({
    name: to.display_name,
    title: "We replied to your feedback",
    body: reply,
    tone: "info",
    link: { url: `${site}/room`, label: "Read it in Amah" },
    siteUrl: site,
    unsubscribeUrl: unsubscribeUrl(to.id),
  });
  const t = transport();
  try {
    await t.sendMail({ from: from(), to: to.email, subject: "The Amah team replied to you", html, text });
  } finally {
    t.close();
  }
}

/**
 * A personal reminder (e.g. "your room is still waiting"): one person, in the announcement look,
 * with the one-click unsubscribe. Callers only send to people who haven't opted out.
 */
export async function sendReminderEmail(to: Recipient, e: { title: string; body: string; link: { url: string; label: string } }): Promise<boolean> {
  if (!emailConfigured()) return false;
  const site = siteUrl();
  const { subject, html, text } = renderAnnouncement({ name: to.display_name, title: e.title, body: e.body, tone: "info", link: e.link, siteUrl: site, unsubscribeUrl: unsubscribeUrl(to.id) });
  const t = transport();
  try {
    await t.sendMail({
      from: from(),
      to: to.email,
      subject,
      html,
      text,
      headers: { "List-Unsubscribe": `<${oneClickUrl(to.id)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    });
    return true;
  } finally {
    t.close();
  }
}
