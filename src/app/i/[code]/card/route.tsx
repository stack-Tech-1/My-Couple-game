import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { BrandMarkImage } from "@/lib/brandMark";
import { publicInvite } from "@/lib/invite/server";

export const dynamic = "force-dynamic";

const SEA = "#1d4a68";
const SEA_INK = "#295d80";
const PAPER = "#f6efe6";
const GOLD = "#ffd65c";

let fonts: Promise<{ name: string; data: Buffer; weight: 600 | 800; style: "normal" }[]> | null = null;
const loadFonts = () =>
  (fonts ??= Promise.all([
    readFile(join(process.cwd(), "assets/fonts/Fraunces-SemiBold.ttf")).then((data) => ({ name: "Fraunces", data, weight: 600 as const, style: "normal" as const })),
    readFile(join(process.cwd(), "assets/fonts/Manrope-SemiBold.ttf")).then((data) => ({ name: "Manrope", data, weight: 600 as const, style: "normal" as const })),
    readFile(join(process.cwd(), "assets/fonts/Manrope-ExtraBold.ttf")).then((data) => ({ name: "Manrope", data, weight: 800 as const, style: "normal" as const })),
  ]));

/** Oniko rings on ocean blue: the invite page's cloth. */
function Rings() {
  const step = 56;
  const rings: React.ReactNode[] = [];
  for (let y = 0; y < 12; y++)
    for (let x = 0; x < 23; x++) {
      const cx = x * step + (y % 2 ? step / 2 : 0);
      const cy = y * step;
      rings.push(<circle key={`${x}-${y}a`} cx={cx} cy={cy} r={18} fill="none" stroke={SEA_INK} strokeWidth={4} />, <circle key={`${x}-${y}b`} cx={cx} cy={cy} r={6} fill={SEA_INK} />);
    }
  return (
    <svg width="1200" height="630" viewBox="0 0 1200 630" style={{ position: "absolute", left: 0, top: 0 }}>
      {rings}
    </svg>
  );
}

/** The link preview for an invite (1200×630): the inviter's first name and what Amah is. */
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const invite = await publicInvite(code).catch(() => null);
  const name = invite && !invite.full ? invite.inviter.name : null;
  const sub = invite?.kind === "friends" ? "Whot, Ludo, Word Duel and a group chat for your people." : "Games, questions and a little place for the two of you.";
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: SEA, color: PAPER, fontFamily: "Manrope", fontWeight: 600 }}>
        <Rings />
        <div style={{ position: "absolute", left: 0, top: 0, width: 1200, height: 630, display: "flex", background: "radial-gradient(70% 60% at 100% 0%, rgba(242,183,5,.35), rgba(29,74,104,0) 70%)" }} />
        <div style={{ position: "absolute", left: 60, top: 60, right: 60, bottom: 60, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 56, borderRadius: 40, background: "rgba(16,42,60,.72)", border: "2px solid rgba(255,255,255,.22)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <BrandMarkImage size={64} />
            <span style={{ fontFamily: "Fraunces", fontSize: 44 }}>amah</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 26, fontWeight: 800, letterSpacing: 5, color: GOLD }}>{invite?.kind === "friends" ? "A FRIEND ROOM" : "AN INVITATION"}</span>
            <span style={{ fontFamily: "Fraunces", fontSize: name && name.length > 10 ? 84 : 100, lineHeight: 1, letterSpacing: -2, marginTop: 14 }}>{name ? `${name} saved you a seat.` : "Someone saved you a seat."}</span>
            <span style={{ fontSize: 32, marginTop: 20, color: "rgba(246,239,230,.88)" }}>{sub}</span>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts: await loadFonts(), headers: { "Cache-Control": "public, max-age=600" } },
  );
}
