import { healthReport } from "@/lib/admin/health";
import { cn } from "@/lib/cn";

const ago = (iso: string | null) => {
  if (!iso) return "Never";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

export default async function AdminHealth() {
  const { setup, jobs, problems } = await healthReport();
  return (
    <div className="max-w-4xl">
      <h1 className="display text-[2.6rem] leading-none">Health</h1>
      <p className="mt-2 max-w-2xl text-[0.9rem] text-muted">
        Is everything behind the scenes working? Green is fine. Red needs a look.{" "}
        <b className={problems.length ? "text-accent-ink" : ""}>{problems.length ? `${problems.length} to look at right now.` : "All fine right now."}</b>
      </p>

      <h2 className="mt-8 text-[0.95rem] font-semibold">Set up</h2>
      <ul className="mt-2 divide-y divide-line rounded-[18px] border border-line bg-raised">
        {setup.map((s) => (
          <li key={s.name} className="flex items-start gap-3 px-4 py-3">
            <span aria-hidden className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", s.ok ? "bg-[#3f9a5c]" : "bg-accent")} />
            <div>
              <p className="font-semibold">
                {s.name}: {s.ok ? "set" : "missing"}
              </p>
              <p className="text-[0.82rem] text-muted">{s.about}</p>
            </div>
          </li>
        ))}
      </ul>

      <h2 className="mt-8 text-[0.95rem] font-semibold">Jobs and webhooks</h2>
      <ul className="mt-2 divide-y divide-line rounded-[18px] border border-line bg-raised">
        {jobs.map((c) => (
          <li key={c.key} className="flex items-start gap-3 px-4 py-3">
            <span aria-hidden className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", c.bad ? "bg-accent" : c.lastOk || c.lastErr ? "bg-[#3f9a5c]" : "bg-line-strong")} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {c.name}
                <span className="sr-only">{c.bad ? ": needs a look" : ": fine"}</span>
              </p>
              <p className="text-[0.82rem] text-muted">{c.about}</p>
              <p className="mt-1 text-[0.82rem]">
                Last worked: <b>{ago(c.lastOk)}</b>
                {c.detail ? <span className="text-muted"> ({c.detail})</span> : null}
                {c.lastErr ? (
                  <>
                    {" "}
                    · Last problem: <b className={c.failing ? "text-accent-ink" : ""}>{ago(c.lastErr)}</b>
                    <span className="block truncate text-muted">{c.error}</span>
                  </>
                ) : null}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
