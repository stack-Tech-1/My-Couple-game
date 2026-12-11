import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import { emailConfigured } from "@/lib/email/send";
import { paystackConfigured } from "@/lib/plus/paystack";

export const HEALTH_CHECKS: { key: string; name: string; about: string; staleHours: number | null }[] = [
  { key: "paystack_webhook", name: "Paystack payments", about: "Paystack telling us about payments, renewals and refunds. Quiet days are normal when nobody pays.", staleHours: null },
  { key: "paystack_renewal", name: "Card renewals", about: "Setting up the monthly or yearly card charge after a first payment, to start when that Plus runs out. Red means a card couldn't be set to renew.", staleHours: null },
  { key: "paystack_webhook_rejected", name: "Forged payment messages", about: "Requests pretending to be Paystack. They're ignored; a few now and then is nothing to worry about.", staleHours: null },
  { key: "daily_job", name: "Daily job", about: "Runs every morning at 7am Lagos time. If it hasn't run in over a day, check CRON_SECRET in Vercel.", staleHours: 26 },
  { key: "daily_plus_reminders", name: "Plus reminders", about: "Reminders before Plus runs out.", staleHours: 26 },
  { key: "daily_retention", name: "Old reports deleted", about: "Reports and feedback older than two years.", staleHours: 26 },
  { key: "daily_birthdays", name: "Birthday heads-ups", about: "Three days before, and on the day.", staleHours: 26 },
  { key: "daily_early_month", name: "Early users' free month", about: "Hands out the thank-you month around launch day.", staleHours: 26 },
];

export type SetupCheck = { name: string; ok: boolean; about: string };
export type JobCheck = {
  key: string;
  name: string;
  about: string;
  lastOk: string | null;
  lastErr: string | null;
  error: string | null;
  detail: string | null;
  failing: boolean;
  bad: boolean;
};

/** Every setup and job check, worked out once for the Health page and the Today page. */
export async function healthReport(): Promise<{ setup: SetupCheck[]; jobs: JobCheck[]; problems: string[] }> {
  const { data } = await supabaseAdmin().from("app_health").select("*");
  const rows = data ?? [];
  const setup: SetupCheck[] = [
    { name: "Paystack key", ok: paystackConfigured(), about: "PAYSTACK_SECRET_KEY in Vercel. Without it nobody can pay." },
    { name: "Paystack webhook secret", ok: !!process.env.PAYSTACK_WEBHOOK_SECRET, about: "PAYSTACK_WEBHOOK_SECRET in Vercel (it starts whsec_). Lets Amah check that payment messages really come from Paystack." },
    { name: "Email sending", ok: emailConfigured(), about: "SMTP_USER and SMTP_PASS. Without them receipts and announcement emails don't go out." },
    { name: "Daily job secret", ok: !!process.env.CRON_SECRET, about: "CRON_SECRET in Vercel. Without it the daily job can't run." },
  ];
  const jobs: JobCheck[] = HEALTH_CHECKS.map((c) => {
    const r = rows.find((x) => x.key === c.key);
    const lastOk = (r?.last_ok_at as string | null) ?? null;
    const lastErr = (r?.last_error_at as string | null) ?? null;
    const failing = !!lastErr && (!lastOk || lastErr > lastOk);
    const stale = c.staleHours !== null && (!lastOk || Date.now() - Date.parse(lastOk) > c.staleHours * 3600_000);
    const bad = c.key === "paystack_webhook_rejected" ? false : failing || stale;
    return { ...c, lastOk, lastErr, failing, bad, error: (r?.last_error as string | null) ?? null, detail: (r?.detail as string | null) ?? null };
  });
  const problems = [...setup.filter((s) => !s.ok).map((s) => `${s.name} missing`), ...jobs.filter((j) => j.bad).map((j) => `${j.name} needs a look`)];
  return { setup, jobs, problems };
}
