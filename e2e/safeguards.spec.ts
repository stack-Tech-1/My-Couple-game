import { expect, test, type Page } from "@playwright/test";
import { admin, cleanup, clientAs, loadEnv, makeUser, pairedRoom, signInPath } from "./helpers";

const SHOTS = process.env.SHOTS_DIR;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
const phone = { viewport: { width: 390, height: 844 } };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAXklEQVR4nO3PMQ0AMAzAsMIe/ILYYVWKESTzjhsd8KsBrQGtAa0BrQGtAa0BrQGtAa0BrQGtAa0BrQGtAa0BrQGtAa0BrQGtAa0BrQGtAa0BrQGtAa0BrQGtAa0BbQEAUIFLEXM/vwAAAABJRU5ErkJggg==", "base64");

async function dob(p: Page, d: string, m: string, y: string) {
  await p.getByLabel("Day of birth").selectOption(d);
  await p.getByLabel("Month of birth").selectOption({ label: m });
  await p.getByLabel("Year of birth").selectOption(y);
}

test("age check: under 18 is blocked for good, can't get round it, and the team is told", async ({ browser }) => {
  test.setTimeout(240_000);
  const u = await makeUser("kid");
  const other = await makeUser("grown");
  const ctx = await browser.newContext(phone);
  const p = await ctx.newPage();
  try {
    await p.goto(await signInPath(u.email, "/room"));
    await expect(p).toHaveURL(/\/onboarding/);
    await p.getByLabel("Your name").fill("Kid");
    await p.getByRole("checkbox", { name: /18 or older/ }).check();
    await expect(p.getByRole("button", { name: "Next: your room" })).toBeDisabled();
    await dob(p, "5", "June", String(new Date().getFullYear() - 15));
    await shot(p, "dob-onboarding");
    await p.getByRole("button", { name: "Next: your room" }).click();
    await expect(p.getByRole("heading", { name: "You can't use Amah." })).toBeVisible({ timeout: 30_000 });
    await shot(p, "age-blocked");
    await p.goto("/solo");
    await expect(p.getByRole("heading", { name: "You can't use Amah." })).toBeVisible();

    // No profile was set up, no date of birth is stored, and the team was told once.
    expect((await admin.from("profiles").select("onboarded_at").eq("id", u.id).single()).data!.onboarded_at).toBeNull();
    expect(Object.keys((await admin.from("age_checks").select("*").eq("user_id", u.id).single()).data!).sort()).toEqual(["checked_at", "passed", "user_id"]);
    expect((await admin.from("reports").select("id").eq("reported_id", u.id).eq("reason", "underage")).data).toHaveLength(1);

    // Straight at the database: can't pass themselves, can't open a room.
    const c = await clientAs(u.email);
    await c.from("age_checks").update({ passed: true }).eq("user_id", u.id);
    expect((await c.from("age_checks").upsert({ user_id: u.id, passed: true })).error).toBeTruthy();
    expect((await c.rpc("record_age_check", { p_user: u.id, p_passed: true })).error).toBeTruthy();
    expect((await admin.rpc("record_age_check", { p_user: u.id, p_passed: true })).data).toBe(false);
    expect((await c.rpc("create_room", { room_name: "X" })).error?.message).toContain("age check failed");
    // Nor read or wipe anyone else's.
    expect((await c.from("age_checks").select("user_id").eq("user_id", other.id)).data).toEqual([]);
    expect((await c.rpc("wipe_after_dark", { p_user: other.id })).error).toBeTruthy();
    expect((await c.rpc("close_after_dark_games", { p_room: u.id })).error).toBeTruthy();
  } finally {
    await ctx.close();
    await admin.from("reports").delete().eq("reported_id", u.id);
    await cleanup([u.id, other.id]);
  }
});

