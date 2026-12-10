"use client";
/* eslint-disable @next/next/no-img-element -- dev-only mockup of the sticker reaction game, not shipped */
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Avatar } from "@/design/Avatar";
import { AdireFill } from "@/design/adire";

/** Example people and stand-in sticker art (Amah's own drawings). Nothing here talks to a real room. */
type P = { name: string; motif: string; hue: number };
const PEOPLE: P[] = [
  { name: "Ada", motif: "fig", hue: 352 },
  { name: "Tolu", motif: "bloom", hue: 140 },
  { name: "Bisi", motif: "moon", hue: 200 },
  { name: "Femi", motif: "comet", hue: 32 },
  { name: "Kemi", motif: "wave", hue: 280 },
];
const PICKS = ["/together/award-snail.webp", "/together/heartbeat.webp", "/together/crown.webp", "/together/link-up.webp", "/together/forfeit.webp"];
const TRAY = ["/together/award-snail.webp", "/together/heartbeat.webp", "/together/crown.webp", "/together/link-up.webp", "/together/forfeit.webp", "/together/night.webp", "/together/trophy.webp", "/together/free.webp"];
const TILT = [-9, 7, -4, 11, -13];
const SPOT = [
  { x: -92, y: 70 },
  { x: 2, y: 52 },
  { x: 94, y: 74 },
  { x: -44, y: 128 },
  { x: 52, y: 134 },
];
const QUESTION = "When someone says “I’m five minutes away” and they haven’t left the house";
const INDIGO = "#1f2559";

function Seat({ p, state, active }: { p: P; state: "picked" | "picking" | "dropped" | null; active?: boolean }) {
  return (
    <div className="flex w-[62px] flex-col items-center gap-1">
      <div className={active ? "rounded-full ring-[3px] ring-[#f2c14e] ring-offset-2 ring-offset-[#1f2559]" : ""}>
        <Avatar name={p.name} motif={p.motif} hue={p.hue} size={44} />
      </div>
      <span className="text-[0.78rem] font-semibold text-white">{p.name}</span>
      <span className="text-[0.68rem] text-white/70">{state === "picked" ? "Picked" : state === "picking" ? "Choosing…" : state === "dropped" ? "In" : " "}</span>
    </div>
  );
}

function Card({ small }: { small?: boolean }) {
  return (
    <div
      className="relative mx-auto flex flex-col justify-between rounded-[18px] bg-[#fbf7f1] px-5 py-5 text-[#22183a] shadow-[0_18px_40px_rgba(0,0,0,.45)]"
      style={{ width: small ? 220 : 250, height: small ? 290 : 330, transform: "rotate(-2deg)" }}
    >
      <p className="text-[0.72rem] font-semibold text-[#9b3a4a]">Round 3 of 10</p>
      <p className="display text-[1.55rem] leading-[1.15]" style={{ textWrap: "balance" }}>
        {QUESTION}
      </p>
      <p className="text-[0.72rem] text-[#6b6280]">Answer with a sticker. No words.</p>
    </div>
  );
}

function MiniCard() {
  return (
    <div className="absolute left-1/2 top-[34px] w-[250px] -translate-x-1/2 rotate-[-2deg] rounded-[16px] bg-[#fbf7f1] px-4 py-3.5 text-[#22183a] shadow-[0_14px_32px_rgba(0,0,0,.45)]">
      <p className="text-[0.68rem] font-semibold text-[#9b3a4a]">Round 3 of 10</p>
      <p className="display mt-1 text-[1.12rem] leading-[1.18]" style={{ textWrap: "balance" }}>
        {QUESTION}
      </p>
    </div>
  );
}

function Sticker({ i, landing, showName = true }: { i: number; landing?: boolean; showName?: boolean }) {
  const s = SPOT[i]!;
  return (
    <div
      className="absolute left-1/2 top-1/2 flex flex-col items-center"
      style={{ transform: `translate(calc(-50% + ${s.x}px), calc(-50% + ${s.y}px)) rotate(${TILT[i]}deg) ${landing ? "scale(1.12)" : ""}` }}
    >
      <div className="rounded-[16px] bg-white p-2 shadow-[0_10px_24px_rgba(0,0,0,.4)]" style={{ outline: landing ? "3px solid #f2c14e" : undefined }}>
        <img src={PICKS[i]} alt="" className="h-[92px] w-[92px] object-contain" />
      </div>
      {showName ? <span className="-mt-2 rounded-full bg-[#22183a] px-2.5 py-0.5 text-[0.7rem] font-semibold text-white">{PEOPLE[i]!.name}</span> : null}
    </div>
  );
}

