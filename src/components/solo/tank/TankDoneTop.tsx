"use client";

/** The last round of Tank Clash, for the finish screen and the poster. Set by the game as it ends. */
let last: { won: boolean; draw: boolean; hits: number; kos: number; taste?: boolean } | null = null;
export const setTankResult = (r: typeof last) => {
  last = r;
};

export const tankPoster = () => (last ? (last.won ? `Last tank rolling, ${last.kos} knocked out` : `${last.hits} hit${last.hits === 1 ? "" : "s"} in the yard`) : null);

export function TankDoneTop() {
  if (!last) return null;
  return (
    <div className="text-center">
      <p className="display text-[1.5rem] leading-tight">{last.won ? "The yard is yours" : last.draw ? "Nobody won that one" : "Scrap metal"}</p>
      <p className="mt-1 text-[0.9rem] font-semibold text-muted">
        {last.hits} hit{last.hits === 1 ? "" : "s"}, {last.kos} knocked out
      </p>
      {last.taste ? <p className="mt-2 text-[0.9rem]">That was today&apos;s free minute. Amah Plus gives you full rounds at every level.</p> : null}
    </div>
  );
}
