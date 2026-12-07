import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/design/Logo";
import { getMyProfile, getMyRooms } from "@/lib/room/server";
import { peekInvite } from "@/lib/room/actions";
import { MAX_FRIEND_ROOMS } from "@/lib/room/types";
import { JoinButton } from "./JoinButton";
import { inviteDare } from "@/lib/invite/server";
import { OpenBeacon } from "@/components/invite/OpenBeacon";
import { ThemeToggle } from "@/components/ThemeToggle";
import { PatternLayer } from "@/components/landing/PatternLayer";
import { PAGE_LOOKS } from "@/games/look";

export const metadata: Metadata = { title: "You're invited" };
export const dynamic = "force-dynamic";

export default async function JoinPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ go?: string; dare?: string }> }) {
  const [{ code }, sp] = await Promise.all([params, searchParams]);
  // Keep "seat me straight away" and any dare through sign-in and setting up.
  const query = new URLSearchParams();
  if (sp.go === "1") query.set("go", "1");
  if (sp.dare) query.set("dare", sp.dare);
  const here = `/join/${encodeURIComponent(code)}${query.size ? `?${query}` : ""}`;
  const profile = await getMyProfile();
  if (!profile) redirect(`/sign-in?next=${encodeURIComponent(here)}`);
  if (!profile.onboarded_at) redirect(`/onboarding?next=${encodeURIComponent(here)}`);

  const [rooms, peek] = await Promise.all([getMyRooms(), peekInvite(code)]);
  const invite = peek.ok ? peek.data : null;
  const dare = invite ? await inviteDare(sp.dare, invite.room_id) : null;
  const couple = rooms.find((r) => r.kind === "couple");
  const friendRooms = rooms.filter((r) => r.kind === "friends").length;
  const button = "mt-8 inline-flex h-12 items-center rounded-full bg-fg px-6 font-semibold text-bg";

  let body: React.ReactNode;
  if (!invite) {
    body = (
      <>
        <h1 className="display text-[clamp(2.6rem,9vw,4rem)]">This door&apos;s been bricked up.</h1>
        <p className="mt-4 text-muted">
          {peek.ok ? "The invite code doesn't exist any more. A couple room retires its code once both people are in, and a friend room's owner can change it." : peek.error}{" "}
          Ask whoever invited you for a fresh link.
        </p>
      </>
    );
  } else if (rooms.some((r) => r.id === invite.room_id)) {
    body = (
      <>
        <h1 className="display text-[clamp(2.6rem,9vw,4rem)]">You&apos;re already in.</h1>
        <p className="mt-4 text-muted">You&apos;re a member of <b className="text-fg">{invite.room_name}</b>.</p>
        <Link prefetch={false} href={`/room/${invite.room_id}`} className={button}>Go to the room</Link>
      </>
    );
  } else if (invite.kind === "couple" && couple) {
    body = (
      <>
        <h1 className="display text-[clamp(2.6rem,9vw,4rem)]">You&apos;re already spoken for.</h1>
        <p className="mt-4 text-muted">
          You&apos;re in <b className="text-fg">{couple.name}</b>, and you can only be in one couple room at a time. To join {invite.inviter_name || "this room"}, leave your current couple room first from its settings.
        </p>
        <Link prefetch={false} href={`/room/${couple.id}`} className={button}>Back to my room</Link>
      </>
    );
  } else if (invite.kind === "friends" && friendRooms >= MAX_FRIEND_ROOMS) {
    body = (
      <>
        <h1 className="display text-[clamp(2.6rem,9vw,4rem)]">Your hands are full.</h1>
        <p className="mt-4 text-muted">You&apos;re in {MAX_FRIEND_ROOMS} friend rooms already, which is the most. Leave one from its settings to make space for {invite.room_name}.</p>
        <Link prefetch={false} href="/room" className={button}>Back to my rooms</Link>
      </>
    );
  } else if (invite.is_full) {
    body = (
      <>
        <h1 className="display text-[clamp(2.6rem,9vw,4rem)]">{invite.kind === "couple" ? "Two's company." : "Every seat's taken."}</h1>
        <p className="mt-4 text-muted">{invite.kind === "couple" ? "That room already has both its people." : "That friend room already has eight people, which is the most."}</p>
      </>
    );
  } else {
    body = (
      <>
        <p className="eyebrow text-accent-ink">{invite.kind === "couple" ? "An invitation" : `A friend room · ${invite.member_count} ${invite.member_count === 1 ? "person" : "people"} so far`}</p>
        <h1 className="display mt-4 text-[clamp(2.6rem,9vw,4.4rem)]">
          {invite.inviter_name || "Someone"} saved you a seat in <span className="display-wonk italic">{invite.room_name}</span>.
        </h1>
        <p className="mt-5 text-muted">
          {invite.kind === "couple"
            ? "Once you join, the room locks to the two of you. Nobody else gets in."
            : "Games and a group chat for up to eight. Everyone in the room can see the chat and who's playing."}
        </p>
        {dare ? (
          <p className="mt-4 font-semibold">
            {invite.inviter_name || "They"} scored {dare.target} in {dare.gameName}. Your turn once you&apos;re in.
          </p>
        ) : null}
        <OpenBeacon code={code.toUpperCase()} />
        <JoinButton code={code} auto={sp.go === "1"} then={dare ? `/c/${dare.token}` : null} />
      </>
    );
  }

  return (
    <div className="relative isolate mx-auto flex min-h-dvh max-w-xl flex-col px-4 py-5 sm:px-8">
      {/* Phones: ocean blue with oniko rings, and the invite on a sheet of glass. */}
      <PatternLayer motif={PAGE_LOOKS.join.motif} bg={PAGE_LOOKS.join.bg} ink={PAGE_LOOKS.join.ink} glow={PAGE_LOOKS.join.glow} />
      <div className="flex items-center justify-between max-md:text-[#f6efe6]">
        <Link prefetch={false} href="/"><Logo /></Link>
        <ThemeToggle />
      </div>
      <div className="flex flex-1 flex-col justify-center py-12">
        <div className="max-md:glass max-md:rounded-[28px] max-md:p-6">{body}</div>
      </div>
    </div>
  );
}
