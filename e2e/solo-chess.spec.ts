import { expect, test } from "@playwright/test";
import { cleanup, onboardedUser, signInPath } from "./helpers";

test("solo chess: Beginner is free, Steady and Boss ask for Plus, and the bot answers", async ({ browser }) => {
  const free = await onboardedUser("Ada", "fig", { plus: false });
  const plus = await onboardedUser("Bo");
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const p = await ctx.newPage();
    await p.goto(await signInPath(free.email, "/solo"));
    await expect(p.getByRole("link", { name: /Chess/ }).first()).toBeVisible();
    await p.goto("/solo/bot-chess");
    await expect(p.getByRole("radio", { name: /Steady.*Plus/s })).toBeVisible();
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/chess-levels.png" });
    await p.getByRole("radio", { name: /Boss/ }).click();
    await expect(p.getByText("The rest of Chess comes with Amah Plus")).toBeVisible();
    await p.goto("/solo/bot-chess");
    await p.getByRole("radio", { name: /Beginner/ }).click();
    await expect(p.getByText("Your move.")).toBeVisible();

    const q = await ctx2.newPage();
    const cdp = await ctx2.newCDPSession(q);
    await q.goto(await signInPath(plus.email, "/solo"));
    await q.goto("/solo/bot-chess");
    // A slower phone.
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await q.getByRole("radio", { name: /Boss/ }).click();
    const list = q.locator("ol li");
    for (let i = 0; i < 3; i++) {
      await expect(q.getByText(/Your move\.|Check!/)).toBeVisible();
      const before = await list.count();
      // Any movable piece, then any square it can reach.
      const moved = await q.evaluate(async () => {
        const buttons = [...document.querySelectorAll<HTMLButtonElement>("button[aria-label]")].filter((b) => /^[a-h][1-8], (white|black) /.test(b.getAttribute("aria-label")!));
        for (const b of buttons) {
          b.click();
          await new Promise((r) => setTimeout(r, 120));
          const target = [...document.querySelectorAll<HTMLButtonElement>("button[aria-label]")].find((x) => /, move here$/.test(x.getAttribute("aria-label")!));
          if (target) {
            target.click();
            return true;
          }
        }
        return buttons.length ? buttons.slice(0, 3).map((x) => x.getAttribute("aria-label")).join("|") : false;
      });
      console.log("moved", moved, before);
      if (moved !== true) break;
      await q.waitForTimeout(400);
      const t = Date.now();
      await expect(q.getByText(/Your move\.|Check!/)).toBeVisible();
      console.log("bot took", Date.now() - t);
    }
    if (process.env.SHOTS) await q.screenshot({ path: process.env.SHOTS + "/chess-boss.png" });
  } finally {
    await ctx.close();
    await ctx2.close();
    await cleanup([free.id, plus.id]);
  }
});
