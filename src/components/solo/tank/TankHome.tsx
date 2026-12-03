import Link from "next/link";
import { BackButton } from "@/design/BackButton";
import { LEVELS } from "@/lib/solo/games/tank";

/** Tank Clash's front gate: the yard, how it plays, and the three levels. Plus, with a free minute a day. */
export function TankHome({ locked, freeLeft, plusHref }: { /** No Plus: Steady and Boss say so, and Beginner is a one-minute taste. */ locked: boolean; /** Today's free minute is still there. */ freeLeft: boolean; plusHref: string | null }) {
  return (
    <div>
      <BackButton href="/solo" label="Solo" />
      <div className="mt-4 overflow-hidden rounded-[22px] border-4 border-[#1d1512] bg-[#12344a]">
        {/* eslint-disable-next-line @next/next/no-img-element -- a fixed painted picture, already sized */}
        <img src="/games/tank/hero.webp" alt="Painted tanks facing off between shipping containers in a port yard" width={960} height={640} className="h-auto w-full" />
        <div className="px-4 pb-4 pt-3 text-[#f3efe3]">
          <h1 className="display text-[2.2rem] leading-none">Tank Clash</h1>
          <p className="mt-1.5 text-[0.95rem] text-[#cfe0ea]">Apapa yard is closed for the night. You&apos;re inside, with three computer tanks. Shells bounce off the containers. Three hits and you&apos;re out. Last tank rolling wins.</p>
        </div>
      </div>

      <ul aria-label="Levels" className="mt-5 flex flex-col gap-2.5">
        {LEVELS.map((l) => (
          <li key={l.id}>
            <Link prefetch={false} href={`/solo/tank-clash?mode=${l.id}`} className="glass flex items-center justify-between rounded-[18px] px-5 py-4">
              <span>
                <span className="block text-[1.1rem] font-extrabold">{l.name}</span>
                <span className="text-[0.85rem] text-muted">{l.about}</span>
              </span>
              {locked && l.id === "easy" ? (
                <span className="rounded-full border border-fg px-2.5 py-1 text-[0.75rem] font-bold">{freeLeft ? "1 minute free" : "Back at midnight"}</span>
              ) : locked ? (
                <span className="rounded-full bg-fg px-2.5 py-1 text-[0.75rem] font-bold text-bg">Plus</span>
              ) : (
                <span aria-hidden className="text-[1.3rem]">→</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
      {locked && plusHref ? (
        <p className="mt-3 text-[0.9rem]">
          Beginner is free for one minute a day. Full rounds at every level come with Amah Plus.{" "}
          <Link prefetch={false} href={plusHref} className="font-semibold underline underline-offset-4">
            See Plus
          </Link>
        </p>
      ) : null}

      <section aria-labelledby="tank-how" className="mt-8">
        <h2 id="tank-how" className="display text-[1.4rem]">How it plays</h2>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-[0.95rem]">
          <li>Drag the left pad to drive. Your turret turns to the nearest tank it can see.</li>
          <li>Tap the right pad to fire, or drag it to aim yourself: the dotted line shows every bounce. Let go to fire.</li>
          <li>Shells bounce off containers twice. Your own never hurt you.</li>
          <li>Red and white barriers break after two hits and open a short cut. Crates break in one and leave something behind. Oil slows you down.</li>
          <li>Pick up a spanner (one armour back), a bolt (speed), shells (three at once) or a shield.</li>
          <li>On a computer: arrow keys to drive, space to fire.</li>
        </ul>
      </section>
    </div>
  );
}
