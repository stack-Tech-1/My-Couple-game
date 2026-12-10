"use client";
/* eslint-disable @next/next/no-img-element -- dev-only review of the together features, not shipped */
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { posterMarkup } from "@/components/poster/render";
import { posterFromGame, posterFromSolo } from "@/lib/poster/fromResult";
import { Providers } from "@/components/Providers";
import { FullScreenFrame, surfaceFor } from "@/components/game/FullScreen";
import { Sandbox } from "@/app/dev/play/[gameId]/Sandbox";
import { GAMES } from "@/games/catalog";
import { lookFor } from "@/games/look";
import { RoomProvider } from "@/lib/realtime/RoomProvider";
import type { RoomBundle, RoomPerson } from "@/lib/room/types";
import { NowCard } from "@/components/room/NowCard";
import { GangCard } from "@/components/friends/GangCard";
import { GangExtras } from "@/components/friends/GangExtras";
import { PlaceScene } from "@/components/place/PlaceScene";
import { NotificationSettings } from "@/components/room/NotificationSettings";
import { DailyQuestion } from "@/components/room/DailyQuestion";
import { LoveNotes } from "@/components/romantic/LoveNotes";
import { PLACE_ITEMS } from "@/lib/engage/place";
import { PUSH_KINDS, pushOn, type PushPrefs } from "@/lib/push/types";
import type { NowState } from "@/lib/together/now-types";
import type { GangState } from "@/lib/friends/gang-types";
import type { Extras } from "@/lib/friends/extras-types";

/** Example people only. Nothing here talks to a real room. */
const person = (id: string, name: string, key: string, hue: number): RoomPerson => ({ profile: { id, display_name: name, avatar_key: key, avatar_hue: hue, onboarded_at: "2026-01-01" } }) as unknown as RoomPerson;
const ADA = person("00000000-0000-4000-8000-0000000000a1", "Ada", "fig", 340);
const TUNDE = person("00000000-0000-4000-8000-0000000000b2", "Tunde", "moon", 30);
const TOLU = person("00000000-0000-4000-8000-0000000000c3", "Tolu", "sun", 140);
const BISI = person("00000000-0000-4000-8000-0000000000d4", "Bisi", "leaf", 220);
const FEMI = person("00000000-0000-4000-8000-0000000000e5", "Femi", "star", 20);
const KEMI = person("00000000-0000-4000-8000-0000000000f6", "Kemi", "fig", 280);

const room = (id: string, name: string, kind: "couple" | "friends", me: RoomPerson, members: RoomPerson[]): RoomBundle =>
  ({
    room: { id, name, kind, owner_id: me.profile.id, invite_code: null, created_by: me.profile.id, paired_at: null, together_since: "2024-02-14", settings: {}, created_at: "2026-01-01T00:00:00Z" },
    me,
    partner: kind === "couple" ? members.find((m) => m.profile.id !== me.profile.id)! : null,
    members,
    rooms: [],
    blocked: [],
    plus: { live: false, until: {}, trial: [] },
  }) as unknown as RoomBundle;

const in_ = (min: number) => new Date(Date.now() + min * 60_000).toISOString();

const NOW: NowState = {
  me: { id: ADA.profile.id, status: "work", until: in_(300), label: "At work", here: true, morning: { note: null, at: in_(-300) }, night: null },
  partner: { id: TUNDE.profile.id, name: "Tunde", status: "free", until: in_(20), label: "Free for 20 more minutes", here: true, morning: { note: "Have a lovely day, my love", at: in_(-320) }, night: { note: "Sleep well, see you in my dreams", at: in_(-5) } },
  meet: { id: "m", title: "Tunde's visit", on: "2026-12-16", days: 12 },
  dateNight: { id: "d", at: in_(60 * 24 * 2), note: "Jollof and Whot" },
  savedThisMonth: false,
};

