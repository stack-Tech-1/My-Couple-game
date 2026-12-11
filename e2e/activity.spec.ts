import { expect, test } from "@playwright/test";
import { admin, cleanup, clientAs, makeUser, pairedRoom, signInPath } from "./helpers";

/** Who's on Amah: the activity ping, its privacy, and the admin's "On Amah now" and activity filters. */

test("the activity ping records only your own time, and nobody can read it", async () => {
  const eve = await makeUser("eve");
  try {
    const ce = await clientAs(eve.email);
    expect((await ce.rpc("touch_activity")).error).toBeNull();
    const { data: rows } = await admin.from("user_active_days").select("user_id, last_at").eq("user_id", eve.id);
    expect(rows).toHaveLength(1);
    expect(Date.now() - Date.parse(rows![0]!.last_at as string)).toBeLessThan(60_000);
    // Not readable or writable by people, even their own row.
    expect((await ce.from("user_active_days").select("user_id")).data ?? []).toEqual([]);
    expect((await ce.from("user_active_days").insert({ user_id: eve.id, day: "2026-01-01" })).error).not.toBeNull();
    // The admin list is service-role only.
    expect((await ce.rpc("admin_list_users", { p_filter: "online" })).error).not.toBeNull();
    const { data: on } = await admin.rpc("admin_list_users", { p_search: eve.email, p_filter: "online" });
    expect((on as { id: string; last_active_at: string }[]).map((r) => r.id)).toEqual([eve.id]);
  } finally {
    await cleanup([eve.id]);
  }
});

test("admin sees who is on Amah now and who was active, with times", async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b, roomId } = await pairedRoom(["Ada", "Bo"]);
  await admin.from("app_admins").insert({ user_id: a.id });
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 400, height: 860 } });
  const pa = await ctxA.newPage();
  const pb = await ctxB.newPage();
  const errors: string[] = [];
  for (const p of [pa, pb]) p.on("pageerror", (e) => errors.push(e.message));
  const shots = process.env.SHOTS_DIR ?? "test-results/activity-shots";
  try {
    // Bo just has Amah open: no game, no chat.
    await pb.goto(await signInPath(b.email, `/room/${roomId}`));
    await expect.poll(async () => (await admin.from("user_active_days").select("user_id").eq("user_id", b.id)).data?.length ?? 0, { timeout: 30_000 }).toBe(1);

    await pa.goto(await signInPath(a.email, "/admin"));
    const onNow = pa.getByRole("region", { name: /On Amah now/ });
    await expect(onNow.getByRole("link", { name: "Bo", exact: true })).toBeVisible();
    await onNow.screenshot({ path: `${shots}/1-on-now.png` });

    // The card's Today link lists the people active today, Bo shown as on now.
    await pa.getByRole("link", { name: /^Today \d+$/ }).click();
    await expect(pa).toHaveURL(/filter=today/);
    await expect(pa.getByText("Opened Amah, played, chatted or answered today. Most recent first.")).toBeVisible();
    const boRow = pa.getByRole("row").filter({ hasText: b.email });
    await expect(boRow).toContainText("On now");
    await pa.screenshot({ path: `${shots}/2-active-today.png` });

    // Once Bo's last activity is older, the list gives the time instead, and "On Amah now" drops him.
    await pb.close();
    await admin.from("user_active_days").update({ last_at: new Date(Date.now() - 25 * 60_000).toISOString() }).eq("user_id", b.id);
    await pa.goto("/admin/users?filter=online");
    await expect(pa.getByRole("row").filter({ hasText: b.email })).toHaveCount(0);
    await pa.goto("/admin/users?filter=week");
    await expect(pa.getByRole("row").filter({ hasText: b.email })).toContainText(/2[5-6] min ago/);
    await pa.screenshot({ path: `${shots}/3-active-week.png` });
    expect(errors).toEqual([]);
  } finally {
    await cleanup([a.id, b.id]);
    await Promise.all([ctxA.close(), ctxB.close()]);
  }
});
