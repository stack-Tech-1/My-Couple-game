"use client";

import { useRoom } from "@/lib/realtime/RoomProvider";
import type { Month } from "@/lib/progress/server";
import { SharePoster } from "./SharePoster";

/** Your month together: shown for the first few days of the next month, with a poster to share. */
export function MonthRecap({ month }: { month: Month }) {
  const { bundle } = useRoom();
  const stats: [string, number | string][] = [
    ["Days you both showed up", `${month.shared_days} of ${month.days}`],
    ["Games finished", month.games],
    ["Love notes", month.notes],
    ["Hearts, heartbeats and hellos", month.hearts],
    ["Messages", month.messages],
  ];
  return (
    <section aria-labelledby="month-h" className="cloth p-5">
      <h2 id="month-h" className="eyebrow text-muted">
        Your {month.label} together
      </h2>
      <p className="display mt-2 text-[1.6rem] leading-tight">
        {month.shared_days} {month.shared_days === 1 ? "day" : "days"} side by side
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[0.75rem] text-muted">{label}</dt>
            <dd className="text-[1.2rem] font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex justify-end">
        <SharePoster roomId={bundle.room.id} label="Share our month" />
      </div>
    </section>
  );
}