const GANG: GangState = {
  members: [
    { id: TOLU.profile.id, name: "Tolu", status: "free", label: "Free for 25 more minutes", here: true },
    { id: BISI.profile.id, name: "Bisi", status: "free", label: "Free for the next hour", here: true },
    { id: FEMI.profile.id, name: "Femi", status: "work", label: "At work", here: false },
    { id: KEMI.profile.id, name: "Kemi", status: null, label: null, here: false },
  ],
  streak: 9,
  need: 2,
  night: { id: "n", at: in_(60 * 5), gameId: "whot", createdBy: TOLU.profile.id, rsvps: { [TOLU.profile.id]: "in", [BISI.profile.id]: "in", [FEMI.profile.id]: "maybe" } },
  meet: { id: "l", title: "Suya at Bisi's", on: "2026-12-20", days: 16 },
  question: { day: "2026-12-04", prompt: "Who in this group is most likely to japa first?", myVote: BISI.profile.id, voted: 4, revealed: true, results: [{ id: FEMI.profile.id, votes: 2 }, { id: BISI.profile.id, votes: 1 }, { id: KEMI.profile.id, votes: 1 }] },
  word: [
    { id: BISI.profile.id, guesses: 3, solved: true, finishedAt: in_(-200) },
    { id: TOLU.profile.id, guesses: 4, solved: true, finishedAt: in_(-100) },
    { id: FEMI.profile.id, guesses: 6, solved: false, finishedAt: in_(-50) },
  ],
  crowns: { whot: BISI.profile.id },
};

const EXTRAS: Extras = {
  awards: { month: "November", items: [{ id: "wins", who: BISI.profile.id, value: 14 }, { id: "chatty", who: KEMI.profile.id, value: 412 }, { id: "comeback", who: TOLU.profile.id, value: 6 }, { id: "snail", who: FEMI.profile.id, value: 3 }] },
  knockout: {
    id: "k",
    gameId: "connect-four",
    players: [TOLU.profile.id, BISI.profile.id, FEMI.profile.id, KEMI.profile.id],
    createdBy: BISI.profile.id,
    started: true,
    rounds: [[{ a: TOLU.profile.id, b: FEMI.profile.id, winner: null }, { a: BISI.profile.id, b: KEMI.profile.id, winner: BISI.profile.id }]],
    champion: null,
    finishedAt: null,
  },
  duel: { id: "g", code: null, pending: false, mine: { name: "The Gang", score: 23 }, theirs: { name: "Yaba Crew", score: 19 }, endsAt: in_(60 * 24 * 3), over: false },
  birthday: { kind: "sign", forUser: KEMI.profile.id, name: "Kemi", when: "tomorrow", signed: false, count: 2 },
  doubleDate: null,
};

const fc = (name: string, motif: string, hue: number) => ({ name, motif, hue });
const pA = fc("Ada", "bloom", 352), pT = fc("Tunde", "moon", 200), pTo = fc("Tolu", "comet", 48), pB = fc("Bisi", "wave", 168), pF = fc("Femi", "key", 32);
const POSTERS: Record<string, () => ReturnType<typeof posterFromGame>> = {
  whot: () => posterFromGame({ gameId: "whot", gameName: "Whot", category: "competitive" as never, outcome: "win", winner: "t", players: [{ id: "t", face: pT }, { id: "a", face: pA }], seed: "1" }),
  ludo: () => posterFromGame({ gameId: "ludo", gameName: "Ludo", category: "competitive" as never, outcome: "win", winner: "a", players: [{ id: "a", face: pA }, { id: "t", face: pT }], seed: "2" }),
  howwell: () => posterFromGame({ gameId: "how-well", gameName: "How Well Do You Know Me", category: "personal" as never, outcome: "win", winner: "a", players: [{ id: "a", face: pA }, { id: "t", face: pT }], scores: { a: 9, t: 7 }, seed: "4" }),
  tank: () => posterFromGame({ gameId: "tank-yard", gameName: "Tank Clash", category: "competitive" as never, outcome: "win", winner: "t", players: [{ id: "t", face: pT }, { id: "a", face: pA }], seed: "6" }),
  podium: () => posterFromGame({ gameId: "word-duel", gameName: "Word Duel", category: "competitive" as never, outcome: "win", winner: "b", players: [{ id: "t", face: pTo }, { id: "b", face: pB }, { id: "f", face: pF }], scores: { t: 30, b: 42, f: 25 }, seed: "7" }),
  catch: () => posterFromSolo({ gameId: "catch-am", gameName: "Catch Am", face: pA, headline: "Beat Ada", big: "48 caught", line: "in Catch Am. Your turn.", challenge: true, bg: "#f2bda4", ink: "#e6a588", accent: "#5b1a2b", seed: "8" }),
};
function PosterShot({ name }: { name: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    void posterMarkup("result", POSTERS[name]!()).then((svg) => setUrl(URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }))));
  }, [name]);
  return url ? <img id="poster" src={url} alt="" style={{ width: 540, height: 960, maxWidth: "none", display: "block" }} /> : null;
}

