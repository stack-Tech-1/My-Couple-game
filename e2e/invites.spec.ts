import { expect, test, type Page } from "@playwright/test";
import { admin, cleanup, loadEnv, onboardedUser, signInPath } from "./helpers";

/**
 * Getting their person in: the invite page before sign-in (with the inviter's name), the opened
 * count, straight into the room after signing in, a dare riding on the invite, and the reminders.
 */
const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

test.describe("invites", () => {
  test.describe.configure({ mode: "serial", timeout: 480_000 });
  const made: string[] = [];
  test.afterAll(async () => cleanup(made));

  test("their person sees who invited them, signs in and lands in the room", async ({ page, browser }) => {
    const ada = await onboardedUser("Ada");
    const tunde = await onboardedUser("Tunde");
    made.push(ada.id, tunde.id);
    const { data: room, error } = await ada.c.rpc("create_room", { room_name: "Our room" });
    expect(error).toBeNull();
    const code = room.invite_code as string;

    // Signed out: /join/CODE goes to the invite page, with Ada's name and the games waiting.
    await page.goto(`/join/${code}`);
    await expect(page).toHaveURL(new RegExp(`/i/${code}$`));
    await expect(page.getByRole("heading", { name: "Ada saved you a seat." })).toBeVisible();
    await expect(page.getByText("Waiting for you")).toBeVisible();
    await expect(page.getByRole("button", { name: /Email me a link/ })).toBeVisible();
    await shot(page, "invite-page");

    // The link preview names Ada, and its picture renders.
    const og = await page.locator('meta[property="og:title"]').getAttribute("content");
    expect(og).toBe("Ada saved you a seat on Amah");
    const card = await page.request.get(`/i/${code}/card`);
    expect(card.status()).toBe(200);
    expect(card.headers()["content-type"]).toContain("image/png");
    if (SHOTS) {
      const fs = await import("node:fs/promises");
      await fs.writeFile(`${SHOTS}/link-preview.png`, await card.body());
    }

    // Opening the page counted (once), without saying who.
    await expect.poll(async () => (await admin.from("rooms").select("invite_open_count, invite_opened_at").eq("id", room.id).single()).data?.invite_open_count).toBe(1);
    await page.reload();
    await page.waitForTimeout(800);
    expect((await admin.from("rooms").select("invite_open_count").eq("id", room.id).single()).data?.invite_open_count).toBe(1);

    // Ada's room card now says the invite was opened.
    const adaCtx = await browser.newContext();
    const adaPage = await adaCtx.newPage();
    await adaPage.goto(await signInPath(ada.email, `/room/${room.id}`));
    await expect(adaPage.getByRole("heading", { name: /Your invite was opened/ })).toBeVisible();
    await expect(adaPage.getByRole("link", { name: "Send on WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=/);
    await adaPage.getByRole("radio", { name: "Cheeky" }).click();
    await expect(adaPage.getByLabel("Your message")).toHaveValue(new RegExp(`I bet I know you better than you know me\\. Prove me wrong: .*/join/${code}$`));
    await adaPage.locator("#invite-h").scrollIntoViewIfNeeded();
    await shot(adaPage, "room-card-opened");

    // Tunde signs in from the invite (as the email link would bring him) and is seated straight away.
    await page.goto(await signInPath(tunde.email, `/join/${code}?go=1`), { waitUntil: "commit" }).catch(() => {});
    await expect(page).toHaveURL(new RegExp(`/room/${room.id}`), { timeout: 180_000 });
    const { count } = await admin.from("room_members").select("user_id", { count: "exact", head: true }).eq("room_id", room.id);
    expect(count).toBe(2);
    await adaCtx.close();
  });

  test("a dare rides on the invite and shows the score", async ({ page }) => {
    const ada = await onboardedUser("Adaeze");
    made.push(ada.id);
    const { data: room } = await ada.c.rpc("create_room", { room_name: "Ada and me" });
    const token = `dare_${Date.now()}`;
    const { error } = await admin.from("solo_challenges").insert({ token, from_user: ada.id, game_id: "blend-am", target: 1240 });
    expect(error).toBeNull();
    await page.goto(`/join/${room.invite_code}?dare=${token}`);
    await expect(page).toHaveURL(new RegExp(`/i/${room.invite_code}\\?dare=${token}$`));
    await expect(page.getByText(/Adaeze scored .* in Blend Am\./)).toBeVisible();
    await expect(page.getByText("Ada and me")).toBeVisible();
    await shot(page, "invite-dare");
  });

  test("someone waiting gets each reminder once, and none after their person joins", async ({ request }) => {
    const env = loadEnv();
    const ada = await onboardedUser("Amaka");
    made.push(ada.id);
    const { data: room } = await ada.c.rpc("create_room", { room_name: "Our room" });
    const at = Date.parse("2026-12-08T13:00:00Z"); // 2pm in Lagos
    const cron = (t: number) => request.get(`/api/cron/hourly?at=${new Date(t).toISOString()}`, { headers: { authorization: `Bearer ${env.CRON_SECRET}` } });
    const steps = async () => ((await admin.from("invite_reminders").select("step").eq("room_id", room.id)).data ?? []).map((r) => r.step).sort();

    await admin.from("rooms").update({ created_at: new Date(at - 1.5 * 864e5).toISOString() }).eq("id", room.id);
    expect((await cron(at)).status()).toBe(200);
    expect(await steps()).toEqual(["day1"]);
    await cron(at);
    expect(await steps()).toEqual(["day1"]);

    await admin.from("rooms").update({ created_at: new Date(at - 3.5 * 864e5).toISOString() }).eq("id", room.id);
    await cron(at);
    expect(await steps()).toEqual(["day1", "day3"]);

    // Late at night: nothing.
    await admin.from("rooms").update({ created_at: new Date(at - 7.5 * 864e5).toISOString() }).eq("id", room.id);
    await cron(Date.parse("2026-12-08T22:30:00Z"));
    expect(await steps()).toEqual(["day1", "day3"]);

    // Their person joins: no day 7.
    const tunde = await onboardedUser("Tobi");
    made.push(tunde.id);
    await tunde.c.rpc("join_room", { code: room.invite_code });
    await cron(at);
    expect(await steps()).toEqual(["day1", "day3"]);
  });
});