function Table({ children, top, bottom }: { children: React.ReactNode; top: React.ReactNode; bottom?: React.ReactNode }) {
  return (
    <div className="relative flex h-[844px] w-[390px] flex-col overflow-hidden" style={{ background: INDIGO }}>
      <AdireFill motif="oniko" bg={INDIGO} ink="#2a3170" scale={1.2} />
      <div className="relative flex items-center justify-between px-4 pt-4 text-white">
        <span className="text-[0.85rem] font-semibold opacity-80">The Gang · 5 playing</span>
        <span className="rounded-full bg-white/10 px-3 py-1 text-[0.75rem] font-semibold">Plus</span>
      </div>
      <div className="relative mt-3 flex justify-center gap-1 px-2">{top}</div>
      <div className="relative mx-auto mt-4 flex h-[420px] w-[370px] items-center justify-center rounded-[48%] border-[6px] border-[#c9a45c]/70 shadow-[inset_0_0_60px_rgba(0,0,0,.45)]" style={{ background: "radial-gradient(circle at 50% 40%, #2f6b4f, #1d4634)" }}>
        {children}
      </div>
      {bottom ? <div className="relative mt-auto">{bottom}</div> : null}
    </div>
  );
}

function Pick() {
  const states: ("picked" | "picking")[] = ["picked", "picked", "picking", "picked", "picking"];
  return (
    <Table top={PEOPLE.map((p, i) => <Seat key={p.name} p={p} state={states[i]!} />)}
      bottom={
        <div className="rounded-t-[26px] bg-[#fbf7f1] px-4 pb-6 pt-3 text-[#22183a]">
          <div className="flex items-center justify-between">
            <p className="font-semibold">Pick your reaction</p>
            <span className="rounded-full bg-[#9b3a4a] px-3 py-1 text-[0.8rem] font-bold text-white">0:18</span>
          </div>
          <div className="mt-2 flex gap-2 text-[0.8rem] font-semibold">
            <span className="rounded-full bg-[#22183a] px-3 py-1 text-white">Starter</span>
            <span className="rounded-full border border-[#22183a]/30 px-3 py-1">Ours</span>
            <span className="rounded-full border border-[#22183a]/30 px-3 py-1">Recent</span>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            {TRAY.map((s, i) => (
              <div key={s} className={`flex aspect-square items-center justify-center rounded-[14px] ${i === 1 ? "bg-[#f2c14e]/40 ring-2 ring-[#9b3a4a]" : "bg-[#efe7da]"}`}>
                <img src={s} alt="" className="h-[62px] w-[62px] object-contain" />
              </div>
            ))}
          </div>
          <p className="mt-3 text-center text-[0.8rem] text-[#6b6280]">Nobody sees your pick until the reveal.</p>
        </div>
      }
    >
      <Card small />
    </Table>
  );
}

function Reveal() {
  return (
    <Table
      top={PEOPLE.map((p, i) => <Seat key={p.name} p={p} state={i < 3 ? "dropped" : null} active={i === 2} />)}
      bottom={
        <div className="px-6 pb-8 text-center text-white">
          <p className="display text-[1.4rem]">Bisi’s reaction</p>
          <p className="mt-1 text-[0.85rem] opacity-75">3 of 5 dropped. Femi is next.</p>
        </div>
      }
    >
      <MiniCard />
      <Sticker i={0} />
      <Sticker i={1} />
      <Sticker i={2} landing />
    </Table>
  );
}

function Pile() {
  return (
    <Table
      top={PEOPLE.map((p) => <Seat key={p.name} p={p} state="dropped" />)}
      bottom={
        <div className="rounded-t-[26px] bg-[#fbf7f1] px-4 pb-6 pt-4 text-[#22183a]">
          <p className="text-[0.8rem] font-semibold text-[#6b6280]">Tap the one that got you</p>
          <div className="mt-2 flex justify-between gap-1">
            {PEOPLE.map((p, i) => (
              <div key={p.name} className={`flex w-[62px] flex-col items-center rounded-[12px] py-1.5 ${i === 1 ? "bg-[#f2c14e]/45" : ""}`}>
                <img src={PICKS[i]} alt="" className="h-[40px] w-[40px] object-contain" />
                <span className="text-[0.7rem] font-semibold">{p.name}</span>
                <span className="text-[0.7rem] text-[#9b3a4a]">{[1, 3, 0, 1, 0][i]} {[1, 3, 0, 1, 0][i] === 1 ? "laugh" : "laughs"}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-2">
            <span className="flex-1 rounded-full border-[1.5px] border-[#22183a] py-3 text-center font-semibold">Share the pile</span>
            <span className="flex-1 rounded-full bg-[#22183a] py-3 text-center font-semibold text-white">Next question</span>
          </div>
        </div>
      }
    >
      <MiniCard />
      {[0, 1, 2, 3, 4].map((i) => (
        <Sticker key={i} i={i} showName={false} />
      ))}
    </Table>
  );
}

function View() {
  const show = useSearchParams().get("show") ?? "pick";
  return <div id="shot" className="inline-block">{show === "reveal" ? <Reveal /> : show === "pile" ? <Pile /> : <Pick />}</div>;
}

export default function ReactionMockup() {
  return (
    <div className="p-0">
      <style>{"nextjs-portal{display:none}"}</style>
      <Suspense>
        <View />
      </Suspense>
    </div>
  );
}
