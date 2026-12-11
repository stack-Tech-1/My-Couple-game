import sharp from "sharp";
import { expect, test } from "@playwright/test";
import { admin, cleanup, clientAs, makeUser, pairedRoom, signInPath } from "./helpers";

/** Profile photos: add, crop, seen by your partner only, removed by you or an admin, never writable or readable by strangers. */

const photo = () =>
  sharp({ create: { width: 900, height: 600, channels: 3, background: "#d0884a" } })
    .composite([{ input: Buffer.from(`<svg width="900" height="600"><circle cx="450" cy="300" r="180" fill="#5b1a2b"/></svg>`) }])
    .jpeg()
    .withExif({ IFD0: { Copyright: "SECRET-EXIF" } })
    .toBuffer();

test("profile photo: add, partner sees it, strangers can't, remove", async ({ browser }) => {
  test.setTimeout(240_000);
  const { a, b, roomId } = await pairedRoom(["Ada", "Bo"]);
  const eve = await makeUser("eve");
  const ctxA = await browser.newContext({ viewport: { width: 400, height: 860 } });
  const ctxB = await browser.newContext({ viewport: { width: 400, height: 860 } });
  const pa = await ctxA.newPage();
  const pb = await ctxB.newPage();
  const errors: string[] = [];
  for (const p of [pa, pb]) p.on("pageerror", (e) => errors.push(e.message));
  const shots = process.env.SHOTS_DIR ?? "test-results/photo-shots";
  try {
    // Ada adds a photo from Settings.
    await pa.goto(await signInPath(a.email, `/room/${roomId}/settings`));
    await pa.getByRole("button", { name: "Edit" }).click();
    await pa.getByLabel("Choose a photo").setInputFiles({ name: "me.jpg", mimeType: "image/jpeg", buffer: await photo() });
    const crop = pa.getByRole("dialog", { name: "Move and zoom" });
    await expect(crop).toBeVisible();
    await crop.getByRole("slider").fill("1.6");
    await pa.screenshot({ path: `${shots}/1-crop.png` });
    await crop.getByRole("button", { name: "Use this photo" }).click();
    await expect(pa.getByText("Photo saved. Everyone in your rooms sees it now.")).toBeVisible();

    const { data: prof } = await admin.from("profiles").select("photo_path").eq("id", a.id).single();
    const path = prof!.photo_path as string;
    expect(path).toMatch(new RegExp(`^${a.id}/[0-9a-f-]{36}\\.jpg$`));
    // What's stored is a clean, small square JPEG: no metadata.
    const { data: file } = await admin.storage.from("avatars").download(path);
    const bytes = Buffer.from(await file!.arrayBuffer());
    expect(bytes.includes("SECRET-EXIF")).toBe(false);
    const meta = await sharp(bytes).metadata();
    expect([meta.format, meta.width, meta.height, meta.exif]).toEqual(["jpeg", 384, 384, undefined]);

    // Ada's own header shows it; Bo sees it too.
    await pa.goto(`/room/${roomId}`);
    await expect(pa.getByRole("button", { name: "Your card" }).locator("img")).toHaveAttribute("src", /\/avatars\//);
    await pb.goto(await signInPath(b.email, `/room/${roomId}`));
    const adaFace = pb.getByRole("button", { name: "About Ada" }).locator("img");
    await expect(adaFace).toHaveAttribute("src", /\/avatars\//);
    await expect.poll(() => adaFace.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(384);
    await pb.screenshot({ path: `${shots}/2-partner-sees.png` });

    // Eve, a stranger, can't read it, can't upload into the folder, and can't point her profile at it.
    const ce = await clientAs(eve.email);
    expect((await ce.storage.from("avatars").createSignedUrl(path, 60)).error).not.toBeNull();
    expect((await ce.storage.from("avatars").download(path)).error).not.toBeNull();
    expect((await ce.storage.from("avatars").upload(`${eve.id}/x.jpg`, await photo(), { contentType: "image/jpeg" })).error).not.toBeNull();
    expect((await ce.from("profiles").update({ photo_path: path }).eq("id", eve.id)).error).not.toBeNull();

    // The upload door refuses a script dressed as a photo.
    const fake = await pa.evaluate(async () => {
      const form = new FormData();
      form.set("kind", "avatar");
      form.set("file", new Blob([`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`], { type: "image/jpeg" }), "me.jpg");
      const res = await fetch("/api/upload", { method: "POST", body: form });
      return res.status;
    });
    expect(fake).toBe(415);

    // Changing it replaces the file; the old one is deleted.
    await pa.goto(`/room/${roomId}/settings`);
    await pa.getByRole("button", { name: "Edit" }).click();
    await pa.getByLabel("Choose a photo").setInputFiles({ name: "me2.jpg", mimeType: "image/jpeg", buffer: await photo() });
    await pa.getByRole("dialog", { name: "Move and zoom" }).getByRole("button", { name: "Use this photo" }).click();
    await expect(pa.getByText("Photo saved. Everyone in your rooms sees it now.")).toBeVisible();
    await expect.poll(async () => (await admin.storage.from("avatars").list(a.id)).data?.length).toBe(1);
    const { data: prof2 } = await admin.from("profiles").select("photo_path").eq("id", a.id).single();
    expect(prof2!.photo_path).not.toBe(path);

    // Ada removes it: her mark is back and the file is gone.
    await pa.goto(`/room/${roomId}/settings`);
    await pa.getByRole("button", { name: "Edit" }).click();
    await pa.getByRole("button", { name: "Remove photo" }).click();
    await expect(pa.getByText("Photo removed. Your mark is back.")).toBeVisible();
    await expect.poll(async () => (await admin.from("profiles").select("photo_path").eq("id", a.id).single()).data?.photo_path).toBeNull();
    await expect.poll(async () => (await admin.storage.from("avatars").list(a.id)).data?.length).toBe(0);

    // An admin can take a photo down too.
    if (await pa.getByRole("button", { name: "Edit" }).isVisible()) await pa.getByRole("button", { name: "Edit" }).click();
    await pa.getByLabel("Choose a photo").setInputFiles({ name: "me3.jpg", mimeType: "image/jpeg", buffer: await photo() });
    await pa.getByRole("dialog", { name: "Move and zoom" }).getByRole("button", { name: "Use this photo" }).click();
    await expect.poll(async () => (await admin.from("profiles").select("photo_path").eq("id", a.id).single()).data?.photo_path).not.toBeNull();
    await admin.from("app_admins").insert({ user_id: b.id });
    await pb.goto(`/admin/users?email=${encodeURIComponent(a.email)}`);
    await pb.screenshot({ path: `${shots}/3-admin.png`, fullPage: true });
    await pb.getByRole("button", { name: "Remove photo" }).click();
    await expect(pb.getByText("Ada's photo removed.")).toBeVisible();
    await expect.poll(async () => (await admin.from("profiles").select("photo_path").eq("id", a.id).single()).data?.photo_path).toBeNull();
    await expect.poll(async () => (await admin.storage.from("avatars").list(a.id)).data?.length).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await admin.from("app_admins").delete().eq("user_id", b.id);
    for (const id of [a.id, b.id]) {
      const { data } = await admin.storage.from("avatars").list(id);
      if (data?.length) await admin.storage.from("avatars").remove(data.map((f) => `${id}/${f.name}`));
    }
    await cleanup([a.id, b.id, eve.id]);
    await Promise.all([ctxA.close(), ctxB.close()]);
  }
});

test("deleting an account deletes its photo", async ({ browser }) => {
  const { a, b, roomId } = await pairedRoom(["Ada", "Bo"]);
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  try {
    await p.goto(await signInPath(a.email, `/room/${roomId}/settings`));
    await p.getByRole("button", { name: "Edit" }).click();
    await p.getByLabel("Choose a photo").setInputFiles({ name: "me.jpg", mimeType: "image/jpeg", buffer: await photo() });
    await p.getByRole("dialog", { name: "Move and zoom" }).getByRole("button", { name: "Use this photo" }).click();
    await expect.poll(async () => (await admin.storage.from("avatars").list(a.id)).data?.length).toBe(1);
    await p.goto(`/room/${roomId}/settings`);
    await p.getByRole("button", { name: "Delete my account" }).click();
    await p.getByLabel('Type "delete" to confirm').fill("delete");
    await p.getByRole("button", { name: "Delete forever" }).click();
    await expect(p).toHaveURL(/\/\?deleted=1/);
    await expect.poll(async () => (await admin.storage.from("avatars").list(a.id)).data?.length, { timeout: 30_000 }).toBe(0);
  } finally {
    await cleanup([a.id, b.id]);
    await ctx.close();
  }
});
