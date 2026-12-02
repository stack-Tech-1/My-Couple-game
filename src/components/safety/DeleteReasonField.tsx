import { DELETE_REASONS, type DeleteReason } from "@/lib/safety/deletions";

/** The optional question in the delete-account pop-up. */
export function DeleteReasonField({ value, onChange }: { value: DeleteReason | null; onChange: (v: DeleteReason | null) => void }) {
  return (
    <label className="block">
      <span className="text-[0.82rem] font-semibold">Why are you leaving? (optional)</span>
      <select
        value={value ?? ""}
        onChange={(e) => onChange((e.target.value || null) as DeleteReason | null)}
        className="mt-2 h-11 w-full rounded-[12px] border-[1.5px] border-line bg-raised px-3 font-semibold focus:border-line-strong focus:outline-none"
      >
        <option value="">Choose one, or skip</option>
        {(Object.keys(DELETE_REASONS) as DeleteReason[]).map((k) => (
          <option key={k} value={k}>
            {DELETE_REASONS[k]}
          </option>
        ))}
      </select>
      <span className="mt-1.5 block text-[0.8rem] text-muted">We keep the reason, never who said it.</span>
    </label>
  );
}
