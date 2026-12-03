import { expect, test, type Page } from "@playwright/test";
import { admin, cleanup, clientAs, friendRoom, onboardedUser, pairedRoom, signInPath } from "./helpers";

/**
 * Tank Clash for two, against the local game server (npx wrangler dev -c workers/tank/wrangler.jsonc
 * --env dev --port 8787), where rounds last 8 seconds.
 */
async function start(pa: Page, pb: Page, roomId: string, mode: "Against each other" | "Same side") {
  await pa.goto(`/room/${roomId}/games/tank-yard`);
  await pa.getByRole("radio", { name: new RegExp(mode) }).click();
  if (process.env.SHOTS_DIR) await pa.screenshot({ path: `${process.env.SHOTS_DIR}/tank-couple-start.png`, fullPage: true });
  await pa.getByRole("button", { name: "Invite Bo" }).click();
  await expect(pa).toHaveURL(/\/play\//);
  await pb.getByRole("button", { name: "Join" }).click();
  await expect(pb).toHaveURL(pa.url());
}

test("tank clash for two: same side, played live on the game server to the end", async ({ browser }) => {
  test.setTimeout(300_000);
  const { a, b, roomId } = await pairedRoom(["Ada", "Bo"], { plus: true });
  const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const pa = await ctxA.newPage();
  const pb = await ctxB.newPage();
  const errors: string[] = [];
  for (const p of [pa, pb]) p.on("pageerror", (e) => errors.push(e.message));
  try {
    await pa.goto(await signInPath(a.email, `/room/${roomId}`));
    await pb.goto(await signInPath(b.email, `/room/${roomId}`));
    await start(pa, pb, roomId, "Same side");
    const sessionId = pa.url().split("/play/")[1]!.split(/[?#]/)[0]!;
    for (const p of [pa, pb]) await expect(p.locator('[data-tour="tank-yard"] canvas')).toBeVisible({ timeout: 30_000 });
    await expect(pa.getByText("Same side. First to 3 rounds.")).toBeVisible();

    // A made-up result never counts.
    const forged = await pa.evaluate(async (id) => (await fetch(`/api/sessions/${id}/move`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ move: { type: "round", result: "eyJrIjoieCJ9.bm9wZQ" } }) })).status, sessionId);
    expect(forged).toBe(422);

    // Both hold fire and sit still; the computer tanks come for them. Rounds count once each.
    for (const p of [pa, pb]) await p.keyboard.down(" ");
    if (process.env.SHOTS_DIR) {
      await pa.waitForTimeout(4500);
      await pa.screenshot({ path: `${process.env.SHOTS_DIR}/tank-couple-a.png` });
      await pb.screenshot({ path: `${process.env.SHOTS_DIR}/tank-couple-b.png` });
    }
    await expect
      .poll(async () => (await admin.from("game_sessions").select("status").eq("id", sessionId).single()).data?.status, { timeout: 240_000, intervals: [2000] })
      .toBe("finished");
    const { data: s } = await admin.from("game_sessions").select("outcome").eq("id", sessionId).single();
    expect(["coop_win", "coop_loss"]).toContain(s!.outcome);
    const { data: v } = await admin.from("game_views").select("view").eq("session_id", sessionId).eq("user_id", a.id).single();
    const view = v!.view as { rounds: { n: number }[]; wins: number[] };
    expect(view.rounds.map((r) => r.n)).toEqual(view.rounds.map((_, i) => i + 1));
    expect(Math.max(...view.wins) === 3 || view.rounds.length === 7).toBe(true);
    if (process.env.SHOTS_DIR) await pa.screenshot({ path: `${process.env.SHOTS_DIR}/tank-couple-end.png`, fullPage: true });
    expect(errors).toEqual([]);
  } finally {
    await cleanup([a.id, b.id]);
    await ctxA.close();
    await ctxB.close();
  }
});

