"use client";
/* eslint-disable @next/next/no-img-element -- dev-only mockup, not shipped */
import { AdireFill } from "@/design/adire";
import { PlayingCard } from "@/design/PlayingCard";
import { GAMES } from "@/games/catalog";
import { GameCard } from "@/components/room/GameCard";
import { lookFor } from "@/games/look";
import { ShapeGlyph, WhotFace } from "@/games/whot/Table";
import type { Card } from "@/games/whot/logic";

const IDS = ["know-me-trivia", "word-duel", "naija-trivia", "split-clues", "how-well", "love-notes", "date-night", "deep-questions"];
const INK = "#5b1a2b";

/** A game card with its painted icon (the proposed look). */
function NewCard({ id }: { id: string }) {
  const g = GAMES.find((x) => x.id === id)!;
  const look = lookFor(g.id, g.category);
  return (
    <div className="cut relative flex h-44 w-40 shrink-0 flex-col overflow-hidden" style={{ color: "#1c1416" }}>
      <AdireFill motif={look.motif} bg={look.bg} ink={look.ink} />
      <div className="relative flex flex-1 items-center justify-center pb-14 pt-3">
        <img src={`/games/icons/${id}.webp`} alt="" className="h-[84px] w-auto drop-shadow-[0_6px_6px_rgba(0,0,0,.28)]" />
      </div>
      <div className="cut-sm absolute inset-x-2 bottom-2 bg-[#fbf7f1] px-3 py-2">
        <p className="text-[0.92rem] font-bold leading-tight">{g.name}</p>
        <p className="mt-0.5 text-[0.74rem] text-[#57474a]">{g.estimatedMinutes} min</p>
      </div>
    </div>
  );
}

/** The proposed Whot face: aged paper, wine ink, the app's own (correct) shapes and numbers. */
function NewFace({ card }: { card: Card }) {
  if (card.shape === "whot") return <img src="/games/cards/whot20.webp" alt="" className="h-full w-full scale-[1.04] object-cover" />;
  return (
    <div className="relative flex h-full w-full items-center justify-center" style={{ background: "url(/games/cards/face.webp) center / cover" }}>
      <span className="absolute left-1.5 top-1 flex flex-col items-center leading-none" style={{ color: INK }}>
        <span className="text-[1rem] font-bold" style={{ fontFamily: '"Playfair Display", Georgia, serif' }}>{card.n}</span>
        <ShapeGlyph shape={card.shape} size={11} />
      </span>
      <ShapeGlyph shape={card.shape} size={42} />
      <span className="absolute bottom-1 right-1.5 flex rotate-180 flex-col items-center leading-none" style={{ color: INK }}>
        <span className="text-[1rem] font-bold" style={{ fontFamily: '"Playfair Display", Georgia, serif' }}>{card.n}</span>
        <ShapeGlyph shape={card.shape} size={11} />
      </span>
    </div>
  );
}

const HAND: Card[] = [
  { id: 1, shape: "circle", n: 8 },
  { id: 2, shape: "triangle", n: 2 },
  { id: 3, shape: "cross", n: 5 },
  { id: 4, shape: "square", n: 14 },
  { id: 5, shape: "star", n: 7 },
  { id: 6, shape: "whot", n: 20 },
] as unknown as Card[];

export default function IconsMock() {
  return (
    <div className="flex flex-col gap-8 bg-[#f3ece0] p-6" style={{ width: 1400 }}>
      <style>{`@font-face{font-family:"Playfair Display";src:url(/fonts/poster/playfair-700.woff2) format("woff2");font-weight:700} nextjs-portal{display:none}`}</style>
      <section id="cards-now">
        <p className="mb-2 font-bold">Now</p>
        <div className="flex gap-3">
          {IDS.map((id) => (
            <GameCard key={id} game={GAMES.find((g) => g.id === id)!} roomId="00000000-0000-0000-0000-000000000000" size="peek" />
          ))}
        </div>
      </section>
      <section id="cards-new">
        <p className="mb-2 font-bold">New</p>
        <div className="flex gap-3">
          {IDS.map((id) => (
            <NewCard key={id} id={id} />
          ))}
        </div>
      </section>
      <section id="whot" className="flex gap-16">
        <div>
          <p className="mb-2 font-bold">Whot now</p>
          <div className="flex -space-x-4">
            {HAND.map((c) => (
              <PlayingCard key={c.id} faceUp front={<WhotFace card={c} />} label="" width={84} />
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 font-bold">Whot new</p>
          <div className="flex -space-x-4">
            {HAND.map((c) => (
              <PlayingCard key={c.id} faceUp front={<NewFace card={c} />} label="" width={84} />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
