import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { admin, cleanup, clientAs, friendRoom, onboardedUser, signInPath } from "./helpers";

/**
 * Stickers in a three-person friend room: secret picks, the one-by-one reveal, laughs, Next
 * question held back until the pile has sat a few seconds, and someone sitting a question out.
 * Two of Amah's own pictures stand in as starter stickers and are removed afterwards; admins can
 * add, edit and switch off the questions.
 */
test("stickers: three friends react to questions with stickers", async ({ browser }) => {
  test.setTimeout(300_000);
  const ada = await onboardedUser("Ada", "fig", { plus: true });
  const bo = await onboardedUser("Bo", "moon", { plus: true });
  const cy = await onboardedUser("Cy", "wave", { plus: true });
  const crew = await friendRoom({ c: await clientAs(ada.email) }, [bo, cy]);
  const tag = Date.now();
  const files = [`starter/e2e-${tag}-a.webp`, `starter/e2e-${tag}-b.webp`];
  const art = ["award-snail.webp", "crown.webp"].map((f) => fs.readFileSync(path.join(process.cwd(), "public/together", f)));
  const ids: string[] = [];
  const ctx = await Promise.all([0, 1, 2].map(() => browser.newContext({ viewport: { width: 420, height: 900 } })));
  const pages = (await Promise.all(ctx.map((c) => c.newPage()))) as [Page, Page, Page];
  const [pa, pb, pc] = pages;
  const errors: string[] = [];
  const shot = (p: Page, name: string) => p.screenshot({ path: `test-results/stickers-shots/${name}.png` });
  for (const p of pages) p.on("pageerror", (e) => errors.push(e.message));

  try {
    for (const [i, f] of files.entries()) {
      const { error } = await admin.storage.from("stickers").upload(f, art[i]!, { contentType: "image/webp", upsert: true });
      expect(error).toBeNull();
      const { data } = await admin.from("stickers").insert({ room_id: null, path: f, animated: false }).select("id").single();
      ids.push(data!.id as string);
    }

    await pa.goto(await signInPath(ada.email, `/room/${crew.id}`));
    await pb.goto(await signInPath(bo.email, `/room/${crew.id}`));
    await pc.goto(await signInPath(cy.email, `/room/${crew.id}`));

    await pa.goto(`/room/${crew.id}/games/stickers`);
    await pa.getByRole("checkbox", { name: "Bo" }).click();
    await pa.getByRole("checkbox", { name: "Cy" }).click();
    await pa.getByRole("button", { name: "Invite 2 friends" }).click();
    await expect(pa).toHaveURL(/\/play\//, { timeout: 120_000 });
    const sessionId = pa.url().split("/play/")[1]!;
    for (const p of [pb, pc]) {
      await p.getByRole("button", { name: "Join" }).click();
      await expect(p).toHaveURL(new RegExp(sessionId));
    }

    // Question 1: everyone picks; nobody sees anyone else's pick before the reveal.
    for (const p of pages) await expect(p.getByText("Question 1 of 10")).toBeVisible();
    const sticker = (p: Page, n: number) => p.getByRole("tabpanel").getByRole("button", { name: `Send sticker ${n}`, exact: true });
    await pa.waitForTimeout(1500);
    await shot(pa, "1-pick");
    await sticker(pb, 1).click();
    await expect(pa.getByRole("listitem").filter({ hasText: "Bo" }).getByText("Picked")).toBeVisible();
    await expect(pa.getByText("Picked. You can change it")).toHaveCount(0);
    await expect(pb.getByText("Picked. You can change it")).toBeVisible();
    await shot(pa, "2-bo-picked-ada-view");
    // What Ada's phone is sent: Bo has picked, but not what.
    const { data: mid } = await admin.from("game_views").select("view").eq("session_id", sessionId).eq("user_id", ada.id).single();
    expect(JSON.stringify(mid!.view)).toContain(bo.id);
    for (const f of files) expect(JSON.stringify(mid!.view)).not.toContain(f);
    await sticker(pa, 2).click();
    await sticker(pc, 1).click();

    // The reveal: one by one, then the pile with laughs and Share; Next waits a few seconds.
    await expect(pa.getByText("2 of 3 dropped")).toBeVisible({ timeout: 10_000 });
    await shot(pa, "3-reveal");
    await expect(pa.getByText("Tap the one that got you", { exact: true })).toBeVisible({ timeout: 15_000 });
    const pileShown = Date.now();
    await expect(pa.getByRole("button", { name: "Share the pile" })).toBeVisible();
    await expect(pa.getByRole("button", { name: "Next question" })).toHaveCount(0);
    await shot(pa, "4-pile-before-next");
    await pa.getByRole("button", { name: /^Bo: 0 laughs/ }).click();
    await expect(pc.getByRole("button", { name: /^Bo: 1 laugh$/ })).toBeVisible();
    await expect(pb.getByRole("button", { name: "Next question" })).toBeVisible({ timeout: 10_000 });
    await expect(pa.getByRole("button", { name: "Next question" })).toBeVisible();
    await shot(pa, "5-pile-next-shown");
    expect(Date.now() - pileShown).toBeGreaterThan(3_000);
    await pb.getByRole("button", { name: "Next question" }).click();

    // Question 2: only Ada picks; when the time runs out, Bo and Cy sit it out.
    for (const p of pages) await expect(p.getByText("Question 2 of 10")).toBeVisible();
    await sticker(pa, 1).click();
    await expect(pb.getByText("Sat out").first()).toBeVisible({ timeout: 45_000 });
    await expect(pb.getByText("1 of 1 dropped")).toBeVisible();
    await shot(pb, "6-sat-out");

    const { data: s } = await admin.from("game_sessions").select("game_id, players, status").eq("id", sessionId).single();
    expect(s).toMatchObject({ game_id: "stickers", status: "active" });
    expect(s!.players).toHaveLength(3);
    expect(errors).toEqual([]);
  } finally {
    if (ids.length) await admin.from("stickers").delete().in("id", ids);
    await admin.storage.from("stickers").remove(files);
    await cleanup([ada.id, bo.id, cy.id]);
  }
});

test("stickers: admins add, edit and switch off questions", async ({ browser }) => {
  test.setTimeout(180_000);
  const boss = await onboardedUser("Boss");
  await admin.from("app_admins").insert({ user_id: boss.id });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const mine = `When the e2e test passes ${Date.now()}`;
  try {
    await page.goto(await signInPath(boss.email, "/admin/content?kind=sticker_question"));
    await expect(page.getByRole("heading", { name: "Stickers questions" })).toBeVisible();

    // Add one for friend groups only.
    await page.getByRole("textbox", { name: "Question", exact: true }).first().fill(mine);
    await page.getByLabel("For").first().selectOption("friends");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText(`Friends: ${mine}`)).toBeVisible();
    await page.screenshot({ path: "test-results/stickers-shots/7-admin-questions.png" });

    // Edit it in place.
    await page.getByRole("button", { name: `Edit: Friends: ${mine}` }).click();
    await page.screenshot({ path: "test-results/stickers-shots/8-admin-edit.png" });
    await page.getByRole("textbox", { name: "Question", exact: true }).nth(1).fill(`${mine}, again`);
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(`Friends: ${mine}, again`)).toBeVisible();
    const { data: rows } = await admin.from("content_items").select("id, body").eq("kind", "sticker_question");
    const row = (rows ?? []).find((r) => (r.body as { text: string }).text === `${mine}, again`);
    expect(row).toBeTruthy();

    // Editing a built-in switches it off and adds the edited copy.
    const builtIn = "Couples: When your person says “we need to talk”";
    await page.getByRole("button", { name: `Edit: ${builtIn}` }).click();
    await page.getByRole("textbox", { name: "Question", exact: true }).nth(1).fill("When your person says “we should talk later”");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Couples: When your person says “we should talk later”")).toBeVisible();
    await expect(page.getByRole("button", { name: `Show: ${builtIn}` })).toBeVisible();

    // Remove our addition.
    await page.getByRole("button", { name: `Remove: Friends: ${mine}, again` }).click();
    await expect(page.getByRole("button", { name: `Show: Friends: ${mine}, again` })).toBeVisible();
  } finally {
    const { data: rows } = await admin.from("content_items").select("id, body").eq("kind", "sticker_question");
    const ours = (rows ?? []).filter((r) => /e2e test passes|we should talk later/.test((r.body as { text: string }).text)).map((r) => r.id as string);
    if (ours.length) await admin.from("content_items").delete().in("id", ours);
    await admin.from("content_hidden").delete().eq("kind", "sticker_question").eq("created_by", boss.id);
    await cleanup([boss.id]);
  }
});
