import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// A pretend database: the announcement, its group and who has had the email.
const db = {
  people: [] as { id: string; email: string; display_name: string }[],
  group: new Set<string>(),
  sentRows: [] as { announcement_id: string; user_id: string }[],
  announcement: { id: "a1", title: "Hello", body: "Body", tone: "info", link_url: null, link_label: null, audience: "away", emailed_count: 0 },
};
const mail = { sent: [] as string[], refuseAfter: Infinity };

vi.mock("nodemailer", () => ({
  default: {
    createTransport: () => ({
      sendMail: async (m: { to: string }) => {
        if (mail.sent.length >= mail.refuseAfter) throw new Error("daily limit");
        mail.sent.push(m.to);
      },
      close: () => {},
    }),
  },
}));

vi.mock("@/lib/admin/audience", () => ({ inAudience: async (ids: string[]) => new Set(ids.filter((id) => db.group.has(id))) }));
vi.mock("@/lib/email/unsubscribe", () => ({ unsubscribeUrl: () => "u", oneClickUrl: () => "o" }));
vi.mock("@/lib/config", () => ({ APP_NAME: "Amah", siteUrl: () => "https://example.test" }));

vi.mock("@/lib/supabase/server", () => {
  const chain = (result: () => unknown) => {
    const c: Record<string, unknown> = {};
    for (const k of ["select", "eq", "is", "limit", "order"]) c[k] = () => c;
    c.maybeSingle = async () => ({ data: result() });
    c.then = (res: (v: unknown) => void) => res({ data: result() });
    return c;
  };
  return {
    supabaseAdmin: () => ({
      rpc: async () => ({ data: db.people, error: null }),
      from: (table: string) => {
        if (table === "announcement_recipients")
          return {
            ...chain(() => db.sentRows.filter((r) => r.announcement_id === "a1").map((r) => ({ user_id: r.user_id }))),
            upsert: async (rows: { announcement_id: string; user_id: string }[]) => {
              for (const r of rows) if (!db.sentRows.some((x) => x.user_id === r.user_id)) db.sentRows.push(r);
              return { error: null };
            },
          };
        return {
          ...chain(() => db.announcement),
          update: (v: { emailed_count?: number }) => {
            if (v.emailed_count !== undefined) db.announcement.emailed_count = v.emailed_count;
            return chain(() => null);
          },
        };
      },
    }),
  };
});

process.env.SMTP_USER = "x";
process.env.SMTP_PASS = "y";

const { emailEveryone, emailsLeft } = await import("./send");

beforeEach(() => {
  db.people = Array.from({ length: 150 }, (_, i) => ({ id: `u${i}`, email: `p${i}@example.test`, display_name: `P${i}` }));
  db.group = new Set(db.people.slice(0, 120).map((p) => p.id));
  db.sentRows = [];
  db.announcement.emailed_count = 0;
  mail.sent = [];
  mail.refuseAfter = Infinity;
});

describe("announcement emails over several days", () => {
  it("only emails the group, never twice, and nobody is skipped when the group changes", async () => {
    const day1 = await emailEveryone("a1");
    expect(day1).toEqual({ sent: 80, failed: 0, left: 40 });
    // Overnight two people who already had it come back (leave the group), and one new person drifts away.
    db.group.delete("u0");
    db.group.delete("u1");
    db.group.add("u130");
    expect(await emailsLeft("a1")).toBe(41);
    const day2 = await emailEveryone("a1");
    expect(day2).toEqual({ sent: 41, failed: 0, left: 0 });
    expect(new Set(mail.sent).size).toBe(mail.sent.length);
    const expected = [...db.people.slice(0, 120).map((p) => p.email), "p130@example.test"];
    expect(mail.sent.sort()).toEqual(expected.sort());
    expect(db.announcement.emailed_count).toBe(121);
    expect(await emailsLeft("a1")).toBe(0);
  });

  it("stops at the day's limit, writes down only who got it, and carries on next time", async () => {
    mail.refuseAfter = 30;
    const day1 = await emailEveryone("a1");
    expect(day1.sent).toBe(30);
    expect(day1.left).toBe(90);
    mail.refuseAfter = Infinity;
    await emailEveryone("a1");
    await emailEveryone("a1");
    expect(new Set(mail.sent).size).toBe(120);
    expect(mail.sent.length).toBe(120);
  });

  it("an announcement emailed before the list was kept carries on from where it stopped", async () => {
    db.announcement.emailed_count = 80;
    const r = await emailEveryone("a1", 80);
    expect(r.sent).toBe(40);
    expect(mail.sent).toEqual(db.people.slice(80, 120).map((p) => p.email));
    expect(await emailsLeft("a1")).toBe(0);
  });
});
