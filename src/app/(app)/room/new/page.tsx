import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/design/Logo";
import { Icon } from "@/design/icons";
import { getMyProfile, getMyRooms, homeRoomId } from "@/lib/room/server";
import { NewRoomForm } from "@/components/friends/NewRoomForm";
import { ThemeToggle } from "@/components/ThemeToggle";
import { PageBackdrop } from "@/components/room/HomeBackdrop";
import { PAGE_LOOKS } from "@/games/look";

export const metadata: Metadata = { title: "New room" };
export const dynamic = "force-dynamic";

/** Start or join another room (a friend room, or a couple room if you don't have one). */
export default async function NewRoomPage({ searchParams }: { searchParams: Promise<{ name?: string }> }) {
  // A suggested name for a friend room, such as "Double date" from the couple home.
  const suggested = (await searchParams).name?.slice(0, 40);
  const profile = await getMyProfile();
  if (!profile) redirect("/sign-in?next=/room/new");
  if (!profile.onboarded_at) redirect("/onboarding");
  const [rooms, home] = await Promise.all([getMyRooms(), homeRoomId()]);
  const hasCouple = rooms.some((r) => r.kind === "couple");
  const friendRooms = rooms.filter((r) => r.kind === "friends").length;

  return (
    <div className="relative isolate mx-auto flex min-h-dvh max-w-2xl flex-col px-4 py-5 sm:px-8">
      {/* Phones: burnt orange with ade crowns. */}
      <div className="relative isolate max-sm:pb-12">
      <PageBackdrop motif={PAGE_LOOKS.newroom.motif} bg={PAGE_LOOKS.newroom.bg} ink={PAGE_LOOKS.newroom.ink} fit />
      <div className="flex items-center justify-between max-sm:text-[#f6efe6]">
        <Logo />
        <span className="flex items-center gap-2">
        <ThemeToggle />
        {home ? (
          <Link prefetch={false} href={`/room/${home}`} className="inline-flex items-center gap-1.5 text-[0.9rem] font-semibold text-muted hover:text-fg max-sm:text-[#f6efe6]/85">
            <Icon name="arrowLeft" size={16} /> Back
          </Link>
        ) : (
          <Link prefetch={false} href="/solo" className="inline-flex items-center gap-1.5 text-[0.9rem] font-semibold text-muted hover:text-fg max-sm:text-[#f6efe6]/85">
            <Icon name="arrowLeft" size={16} /> Solo
          </Link>
        )}
        </span>
      </div>
      <div className="pt-12">
        <h1 className="display text-[clamp(2.6rem,9vw,3.8rem)] max-sm:text-[#f6efe6]">Another room.</h1>
        <p className="mt-3 text-muted max-sm:text-[#f6efe6]/85">Start a friend room for your best friend or your group, or join one with a code. Everything in your other rooms stays where it is.</p>
      </div>
      </div>
      <div className="flex flex-1 flex-col pb-12 pt-10 max-sm:pt-8">
        <NewRoomForm name={profile.display_name} hasCouple={hasCouple} friendRooms={friendRooms} initialName={suggested} initialMode={suggested ? "friends" : undefined} />
      </div>
    </div>
  );
}
