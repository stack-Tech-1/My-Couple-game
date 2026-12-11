"use client";

import { Avatar } from "@/design/Avatar";
import { useRoom } from "@/lib/realtime/RoomProvider";

/** The two of you, overlapping, on the Today band. */
export function TodayFaces() {
  const { bundle } = useRoom();
  const people = [bundle.me, bundle.partner].filter((p) => !!p);
  return (
    <div className="flex -space-x-3" aria-hidden>
      {people.map((p) => (
        <span key={p.profile.id} className="rounded-full border-[3px] border-[#fff8f0]">
          <Avatar name={p.profile.display_name} motif={p.profile.avatar_key} hue={p.profile.avatar_hue} size={46} photo={p.profile.photo_url} />
        </span>
      ))}
    </div>
  );
}
