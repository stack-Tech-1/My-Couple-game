import { expect, test } from "@playwright/test";
import { cleanup, onboardedUser, signInPath } from "./helpers";

/** The live co-op lag test: two phones see each other, measure round trips, and the heavy block needs both. */
test("co-op lag test: two players connect and push the block together", async ({ browser }) => {
  const a = await onboardedUser("Ada");
  const b = await onboardedUser("Bo", "moon");
  const room = Array.from({ length: 4 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ"[Math.floor(Math.random() * 24)]).join("");
  const ctxA = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  const ctxB = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  const pa = await ctxA.newPage();
  const pb = await ctxB.newPage();
  const errors: string[] = [];
  for (const p of [pa, pb]) p.on("pageerror", (e) => errors.push(e.message));

  try {
    await pa.goto(await signInPath(a.email, `/lab/coop?r=${room}`));
    await expect(pa.getByText("Connected")).toBeVisible();
    await pb.goto(await signInPath(b.email, `/lab/coop?r=${room}`));
    await expect(pb.getByText("Connected")).toBeVisible();

    // Each sees the other, with a measured round trip.
    await expect(pa.getByRole("cell", { name: "Bo" })).toBeVisible();
    await expect(pb.getByRole("cell", { name: "Ada" })).toBeVisible();
    await expect(pa.getByRole("cell", { name: /^\d+ ms$/ }).first()).toBeVisible({ timeout: 15_000 });
    await expect(pa.getByText("2 (you run the block)")).toBeVisible();

    const canvasA = pa.getByRole("img", { name: "Test level" });
    const canvasB = pb.getByRole("img", { name: "Test level" });
    const blockAt = async () => Number(await canvasA.getAttribute("data-block"));

    // Ada alone can't shift it.
    await pa.keyboard.down("ArrowRight");
    await pa.waitForTimeout(2500);
    expect(await blockAt()).toBe(560);

    // With Bo pushing too, it slides, and Bo's phone sees it move.
    await pb.keyboard.down("ArrowRight");
    await expect.poll(blockAt, { timeout: 15_000 }).toBeGreaterThan(620);
    await expect.poll(async () => Number(await canvasB.getAttribute("data-block")), { timeout: 10_000 }).toBeGreaterThan(600);
    await pa.keyboard.up("ArrowRight");
    await pb.keyboard.up("ArrowRight");

    await pa.screenshot({ path: `${process.env.SHOTS_DIR ?? "test-results"}/lab-coop-a.png` });
    await pb.screenshot({ path: `${process.env.SHOTS_DIR ?? "test-results"}/lab-coop-b.png` });
    expect(errors).toEqual([]);
  } finally {
    await ctxA.close();
    await ctxB.close();
    await cleanup([a.id, b.id]);
  }
});