test("after dark: needs both age checks; deleting works while closed, and ends games for both", async () => {
  const { a, b, roomId } = await pairedRoom(["Ada", "Bo"]);
  try {
    const ca = await clientAs(a.email);
    const cb = await clientAs(b.email);
    const now = new Date().toISOString();
    const open = async () => {
      await ca.from("room_members").update({ age_confirmed_at: now, spicy_opt_in: true }).eq("user_id", a.id);
      await cb.from("room_members").update({ age_confirmed_at: now, spicy_opt_in: true }).eq("user_id", b.id);
      return (await ca.rpc("spicy_unlocked", { p_room: roomId })).data;
    };
    await admin.from("age_checks").delete().eq("user_id", b.id);
    expect(await open()).toBe(false);
    await admin.from("age_checks").upsert({ user_id: b.id, passed: true });
    expect(await open()).toBe(true);

    await ca.from("fantasy_picks").insert({ room_id: roomId, user_id: a.id, item_id: "bath", pick: "yes" });
    await cb.from("fantasy_picks").insert({ room_id: roomId, user_id: b.id, item_id: "bath", pick: "yes" });
    await ca.from("custom_cards").insert({ room_id: roomId, deck: "truth", heat: 1, text: "hello there", created_by: a.id });
    const view = { current: { text: "card", heat: 1 }, ended: false };
    const { data: s } = await admin.from("game_sessions").insert({ room_id: roomId, game_id: "hot-seat", players: [a.id, b.id], created_by: a.id, status: "active" }).select("id").single();
    await admin.from("game_views").insert([a.id, b.id].map((user_id) => ({ session_id: s!.id, user_id, version: 0, view })));

    // Bo closes it: the running game ends at once, with no card left in either view.
    await cb.from("room_members").update({ spicy_opt_in: false }).eq("user_id", b.id);
    expect((await admin.from("game_sessions").select("status, outcome").eq("id", s!.id).single()).data).toEqual({ status: "finished", outcome: "complete" });
    const { data: views } = await admin.from("game_views").select("version, view").eq("session_id", s!.id);
    expect(views).toHaveLength(2);
    for (const v of views!) {
      expect(v.version).toBe(1);
      expect((v.view as typeof view).current).toBeNull();
    }

    // Ada deletes her data while After Dark is closed. Bo's own picks stay.
    expect((await ca.rpc("delete_my_after_dark")).error).toBeNull();
    expect((await admin.from("fantasy_picks").select("user_id").eq("room_id", roomId)).data).toEqual([{ user_id: b.id }]);
    expect((await admin.from("custom_cards").select("id").eq("room_id", roomId)).data).toEqual([]);
    expect((await admin.from("game_sessions").select("id").eq("id", s!.id)).data).toEqual([]);
    expect((await admin.from("room_members").select("spicy_opt_in, age_confirmed_at, pin_hash").eq("user_id", a.id).single()).data).toEqual({ spicy_opt_in: false, age_confirmed_at: null, pin_hash: null });
  } finally {
    await cleanup([a.id, b.id]);
  }
});

