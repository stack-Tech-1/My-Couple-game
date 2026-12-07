import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/design/Logo";
import { Avatar, type AvatarMotif } from "@/design/Avatar";
import { PatternLayer } from "@/components/landing/PatternLayer";
import { PAGE_LOOKS } from "@/games/look";
import { publicEnv } from "@/lib/env";
import { NotConfigured } from "@/components/NotConfigured";
import { getUser } from "@/lib/room/server";
import { enabledProviders } from "@/lib/auth/providers";
import { inviteDare, publicInvite } from "@/lib/invite/server";
import { SignInForm } from "@/app/(auth)/sign-in/SignInForm";
import { OpenBeacon } from "@/components/invite/OpenBeacon";
import { SoloArt } from "@/components/solo/SoloArt";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }>; searchParams: Promise<{ dare?: string }> };

/** The link preview (WhatsApp and the like): the inviter's first name, never more. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const invite = publicEnv() ? await publicInvite(code) : null;
  const title = invite && !invite.full ? `${invite.inviter.name} saved you a seat on Amah` : "You're invited to Amah";
  const description =
    invite?.kind === "friends" ? "Whot, Ludo, Word Duel and a group chat for your people. No app to download." : "Games, questions and a little place for the two of you. No app to download.";
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, type: "website", siteName: "Amah", images: [{ url: `/i/${encodeURIComponent(code)}/card`, width: 1200, height: 630, alt: title }] },
    twitter: { card: "summary_large_image", title, description, images: [`/i/${encodeURIComponent(code)}/card`] },
  };
}

const GAMES = {
  couple: [
    { src: "/games/boards/whot.webp", name: "Whot" },
    { src: "/games/icons/how-well.webp", name: "How Well" },
    { src: "/games/boards/ludo.webp", name: "Ludo" },
  ],
  friends: [
    { src: "/games/boards/whot.webp", name: "Whot" },
    { src: "/games/boards/ludo.webp", name: "Ludo" },
    { src: "/games/icons/word-duel.webp", name: "Word Duel" },
  ],
};

/**
 * An invite, for someone who isn't signed in: who invited them, where, and what's waiting, with
 * sign-in right here. After signing in they land on /join, which seats them straight away.
 */
export default async function PublicInvite({ params, searchParams }: Props) {
  if (!publicEnv()) return <NotConfigured />;
  const [{ code }, { dare: dareToken }] = await Promise.all([params, searchParams]);
  const dareQ = dareToken ? `&dare=${encodeURIComponent(dareToken)}` : "";
  const next = `/join/${encodeURIComponent(code)}?go=1${dareQ}`;
  if (await getUser()) redirect(next);

  const invite = await publicInvite(code);
  const [dare, providers] = await Promise.all([invite ? inviteDare(dareToken, invite.roomId) : Promise.resolve(null), enabledProviders()]);
  const look = PAGE_LOOKS.join;

  return (
    <div className="relative isolate z-[1] mx-auto flex min-h-dvh max-w-6xl flex-col px-4 py-5 text-[#f6efe6] sm:px-8">
      <PatternLayer motif={look.motif} bg={look.bg} ink={look.ink} glow={look.glow} />
      <div className="flex items-center justify-between">
        <Link prefetch={false} href="/" className="rounded-md">
          <Logo />
        </Link>
      </div>
      {!invite || invite.full ? (
        <div className="flex flex-1 flex-col justify-center py-12">
          <div className="max-w-xl rounded-[28px] border border-white/25 bg-[rgba(12,34,50,.62)] p-6 backdrop-blur-md sm:p-8">
            <h1 className="display text-[clamp(2.4rem,8vw,3.6rem)]">{!invite ? "This invite has run out." : invite.kind === "couple" ? "Two's company." : "Every seat's taken."}</h1>
            <p className="mt-4 text-[#f6efe6]/85">
              {!invite
                ? "The code doesn't work any more. Codes change once both people are in, or when someone makes a new one. Ask whoever sent it for a fresh link."
                : invite.kind === "couple"
                  ? "That room already has both its people."
                  : "That friend room already has eight people, which is the most."}
            </p>
            <Link prefetch={false} href="/" className="mt-8 inline-flex h-12 items-center rounded-full bg-[#fbf7f1] px-6 font-bold text-[#1c1416]">
              See what Amah is
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid flex-1 items-center gap-10 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16 max-md:content-start max-md:py-6">
          <OpenBeacon code={code.toUpperCase()} />
          <div className="max-w-xl">
            <div className="flex items-center gap-3">
              <Avatar name={invite.inviter.name} motif={invite.inviter.avatar_key as AvatarMotif} hue={invite.inviter.avatar_hue} size={48} />
              <p className="eyebrow text-[#ffd65c]">{invite.kind === "couple" ? `An invitation from ${invite.inviter.name}` : `${invite.inviter.name}'s friend room Â· ${invite.members} ${invite.members === 1 ? "person" : "people"} so far`}</p>
            </div>
            <h1 className="display mt-5 text-[clamp(2.6rem,9vw,4.4rem)]">{invite.inviter.name} saved you a seat.</h1>
            <p className="mt-4 text-[1.05rem] leading-relaxed text-[#f6efe6]/85">
              {invite.roomName ? (
                <>
                  In <i>{invite.roomName}</i>.{" "}
                </>
              ) : null}
              {invite.kind === "couple" ? "Once you join, the room locks to the two of you. Nobody else gets in." : "Games and a group chat for up to eight."}
            </p>

            {dare ? (
              <div className="mt-6 flex items-center gap-4 rounded-[20px] border border-white/25 bg-[rgba(12,34,50,.62)] p-4 backdrop-blur-md">
                <SoloArt id={dare.gameId} className="h-14 w-14 shrink-0 rounded-[12px] object-cover" />
                <p className="leading-snug">
                  <b className="block text-[1.05rem]">
                    {invite.inviter.name} scored {dare.target} in {dare.gameName}.
                  </b>
                  Your turn once you&apos;re in.
                </p>
              </div>
            ) : null}

            <p className="eyebrow mt-7 text-[#f6efe6]/75">Waiting for you</p>
            <ul className="mt-3 grid max-w-md grid-cols-3 gap-3">
              {GAMES[invite.kind].map((g) => (
                <li key={g.name} className="text-center text-[0.8rem] font-bold">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.src} alt="" className="aspect-square w-full rounded-[16px] object-cover shadow-[0_10px_24px_-12px_rgba(0,0,0,.6)]" />
                  <span className="mt-1.5 block">{g.name}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="w-full max-w-md text-fg lg:justify-self-end">
            <SignInForm next={next} linkError={false} google={providers.google} />
            <p className="mt-3 text-center text-[0.85rem] text-[#f6efe6]/80">No app to download. It takes about a minute.</p>
          </div>
        </div>
      )}
    </div>
  );
}

