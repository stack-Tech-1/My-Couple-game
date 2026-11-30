"use client";

import { MONTHS } from "@/lib/birthdays";
import type { Dob } from "@/lib/safety/age";

export type DobDraft = { day: string; month: string; year: string };
export const EMPTY_DOB: DobDraft = { day: "", month: "", year: "" };
/** The date once all three parts are picked. */
export const readDob = (d: DobDraft): Dob | null => (d.day && d.month && d.year ? { day: Number(d.day), month: Number(d.month), year: Number(d.year) } : null);

const select = "h-11 w-full min-w-0 rounded-[12px] border-[1.5px] border-line bg-raised px-2 font-semibold focus:border-line-strong focus:outline-none";
const days = Array.from({ length: 31 }, (_, i) => i + 1);

/** Date of birth, asked the same way of everyone. Checked by the server, never stored. */
export function DobFields({ value, onChange }: { value: DobDraft; onChange: (v: DobDraft) => void }) {
  const thisYear = new Date().getFullYear();
  return (
    <fieldset>
      <legend className="text-[0.82rem] font-semibold">Your date of birth</legend>
      <div className="mt-2 grid grid-cols-[4.75rem_minmax(0,1fr)_5.75rem] gap-2">
        <select aria-label="Day of birth" required value={value.day} onChange={(e) => onChange({ ...value, day: e.target.value })} className={select}>
          <option value="">Day</option>
          {days.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <select aria-label="Month of birth" required value={value.month} onChange={(e) => onChange({ ...value, month: e.target.value })} className={select}>
          <option value="">Month</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
        <select aria-label="Year of birth" required value={value.year} onChange={(e) => onChange({ ...value, year: e.target.value })} className={select}>
          <option value="">Year</option>
          {Array.from({ length: 101 }, (_, i) => thisYear - i).map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>
      <p className="mt-1.5 text-[0.8rem] text-muted">We check it and don&apos;t keep it.</p>
    </fieldset>
  );
}
