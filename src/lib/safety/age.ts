import { z } from "zod";
import { MIN_AGE } from "@/lib/legal";

/** A date of birth as picked. It is checked on the server and never stored. */
export type Dob = { day: number; month: number; year: number };

const dob = z.object({ day: z.number().int(), month: z.number().int(), year: z.number().int() });

/** Years old today in Lagos, or null when it isn't a real past date. */
export function ageFrom(input: unknown, now = Date.now()): number | null {
  const p = dob.safeParse(input);
  if (!p.success) return null;
  const { day, month, year } = p.data;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  const today = new Date(now + 3600_000);
  const had = today.getUTCMonth() > month - 1 || (today.getUTCMonth() === month - 1 && today.getUTCDate() >= day);
  const age = today.getUTCFullYear() - year - (had ? 0 : 1);
  return age < 0 || age > 120 ? null : age;
}

export const isAdult = (age: number) => age >= MIN_AGE;
