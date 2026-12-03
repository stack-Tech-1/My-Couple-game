import { expect, test } from "@playwright/test";
import { admin, cleanup, onboardedUser, signInPath } from "./helpers";

test("tank clash: without Plus, one free minute of Beginner a day", async ({ browser }) => {
  test.setTimeout(180_000);
  const free = await onboardedUser("Tnk", "fig", { plus: false });
  await admin.from("profiles").update({ toured_games: ["tank-clash"] }).eq("id", free.id);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await ctx.newPage();
    await page.goto(await signInPath(free.email, "/solo/tank-clash"));
    await expect(page.getByRole("heading", { name: "Tank Clash", level: 1 })).toBeVisible();
    await expect(page.getByText("Plus", { exact: true })).toHaveCount(2);
    await expect(page.getByText("1 minute free", { exact: true })).toBeVisible();
    // Steady needs Plus, and no round starts.
    await page.getByRole("link", { name: /Steady/ }).click();
    await expect(page.getByText("Tank Clash comes with Amah Plus", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-tour="tank-yard"]')).toHaveCount(0);
    // Beginner: a one-minute round.
    await page.goto("/solo/tank-clash?mode=easy");
    await expect(page.locator('[data-tour="tank-yard"] canvas')).toBeVisible({ timeout: 30_000 });
    const began = Date.now();
    await page.waitForTimeout(2500);
    await page.keyboard.down(" ");
    await expect(page.getByText("That was today's free minute.", { exact: false })).toBeVisible({ timeout: 90_000 });
    await page.keyboard.up(" ");
    expect(Date.now() - began).toBeLessThan(75_000);
    const { data } = await admin.from("solo_runs").select("mode").eq("user_id", free.id).eq("game_id", "tank-clash");
    expect(data).toEqual([{ mode: "easy" }]);
    // Used up for today.
    await page.goto("/solo/tank-clash");
    await expect(page.getByText("Back at midnight", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: /Beginner/ }).click();
    await expect(page.getByText(/free minute of Tank Clash/).first()).toBeVisible({ timeout: 30_000 });
    expect((await admin.from("solo_runs").select("id").eq("user_id", free.id).eq("game_id", "tank-clash")).data).toHaveLength(1);
  } finally {
    await cleanup([free.id]);
    await ctx.close();
  }
});

test("tank clash: a Plus player plays a round and the score is saved", async ({ browser }) => {
  test.setTimeout(240_000);
  const plus = await onboardedUser("Tnp");
  await admin.from("profiles").update({ toured_games: ["tank-clash"] }).eq("id", plus.id);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await ctx.newPage();
    await page.goto(await signInPath(plus.email, "/solo/tank-clash"));
    await page.getByRole("link", { name: /Boss/ }).click();
    await expect(page.getByRole("heading", { name: "Tank Clash · Boss" })).toBeVisible();
    await expect(page.locator('[data-tour="tank-yard"] canvas')).toBeVisible({ timeout: 30_000 });
    // Hold fire and sit still: the round ends one way or another within the 90 seconds.
    await page.waitForTimeout(2500);
    await page.keyboard.down(" ");
    await expect(page.getByRole("heading", { name: /New best!|Game over/ })).toBeVisible({ timeout: 120_000 });
    await page.keyboard.up(" ");
    await expect(page.getByText(/The yard is yours|Scrap metal|Nobody won that one/).first()).toBeVisible();
    await expect.poll(async () => (await admin.from("solo_scores").select("mode").eq("user_id", plus.id).eq("game_id", "tank-clash")).data).toEqual([{ mode: "hard" }]);
  } finally {
    await cleanup([plus.id]);
    await ctx.close();
  }
});