test("tank clash for two: against each other needs Plus for both", async ({ browser }) => {
  test.setTimeout(120_000);
  const { a, b, roomId } = await pairedRoom(["Ada", "Bo"], { plus: false });
  const ctx = await browser.newContext();
  const pa = await ctx.newPage();
  try {
    await pa.goto(await signInPath(a.email, `/room/${roomId}/games/tank-yard`));
    await expect(pa.getByRole("heading", { name: "Tank Clash is on Amah Plus" })).toBeVisible({ timeout: 30_000 });
    // Even a request straight to the server is turned away.
    const status = await pa.evaluate(async () => (await fetch("/api/sessions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ gameId: "tank-yard", config: { mode: "versus" } }) })).status);
    expect(status).toBe(402);
    expect((await admin.from("game_sessions").select("id").eq("room_id", roomId).eq("game_id", "tank-yard")).data).toEqual([]);
  } finally {
    await cleanup([a.id, b.id]);
    await ctx.close();
  }
});

test("tank clash with friends: three friends in two teams, played to the end", async ({ browser }) => {
  test.setTimeout(360_000);
  const ada = await onboardedUser("Ada");
  const bo = await onboardedUser("Bo", "moon");
  const cy = await onboardedUser("Cy", "sun");
  const crew = await friendRoom({ c: await clientAs(ada.email) }, [bo, cy]);
  const ctx = await Promise.all([0, 1, 2].map(() => browser.newContext({ viewport: { width: 390, height: 844 } })));
  const pages = (await Promise.all(ctx.map((c) => c.newPage()))) as [Page, Page, Page];
  const [pa, pb, pc] = pages;
  const errors: string[] = [];
  for (const p of pages) p.on("pageerror", (e) => errors.push(e.message));
  try {
    await pa.goto(await signInPath(ada.email, `/room/${crew.id}`));
    await pb.goto(await signInPath(bo.email, `/room/${crew.id}`));
    await pc.goto(await signInPath(cy.email, `/room/${crew.id}`));
    await pa.goto(`/room/${crew.id}/games/tank-yard`);
    await pa.getByRole("radio", { name: /Two teams/ }).click();
    await expect(pa.getByRole("radio", { name: /Everyone for themselves/ })).toBeVisible();
    await pa.getByRole("checkbox", { name: "Bo" }).click();
    await pa.getByRole("checkbox", { name: "Cy" }).click();
    if (process.env.SHOTS_DIR) await pa.screenshot({ path: `${process.env.SHOTS_DIR}/tank-friends-start.png`, fullPage: true });
    await pa.getByRole("button", { name: "Invite 2 friends" }).click();
    await expect(pa).toHaveURL(/\/play\//);
    const sessionId = pa.url().split("/play/")[1]!.split(/[?#]/)[0]!;
    for (const p of [pb, pc]) {
      await p.getByRole("button", { name: "Join" }).click();
      await expect(p).toHaveURL(new RegExp(sessionId));
    }
    for (const p of pages) await expect(p.locator('[data-tour="tank-yard"] canvas')).toBeVisible({ timeout: 30_000 });
    // Ada and Cy are Gold, Bo is Blue with a computer tank.
    await expect(pa.getByText("Two teams. First to 3 rounds.")).toBeVisible();
    await expect(pa.getByText("Gold team (you)")).toBeVisible();
    await expect(pb.getByText("Blue team (you)")).toBeVisible();
    for (const p of pages) await p.keyboard.down(" ");
    if (process.env.SHOTS_DIR) {
      await pa.waitForTimeout(4500);
      await pa.screenshot({ path: `${process.env.SHOTS_DIR}/tank-friends-ada.png` });
      await pb.screenshot({ path: `${process.env.SHOTS_DIR}/tank-friends-bo.png` });
    }
    await expect
      .poll(async () => (await admin.from("game_sessions").select("status").eq("id", sessionId).single()).data?.status, { timeout: 300_000, intervals: [2000] })
      .toBe("finished");
    const { data: v } = await admin.from("game_views").select("view").eq("session_id", sessionId).eq("user_id", ada.id).single();
    const view = v!.view as { rounds: { n: number; st: unknown[] }[]; wins: number[] };
    expect(view.rounds.map((r) => r.n)).toEqual(view.rounds.map((_, i) => i + 1));
    expect(view.rounds.every((r) => r.st.length === 3)).toBe(true);
    expect(Math.max(...view.wins) === 3 || view.rounds.length === 7).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await cleanup([ada.id, bo.id, cy.id]);
    await Promise.all(ctx.map((c) => c.close()));
  }
});
