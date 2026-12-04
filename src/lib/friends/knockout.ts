/**
 * The knockout bracket, worked out from the players (in their shuffled order) and the results so
 * far. Pure, so it's the same on the server and in tests.
 *  - Round one pairs 1v2, 3v4…; an odd one out goes through (a bye).
 *  - Each later round pairs the winners in order.
 */
export type Match = { a: string; b: string | null; winner: string | null };
export type Bracket = { rounds: Match[][]; champion: string | null };

export function bracket(players: string[], winnerOf: (a: string, b: string) => string | null): Bracket {
  const rounds: Match[][] = [];
  let alive = [...players];
  if (alive.length < 2) return { rounds, champion: alive[0] ?? null };
  while (alive.length > 1) {
    const round: Match[] = [];
    for (let i = 0; i < alive.length; i += 2) {
      const a = alive[i]!;
      const b = alive[i + 1] ?? null;
      round.push({ a, b, winner: b ? winnerOf(a, b) : a });
    }
    rounds.push(round);
    if (round.some((m) => !m.winner)) return { rounds, champion: null };
    alive = round.map((m) => m.winner!);
  }
  return { rounds, champion: alive[0]! };
}

/** The match this person still has to play, if any. */
export function myMatch(b: Bracket, me: string): Match | null {
  const last = b.rounds.at(-1);
  return last?.find((m) => !m.winner && (m.a === me || m.b === me)) ?? null;
}

/** A fair shuffle from a seed (the knockout id), so the draw can't be re-rolled. */
export function draw(players: string[], seed: string): string[] {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const rand = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0), h / 4294967296);
  const out = [...players];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
