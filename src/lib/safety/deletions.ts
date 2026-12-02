/** Why someone deletes their account. Optional, and stored without who said it. */
export const DELETE_REASONS = {
  not_using: "I don't use Amah much",
  limits: "The free limits",
  cost: "Plus costs too much",
  broken: "Something wasn't working",
  breakup: "We've broken up",
  privacy: "Privacy worries",
  unsafe: "I don't feel safe",
  rather_not: "Rather not say",
} as const;
export type DeleteReason = keyof typeof DELETE_REASONS;

export const readDeleteReason = (v: unknown): DeleteReason | null => (typeof v === "string" && Object.hasOwn(DELETE_REASONS, v) ? (v as DeleteReason) : null);

type Row = { by_team: boolean; reason: string | null; deleted_at: string };

/** Totals for the admin: per day (UTC, like the other charts), and by reason. */
export function tallyDeletions(rows: Row[], days: number, now = Date.now()) {
  const list = Array.from({ length: days }, (_, i) => new Date(now - (days - 1 - i) * 864e5).toISOString().slice(0, 10));
  const inRange = rows.filter((r) => new Date(r.deleted_at).toISOString().slice(0, 10) >= list[0]!);
  const own = inRange.filter((r) => !r.by_team);
  return {
    total: own.length,
    byTeam: inRange.length - own.length,
    daily: list.map((d) => ({ d, v: own.filter((r) => new Date(r.deleted_at).toISOString().startsWith(d)).length })),
    reasons: (Object.keys(DELETE_REASONS) as DeleteReason[]).map((k) => ({ reason: k, label: DELETE_REASONS[k] as string, n: own.filter((r) => r.reason === k).length })),
    skipped: own.filter((r) => !r.reason).length,
  };
}
export type Deletions = ReturnType<typeof tallyDeletions>;