test("reports: a Memory Lane photo can be reported, the copy survives deletion, and only admins see it", async ({ browser }) => {
  test.setTimeout(240_000);
  const { a, b, roomId } = await pairedRoom(["Ada", "Bo"]);
  const eve = await makeUser("eve");
  const boss = await makeUser("boss");
  const path = `${roomId}/e2e-photo.png`;
  const ctx = await browser.newContext(phone);
  const admCtx = await browser.newContext();
  let evidence: string | null = null;
  try {
    const cb = await clientAs(b.email);
    expect((await admin.storage.from("memories").upload(path, PNG, { contentType: "image/png" })).error).toBeNull();
    const { data: m } = await cb.from("memories").insert({ room_id: roomId, author_id: b.id, path, prompt: "Where were we here?" }).select("id").single();
    // Not your own photo, and not from outside the room.
    expect((await cb.rpc("file_report", { p_reason: "intimate_images", p_memory: m!.id })).error).toBeTruthy();
    const ce = await clientAs(eve.email);
    expect((await ce.rpc("file_report", { p_reason: "intimate_images", p_memory: m!.id, p_room: roomId })).error).toBeTruthy();

    const p = await ctx.newPage();
    await p.goto(await signInPath(a.email, `/room/${roomId}/games/memory-lane`));
    const btn = p.getByRole("button", { name: "Report this photo" });
    await btn.scrollIntoViewIfNeeded();
    await shot(p, "photo-report-button");
    await btn.click();
    const dialog = p.getByRole("dialog", { name: "Report this photo" });
    await dialog.getByText("Sharing intimate images without consent").click();
    await dialog.getByRole("button", { name: "Send report" }).click();
    await expect(p.getByRole("dialog", { name: "Thank you for telling us" })).toBeVisible();
    const { data: r } = await admin.from("reports").select("id, reported_id, memory_id, evidence_path").eq("reporter_id", a.id).single();
    expect(r).toMatchObject({ reported_id: b.id, memory_id: m!.id });
    evidence = r!.evidence_path as string;
    expect(evidence).toBeTruthy();

    // Bo deletes the photo; the copy stays. No member can fetch the copy.
    await admin.storage.from("memories").remove([path]);
    await cb.from("memories").delete().eq("id", m!.id);
    for (const email of [a.email, b.email, eve.email]) expect((await (await clientAs(email)).storage.from("report-evidence").download(evidence)).error).toBeTruthy();

    // An admin opens it from the inbox, and the look is logged.
    const { data: made } = await admin.from("app_admins").insert({ user_id: boss.id }).select();
    expect(made).toHaveLength(1);
    const pa = await admCtx.newPage();
    await pa.goto(await signInPath(boss.email, "/admin/inbox?tab=reports"));
    await shot(pa, "admin-report-before");
    const item = pa.getByRole("listitem").filter({ hasText: b.email });
    await item.getByRole("button", { name: "Show it (may be explicit)" }).click();
    await expect(item.getByAltText("The reported file")).toBeVisible();
    await expect.poll(() => item.getByAltText("The reported file").evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(64);
    await shot(pa, "admin-report");
    expect((await admin.from("admin_audit").select("id").eq("action", "report.evidence").eq("target", r!.id)).data).toHaveLength(1);
  } finally {
    await ctx.close();
    await admCtx.close();
    if (evidence) await admin.storage.from("report-evidence").remove([evidence]);
    await admin.from("reports").delete().eq("reporter_id", a.id);
    await admin.storage.from("memories").remove([path]);
    await cleanup([a.id, b.id, eve.id, boss.id]);
  }
});

test("old reports and feedback, and their files, are deleted after two years", async ({ request }) => {
  const secret = loadEnv().CRON_SECRET;
  test.skip(!secret, "needs CRON_SECRET");
  const u = await makeUser("old");
  const at = (years: number) => new Date(Date.now() - years * 365.25 * 864e5).toISOString();
  try {
    const { data: rows } = await admin
      .from("reports")
      .insert([{ reporter_id: u.id, reason: "other", created_at: at(2.1) }, { reporter_id: u.id, reason: "other", created_at: at(1.9) }])
      .select("id, created_at");
    const old = rows!.find((r) => r.created_at < at(2))!.id;
    await admin.storage.from("report-evidence").upload(`${old}/x.png`, PNG, { contentType: "image/png" });
    await admin.from("reports").update({ evidence_path: `${old}/x.png` }).eq("id", old);
    await admin.from("feedback").insert({ user_id: u.id, kind: "bug", body: "very old one", created_at: at(2.1) });
    const res = await request.get("/api/cron/birthdays", { headers: { authorization: `Bearer ${secret}` } });
    expect(res.ok()).toBe(true);
    expect((await admin.from("reports").select("id").eq("reporter_id", u.id)).data).toHaveLength(1);
    expect((await admin.storage.from("report-evidence").download(`${old}/x.png`)).error).toBeTruthy();
    expect((await admin.from("feedback").select("id").eq("user_id", u.id)).data).toEqual([]);
  } finally {
    await admin.from("reports").delete().eq("reporter_id", u.id);
    await cleanup([u.id]);
  }
});

test("deleting an account is counted with its reason, and nothing about who", async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b, roomId } = await pairedRoom(["Ada", "Bo"]);
  const boss = await makeUser("boss");
  const ctx = await browser.newContext(phone);
  const admCtx = await browser.newContext();
  const started = new Date(Date.now() - 1000).toISOString();
  try {
    const p = await ctx.newPage();
    await p.goto(await signInPath(a.email, `/room/${roomId}/settings`));
    await p.getByRole("button", { name: "Delete my account" }).click();
    const dialog = p.getByRole("dialog", { name: "Delete everything?" });
    await dialog.getByLabel(/Why are you leaving/).selectOption("limits");
    await shot(p, "delete-reason");
    await dialog.getByLabel(/to confirm/).fill("delete");
    await dialog.getByRole("button", { name: "Delete forever" }).click();
    await expect(p).toHaveURL(/deleted=1/, { timeout: 30_000 });
    expect((await admin.auth.admin.getUserById(a.id)).data.user).toBeNull();
    const { data: rows } = await admin.from("account_deletions").select("*").gte("deleted_at", started);
    expect(rows).toHaveLength(1);
    expect(rows![0]).toMatchObject({ by_team: false, reason: "limits" });
    expect(Object.keys(rows![0]!).sort()).toEqual(["by_team", "deleted_at", "id", "reason"]);
    // Members can't read it.
    expect((await (await clientAs(b.email)).from("account_deletions").select("id")).data ?? []).toEqual([]);
    await admin.from("app_admins").insert({ user_id: boss.id });
    const pa = await admCtx.newPage();
    await pa.goto(await signInPath(boss.email, "/admin?days=7"));
    const card = pa.locator("section", { hasText: "Why people delete their account" }).last();
    await expect(card.getByText("The free limits")).toBeVisible();
    await card.scrollIntoViewIfNeeded();
    await shot(pa, "admin-deletions");
  } finally {
    await ctx.close();
    await admCtx.close();
    await admin.from("account_deletions").delete().gte("deleted_at", started);
    await cleanup([a.id, b.id, boss.id]);
  }
});
