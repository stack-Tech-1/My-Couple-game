import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CATEGORIES, gameMeta, isFriendGame } from "@/games/catalog";
import { getGameFlags } from "@/lib/games/flags.server";
import { GameArt } from "@/games/GameArt";
import { Icon } from "@/design/icons";
import { getRoom } from "@/lib/room/server";
import { afterDarkOpen } from "@/lib/room/afterDark";
import { GAME_LOGIC } from "@/games/logic";
import { activeSessions } from "@/lib/games/server";
import { Rules } from "@/components/game/Rules";
import { StartGame } from "@/components/game/StartGame";
import { GameBackdrop } from "@/components/game/GameBackdrop";
import { lookFor } from "@/games/look";
import { FeaturePage, FEATURES } from "@/components/romantic/FeaturePage";
import { AfterDarkShell } from "@/components/afterdark/AfterDarkShell";
import { FantasyMatch } from "@/components/afterdark/FantasyMatch";
import { getAfterDark, getFantasy } from "@/lib/afterdark/server";
import { hasPlus, isPlusGame } from "@/lib/plus/plans";
import { PlusGate } from "@/components/plus/PlusGate";
import { roomFreePlays } from "@/lib/plus/limits";

export async function generateMetadata({ params }: { params: Promise<{ gameId: string }> }): Promise<Metadata> {
  const { gameId } = await params;
  return { title: gameMeta(gameId)?.name ?? "Game" };
}

export default async function GamePage({ params }: { params: Promise<{ roomId: string; gameId: string }> }) {
  const { roomId, gameId } = await params;
  const game = gameMeta(gameId);
  if (!game) notFound();
  const bundle = await getRoom(roomId);
  if (!bundle) redirect("/room");
  if (game.category === "spicy" && !afterDarkOpen(bundle)) redirect(`/room/${roomId}`);
  // Friend rooms only have the friend games (After Dark and couple features never).
  if (bundle.room.kind === "friends" ? !isFriendGame(game.id) : game.friendsOnly) redirect(`/room/${roomId}`);
  if ((await getGameFlags()).off.includes(game.id)) {
    return (
      <div className="mx-auto max-w-xl pt-16 text-center">
        <Icon name="moon" size={30} className="mx-auto text-muted" />
        <h1 className="display mt-4 text-[2.4rem]">{game.name} is taking a break.</h1>
        <p className="mt-3 text-muted">We&apos;re giving it some attention behind the scenes. Everything else is open.</p>
        <Link prefetch={false} href={game.category === "spicy" ? `/room/${roomId}/after-dark` : `/room/${roomId}`} className="mt-8 inline-flex h-11 items-center gap-2 rounded-full border-[1.5px] border-line-strong px-5 font-semibold hover:bg-fg hover:text-bg">
          <Icon name="arrowLeft" size={18} /> Back
        </Link>
      </div>
    );
  }
  const cat = CATEGORIES[game.category];
  // Amah Plus: someone without it sees the invitation instead of the game.
  const needsPlus = bundle.plus.live && isPlusGame(game.id) && !hasPlus(bundle.plus, bundle.me.profile.id);
  if (FEATURES.has(game.id)) return <FeaturePage gameId={game.id} roomId={roomId} bundle={bundle} needsPlus={needsPlus} />;
  if (game.category === "spicy") {
    const ad = await getAfterDark(bundle);
    const logicFor = GAME_LOGIC[game.id];
    const activeSpicy = logicFor ? (await activeSessions(roomId)).find((s) => s.game_id === game.id) : undefined;
    return (
      <AfterDarkShell hasPin={ad.me.hasPin}>
        <div className="@container mx-auto max-w-3xl pt-8">
          <Link prefetch={false} href={`/room/${roomId}/after-dark`} className="inline-flex items-center gap-1.5 text-[0.9rem] font-semibold text-muted hover:text-fg">
            <Icon name="arrowLeft" size={16} /> After dark
          </Link>
          <h1 className="display mt-6 text-[clamp(2.4rem,8vw,3.6rem)]">{game.name}</h1>
          <p className="mt-2 text-[1.05rem] text-muted">{game.tagline}</p>
          <div className="mt-8">
            {needsPlus ? (
              <PlusGate bundle={bundle} game={game} />
            ) : game.id === "fantasy-match" ? (
              <FantasyMatch initial={await getFantasy(roomId, bundle.me.profile.id)} />
            ) : logicFor ? (
              <>
                <StartGame gameId={game.id} activeSessionId={activeSpicy?.id ?? null} />
                <section aria-labelledby="rules-h" className="mt-12 border-t-[1.5px] border-line-strong pt-5">
                  <h2 id="rules-h" className="eyebrow mb-6 text-muted">How to play</h2>
                  <Rules rules={logicFor.rules} />
                </section>
              </>
            ) : null}
          </div>
        </div>
      </AfterDarkShell>
    );
  }
  const logic = GAME_LOGIC[game.id];
  if (!logic) notFound(); // every library entry is a feature, an After Dark page, or a session game
  const me = bundle.me.profile.id;
  const [sessions, plays] = await Promise.all([activeSessions(roomId), roomFreePlays(roomId, bundle.members.map((m) => m.profile.id), game.id)]);
  const active = sessions.find((s) => s.game_id === game.id && s.players.includes(me));

  const look = lookFor(game.id, game.category);

  return (
    <div className="relative isolate pt-6 sm:pt-8">
      {/* The same pattern the game is played on. */}
      <GameBackdrop gameId={game.id} category={game.category} />
      <Link prefetch={false} href={`/room/${roomId}/games`} className="glass inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[0.9rem] font-semibold">
        <Icon name="arrowLeft" size={16} /> Games
      </Link>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] items-center gap-6 md:mt-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-10">
        <div className="glass order-2 min-w-0 rounded-[28px] p-5 sm:p-8 md:order-1">
          <p className="eyebrow" style={{ color: cat.ink }}>{cat.label}</p>
          <h1 className="display mt-3 text-[clamp(2.8rem,9vw,5rem)]">{game.name}</h1>
          <p className="mt-4 text-[1.1rem] text-muted">{game.tagline}</p>
          {needsPlus ? (
            <div className="mt-6">
              <PlusGate bundle={bundle} game={game} />
            </div>
          ) : logic ? (
            <StartGame gameId={game.id} activeSessionId={active?.id ?? null} plays={plays.limited ? { left: plays.left, resetsAt: plays.resetsAt } : null} />
          ) : null}
        </div>
        <div className="order-1 md:order-2" style={{ color: "#1c1416", ["--bg-raised" as string]: "#fbf7f1" }}>
          <GameArt id={game.id} accent={look.accent} className="mx-auto h-auto w-full max-w-[16rem] drop-shadow-[0_18px_24px_rgba(28,20,22,.25)] md:max-w-sm" />
        </div>
      </div>
      {logic ? (
        <section aria-labelledby="rules-h" className="glass mt-6 max-w-3xl rounded-[28px] p-5 sm:mt-12 sm:p-8">
          <h2 id="rules-h" className="eyebrow mb-6 text-muted">How to play</h2>
          <Rules rules={logic.rules} />
        </section>
      ) : null}
    </div>
  );
}