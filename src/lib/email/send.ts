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

/**
 * Email an announcement to the next batch of people who haven't opted out, oldest accounts first,
 * starting after the `from` people already emailed. Stops at the first refusal (the day's limit),
 * so the rest can go tomorrow. Returns how many were sent and how many are still to go.
 */
export async function emailEveryone(announcementId: string, from = 0): Promise<{ sent: number; failed: number; left: number }> {
  const admin = supabaseAdmin();
  const a = await loadAnnouncement(announcementId);
  if (!a) throw new Error("That announcement is gone.");
  const { data, error } = await admin.rpc("admin_email_recipients");
  if (error) throw error;
  // Only the group the announcement is for.
  const { data: row } = await admin.from("announcements").select("audience").eq("id", announcementId).maybeSingle();
  const all = (data ?? []) as Recipient[];
  const keep = await inAudience(all.map((p) => p.id), ((row?.audience as Audience | undefined) ?? "all"));
  const everyone = all.filter((p) => keep.has(p.id));
  const people = everyone.slice(from, from + EMAIL_BATCH);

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
  // Carry on next time from the first one that didn't go (a couple may get it twice; nobody is missed).
  const firstMiss = people.findIndex((_, i) => ok[i] !== true);
  const sent = firstMiss === -1 ? people.length : firstMiss;
  const failed = ok.filter((x) => x === false).length;
  await admin.from("announcements").update({ emailed_at: new Date().toISOString(), emailed_count: from + sent }).eq("id", announcementId);
  return { sent, failed, left: Math.max(0, everyone.length - from - sent) };
}

export async function recipientCount(): Promise<number> {
  const { data } = await supabaseAdmin().rpc("admin_email_recipients");
  return ((data ?? []) as unknown[]).length;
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
