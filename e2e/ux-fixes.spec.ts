import { expect, test, type Page } from "@playwright/test";
import { admin, cleanup, pairedRoom, signInPath } from "./helpers";

/** Small-phone layout checks from the UX review: nothing wider than the screen, top bars on one line. */
const PHONE = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true };
const fitsWidth = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("small phones: pages fit the screen and top bars stay on one line", async ({ browser }) => {
  const ctx = await browser.newContext(PHONE);
  const p = await ctx.newPage();
  const free = await pairedRoom(["Ada", "Bo"], { plus: false });
  const plus = await pairedRoom(["Cy", "Di"]);
  try {
    await p.goto("/");
    const start = p.getByRole("link", { name: "Start a room" });
    expect((await start.boundingBox())!.height).toBeLessThan(48);
    expect(await fitsWidth(p)).toBe(true);

    await p.goto("/pricing");
    expect(await fitsWidth(p)).toBe(true);
    await expect(p.getByText("Us two", { exact: true }).first()).toBeVisible();

    // A Plus game's page for a free couple.
    await p.goto(await signInPath(free.a.email, `/room/${free.roomId}/games/stickers`));
    await expect(p.getByRole("heading", { name: "Stickers is on Amah Plus" })).toBeVisible();
    expect(await fitsWidth(p)).toBe(true);
    await p.goto(`/room/${free.roomId}/games`);
    expect(await fitsWidth(p)).toBe(true);
    await p.goto("/solo");
    expect(await fitsWidth(p)).toBe(true);
    expect((await p.getByRole("link", { name: /Your room/ }).boundingBox())!.height).toBeLessThan(48);

    // A Plus couple's room: the name isn't squeezed by the Plus badge.
    await admin.from("rooms").update({ name: "The Den" }).eq("id", plus.roomId);
    await ctx.clearCookies();
    await p.goto(await signInPath(plus.a.email, `/room/${plus.roomId}`));
    const name = p.getByRole("banner").getByText("The Den", { exact: true });
    await expect(name).toBeVisible();
    expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  } finally {
    await cleanup([free.a.id, free.b.id, plus.a.id, plus.b.id]);
    await ctx.close();
  }
});
