import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { cleanPhoto, cleanSticker, sniffAudio, sniffImage } from "./clean";

const script = new TextEncoder().encode("<script>fetch('https://evil.example')</script><?php system($_GET['x']); ?>");
const red = (w = 40, h = 30) => sharp({ create: { width: w, height: h, channels: 3, background: "#c02020" } });

describe("uploaded pictures", () => {
  it("refuses things that aren't pictures, whatever they claim", async () => {
    expect(sniffImage(script)).toBeNull();
    expect(await cleanPhoto(script, 1600)).toBeNull();
    expect(await cleanSticker(script)).toBeNull();
    const svg = new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`);
    expect(await cleanPhoto(svg, 1600)).toBeNull();
    // A script wearing a PNG's first bytes.
    expect(await cleanPhoto(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), script]), 1600)).toBeNull();
  });

  it("draws a real photo again, dropping anything hidden in it", async () => {
    const real = await red().jpeg().withExif({ IFD0: { Copyright: "SECRET-EXIF" } }).toBuffer();
    const trick = Buffer.concat([real, Buffer.from(script)]);
    expect(trick.includes("SECRET-EXIF")).toBe(true);
    const out = (await cleanPhoto(trick, 1600))!;
    expect(sniffImage(out)).toBe("jpeg");
    expect(out.includes("script")).toBe(false);
    expect(out.includes("SECRET-EXIF")).toBe(false);
  });

  it("shrinks big photos and refuses absurd ones", async () => {
    const out = (await cleanPhoto(await red(2400, 1200).png().toBuffer(), 1600))!;
    expect((await sharp(out).metadata()).width).toBe(1600);
    expect(await cleanPhoto(await red(9000, 9000).png().toBuffer(), 1600)).toBeNull();
  });

  it("keeps moving stickers moving", async () => {
    const frames = await Promise.all(["#c02020", "#20c020", "#2020c0"].map((background) => sharp({ create: { width: 60, height: 60, channels: 4, background } }).png().toBuffer()));
    const gif = await sharp(frames, { join: { animated: true } }).gif().toBuffer();
    const out = (await cleanSticker(gif))!;
    expect(out.animated).toBe(true);
    expect((await sharp(out.data).metadata()).pages).toBe(3);
    expect(sniffImage(out.data)).toBe("webp");
    expect((await cleanSticker(await red().png().toBuffer()))!.animated).toBe(false);
  });

  it("knows recordings by their bytes", () => {
    const pad = (b: number[]) => new Uint8Array([...b, ...Array(20).fill(0)]);
    expect(sniffAudio(pad([0x1a, 0x45, 0xdf, 0xa3]))).toBe("audio/webm");
    expect(sniffAudio(pad([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70]))).toBe("audio/mp4");
    expect(sniffAudio(pad([0x4f, 0x67, 0x67, 0x53]))).toBe("audio/ogg");
    expect(sniffAudio(pad([0xff, 0xf1]))).toBe("audio/aac");
    expect(sniffAudio(pad([0xff, 0xfb]))).toBe("audio/mpeg");
    expect(sniffAudio(pad([0xff, 0xd8, 0xff]))).toBeNull();
    expect(sniffAudio(script)).toBeNull();
  });
});