function Review() {
  const params = useSearchParams();
  const show = params.get("show") ?? "now";
  const prefs = Object.fromEntries(PUSH_KINDS.map((k) => [k, pushOn({}, k)])) as PushPrefs;
  if (show === "now")
    return (
      <RoomProvider bundle={room("00000000-0000-4000-8000-000000000101", "Our room", "couple", ADA, [ADA, TUNDE])}>
        <NowCard now={NOW} saveHref={null} />
      </RoomProvider>
    );
  if (show === "gang" || show === "extras")
    return (
      <RoomProvider bundle={room("00000000-0000-4000-8000-000000000202", "The Gang", "friends", TOLU, [TOLU, BISI, FEMI, KEMI])}>
        {show === "gang" ? <GangCard gang={GANG} /> : <GangExtras extras={EXTRAS} />}
      </RoomProvider>
    );
  if (show === "fs") {
    const g = GAMES.find((x) => x.id === (params.get("g") ?? "whot"))!;
    return (
      <FullScreenFrame on title={g.name} surface={surfaceFor(g.id, lookFor(g.id, g.category))} onExit={() => {}} chat={{ unread: 2 }} actions={[{ icon: "info", label: "How to play", onClick: () => {} }, { icon: "flag", label: "Resign", onClick: () => {} }]}>
        <div className="glass rounded-[28px] px-1 py-3"><Sandbox gameId={g.id} /></div>
      </FullScreenFrame>
    );
  }
  if (show === "poster") return <PosterShot name={params.get("p") ?? "whot"} />;
  if (show === "daily" || show === "daily2" || show === "letters")
    return (
      <RoomProvider bundle={room("00000000-0000-4000-8000-000000000101", "Our room", "couple", ADA, [ADA, TUNDE])}>
        {show === "letters" ? (
          <LoveNotes
            notes={{
              inbox: [
                { id: "n1", author_id: TUNDE.profile.id, recipient_id: ADA.profile.id, body: "For when the day is long. I am proud of you, always.", stationery: "wine", unlock_at: null, opened_at: null, created_at: in_(-60 * 5), open_when: "Open when you miss me" },
                { id: "n2", author_id: TUNDE.profile.id, recipient_id: ADA.profile.id, body: "Remember the first jollof you made me?", stationery: "brass", unlock_at: null, opened_at: in_(-60 * 30), created_at: in_(-60 * 48) },
              ],
              sealed: [{ id: "s1", author_id: TUNDE.profile.id, stationery: "sage", unlock_at: in_(60 * 24 * 12), created_at: in_(-60) }],
              sent: [],
            }}
          />
        ) : (
          <DailyQuestion
            full
            daily={{ day: "2026-12-04", question: "What's one small thing I do that always makes you smile?", mine: show === "daily2" ? "The way you hum when you cook." : null, partnerAnswered: true, theirs: show === "daily2" ? "When you send a voice note just to say hi." : null, streak: 12, past: [] }}
          />
        )}
      </RoomProvider>
    );
  if (show === "place") return <PlaceScene have={PLACE_ITEMS.map((i) => i.id)} level={7} />;
  if (show === "settings") return <NotificationSettings publicKey={null} prefs={prefs} />;
  return null;
}

export default function TogetherReview() {
  return (
    <div className="mx-auto max-w-[430px] p-4" id="shot">
      <style>{"nextjs-portal{display:none}"}</style>
      <Providers>
        <Suspense>
          <Review />
        </Suspense>
      </Providers>
    </div>
  );
}
