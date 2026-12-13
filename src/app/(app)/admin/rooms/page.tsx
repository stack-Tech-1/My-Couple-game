import Link from "next/link";
import { lastActiveLabel, isOnline } from "@/lib/admin/when";
import { listRooms, roomCounts, roomRecord, ROOM_SORTS, type RoomRecord, type RoomSort } from "@/lib/admin/rooms";
import { cn } from "@/lib/cn";

const PER = 50;
const TZ = "Africa/Lagos";
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" }) : "–");
const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
const KINDS = [
  { id: "all", label: "All" },
  { id: "couple", label: "Couples" },
  { id: "friends", label: "Friends" },
] as const;
type Kind = (typeof KINDS)[number]["id"];

/** Every couple and friend room: facts and counts only. Never what anyone says, answers or scores inside. */
export default async function AdminRooms({ searchParams }: { searchParams: Promise<{ q?: string; room?: string; kind?: string; sort?: string; page?: string }> }) {
  const sp = await searchParams;
  const kind: Kind = KINDS.some((k) => k.id === sp.kind) ? (sp.kind as Kind) : "all";
  const sort: RoomSort = ROOM_SORTS.some((s) => s.id === sp.sort) ? (sp.sort as RoomSort) : "recent";
  const page = Math.max(0, Number.parseInt(sp.page ?? "0", 10) || 0);
  const q = sp.q?.trim() ?? "";
  const room = sp.room && /^[0-9a-f-]{36}$/i.test(sp.room) ? sp.room : null;
  const [rows, counts, record] = await Promise.all([listRooms({ kind, q, sort, page, per: PER }), roomCounts(), room ? roomRecord(room) : Promise.resolve(null)]);
  const total = rows[0]?.total ?? 0;
  const href = (over: Record<string, string | number | null | undefined>) => {
    const p = new URLSearchParams();
    const all = { kind, q, sort, page, room, ...over };
    if (all.kind && all.kind !== "all") p.set("kind", String(all.kind));
    if (all.q) p.set("q", String(all.q));
    if (all.sort && all.sort !== "recent") p.set("sort", String(all.sort));
    if (all.page) p.set("page", String(all.page));
    if (all.room) p.set("room", String(all.room));
    const s = p.toString();
    return `/admin/rooms${s ? `?${s}` : ""}`;
  };
  const label = (r: { kind: string; name: string; member_names: string }) => (r.kind === "couple" ? r.member_names.split(", ").filter(Boolean).join(" and ") || "Waiting for their person" : r.name);

  return (
    <div className={cn("grid items-start gap-7", record && "xl:grid-cols-[minmax(0,1fr)_minmax(0,520px)]")}>
      <section className="min-w-0">
        <h1 className="display text-[2.6rem] leading-none">Rooms</h1>
        <p className="mt-2 max-w-2xl text-[0.9rem] text-muted">Every couple and friend room: who is in it, when it is used and how much it plays. Never what anyone says or scores inside.</p>

        <nav aria-label="Kind of room" className="mt-6 flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <Link
              key={k.id}
              prefetch={false}
              href={href({ kind: k.id, page: 0, room: null })}
              aria-current={kind === k.id ? "page" : undefined}
              className={cn("inline-flex h-11 items-center rounded-full px-[18px] text-[0.88rem] font-semibold", kind === k.id ? "bg-fg text-bg" : "border border-line bg-raised hover:border-line-strong")}
            >
              {k.label} {counts[k.id].toLocaleString()}
            </Link>
          ))}
        </nav>

        <form className="mt-4 flex flex-wrap gap-2" action="/admin/rooms">
          {kind !== "all" ? <input type="hidden" name="kind" value={kind} /> : null}
          <label htmlFor="rooms-q" className="sr-only">Search by room name, member name or email</label>
          <input id="rooms-q" name="q" defaultValue={q} placeholder="Room name, member name or email" className="h-11 min-w-0 flex-[1_1_16rem] rounded-[12px] border-[1.5px] border-line bg-raised px-3" />
          <label htmlFor="rooms-sort" className="sr-only">Sort</label>
          <select id="rooms-sort" name="sort" defaultValue={sort} className="h-11 rounded-[12px] border-[1.5px] border-line bg-raised px-3 text-[0.88rem]">
            {ROOM_SORTS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <button className="h-11 rounded-full bg-fg px-5 font-semibold text-bg">Search</button>
        </form>

        <div className="mt-4 overflow-x-auto rounded-[18px] border border-line bg-raised">
          <table className="w-full min-w-[34rem] text-left text-[0.88rem]">
            <caption className="sr-only">Rooms</caption>
            <thead className="text-[0.78rem] text-muted">
              <tr>
                <th className="px-4 py-3 font-semibold">Room</th>
                <th className="px-4 py-3 font-semibold">Kind</th>
                <th className="px-4 py-3 text-right font-semibold">Games, 30 days</th>
                <th className="px-4 py-3 font-semibold">Last game</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={cn("border-t border-line", r.id === room && "bg-sunk")}>
                  <td className="px-4 py-2.5">
                    <Link prefetch={false} scroll={false} href={`${href({ room: r.id })}#record`} className="font-semibold hover:underline" aria-current={r.id === room ? "true" : undefined}>
                      {label(r)}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5">{r.kind === "couple" ? (r.paired_at ? "Couple" : "Couple, not paired") : `Friends, ${r.members}`}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.games_30.toLocaleString()}</td>
                  <td className="px-4 py-2.5 tabular-nums">{r.last_game ? lastActiveLabel(r.last_game) : "None yet"}</td>
                </tr>
              ))}
              {!rows.length ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-muted">
                    No rooms{q ? " match" : " yet"}.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[0.85rem] text-muted">
          <span>
            {total ? `${(page * PER + 1).toLocaleString()} to ${Math.min(total, (page + 1) * PER).toLocaleString()} of ${total.toLocaleString()}` : ""} A couple room shows its two first names.
          </span>
          <span className="flex gap-4">
            {page > 0 ? (
              <Link prefetch={false} href={href({ page: page - 1 })} className="font-semibold text-fg hover:underline">
                Previous
              </Link>
            ) : null}
            {(page + 1) * PER < total ? (
              <Link prefetch={false} href={href({ page: page + 1 })} className="font-semibold text-fg hover:underline">
                Next
              </Link>
            ) : null}
          </span>
        </div>
      </section>

      {room && !record ? <p className="rounded-[18px] border border-line bg-raised p-5 text-muted">That room is gone. It may have been deleted when its last person left.</p> : null}
      {record ? <Record r={record} close={href({ room: null })} /> : null}
    </div>
  );
}

function Stat({ n, label }: { n: string; label: string }) {
  return (
    <div className="rounded-[14px] bg-sunk p-3">
      <div className="display text-[1.75rem] leading-none tabular-nums">{n}</div>
      <div className="mt-1 text-[0.8rem] text-muted">{label}</div>
    </div>
  );
}

function Record({ r, close }: { r: RoomRecord; close: string }) {
  const couple = r.kind === "couple";
  const title = couple ? r.members.map((m) => m.name).join(" and ") || "Waiting for their person" : r.name;
  const top = r.perGame.slice(0, 5);
  const rest = r.perGame.slice(5);
  const restPlays = rest.reduce((a, g) => a + g.plays, 0);
  const max = Math.max(1, ...top.map((g) => g.plays), restPlays);
  const weekMax = Math.max(1, ...r.weeks);
  const sub = couple
    ? r.pairedAt
      ? `Couple room. Paired ${day(r.pairedAt)}.`
      : `Couple room, waiting for their person. Made ${day(r.createdAt)}.`
    : `Friend room, ${r.members.length} of 8 people. Made ${day(r.createdAt)}${r.ownerId ? ` by ${r.members.find((m) => m.id === r.ownerId)?.name ?? "someone who left"}` : ""}.`;
  const facts: [string, string][] = couple
    ? [
        ["Daily Questions answered together", (r.dailyTogether ?? 0).toLocaleString()],
        ["Love notes sent", (r.loveNotes ?? 0).toLocaleString()],
        ["Best streak", plural(r.bestStreak ?? 0, "day")],
        ["Reports from this room", r.reports.toLocaleString()],
        ["Room made", day(r.createdAt)],
      ]
    : [
        ["Room stickers added", (r.roomStickers ?? 0).toLocaleString()],
        ["Reports from this room", r.reports.toLocaleString()],
      ];

  return (
    <aside id="record" aria-labelledby="record-h" className="flex min-w-0 scroll-mt-28 flex-col gap-4 rounded-[22px] border border-line bg-raised p-5 xl:sticky xl:top-6">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[0.88rem] text-muted">Room</span>
        <Link prefetch={false} scroll={false} href={close} className="inline-flex h-11 items-center rounded-full border border-line px-[18px] text-[0.88rem] font-semibold hover:border-line-strong">
          Close
        </Link>
      </div>
      <div>
        <h2 id="record-h" className="display text-[2.1rem] leading-[1.05]">
          {title}
        </h2>
        <p className="mt-1.5 text-[0.88rem] text-muted">{sub}</p>
      </div>

      <section id="people" aria-label="People" className={cn("grid gap-2.5", couple ? "sm:grid-cols-2" : "")}>
        {r.members.map((m) => {
          const on = isOnline(m.lastActive);
          return (
            <Link key={m.id} prefetch={false} href={m.email ? `/admin/users?email=${encodeURIComponent(m.email)}#manage` : "#"} className="flex min-w-0 items-center gap-3 rounded-[14px] bg-sunk px-3.5 py-3 hover:underline">
              <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full font-bold text-[#1c1416]" style={{ background: `hsl(${m.avatarHue ?? 14} 75% 62%)` }}>
                {m.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-[0.9rem] font-bold">
                  {m.name}
                  {!couple && m.id === r.ownerId ? <span className="ml-1.5 font-medium text-muted">owner</span> : null}
                </span>
                <span className={cn("truncate text-[0.8rem]", on ? "font-semibold text-[#2f9e62] dark:text-[#8fe3b0]" : "text-muted")}>{m.lastActive ? lastActiveLabel(m.lastActive) : "Not seen yet"}</span>
              </span>
            </Link>
          );
        })}
      </section>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat n={r.games.toLocaleString()} label={r.games === 1 ? "game played" : "games played"} />
        <Stat n={r.daysPlayed.toLocaleString()} label={r.daysPlayed === 1 ? "day with a game" : "days with a game"} />
        {couple ? <Stat n={(r.streak ?? 0).toLocaleString()} label="day streak" /> : <Stat n={r.playersPerGame != null ? String(r.playersPerGame) : "–"} label="players a game" />}
        <Stat n={r.chat.toLocaleString()} label={r.chat === 1 ? "chat message" : "chat messages"} />
      </div>

      <section aria-labelledby="games-h" className="flex flex-col gap-2.5">
        <h3 id="games-h" className="text-[0.95rem] font-bold">
          Games they play
        </h3>
        {r.perGame.length ? (
          <ul className="grid grid-cols-[7.5rem_minmax(0,1fr)_2.5rem] items-center gap-x-2.5 gap-y-2 text-[0.88rem]">
            {[...top, ...(rest.length ? [{ id: "others", name: `${rest.length} other${rest.length === 1 ? "" : "s"}`, plays: restPlays }] : [])].map((g) => (
              <li key={g.id} className="contents">
                <span className="truncate">{g.name}</span>
                <span className="h-2.5 rounded-full bg-sunk">
                  <span className={cn("block h-full rounded-full", g.id === "others" ? "bg-line-strong/40" : "bg-accent")} style={{ width: `${Math.max(4, Math.round((g.plays / max) * 100))}%` }} />
                </span>
                <span className="text-right tabular-nums">{g.plays.toLocaleString()}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[0.88rem] text-muted">No games yet.</p>
        )}
        {r.lastGame ? (
          <p className="text-[0.8rem] text-muted">
            Last game: {r.lastGame.name}, {lastActiveLabel(r.lastGame.at).replace("On now", "just now")}
            {couple ? "" : ` with ${r.lastGame.players} people`}. Counts only, never who won.
          </p>
        ) : null}
      </section>

      <section aria-labelledby="weeks-h" className="flex flex-col gap-2">
        <h3 id="weeks-h" className="text-[0.95rem] font-bold">
          Last 8 weeks
        </h3>
        <div role="img" aria-label={`Games in each of the last 8 weeks, oldest first: ${r.weeks.join(", ")}`} className="flex h-[88px] items-end gap-2">
          {r.weeks.map((n, i) => (
            <span key={i} className={cn("flex-1 rounded-t-[5px]", i === 7 ? "bg-accent" : "bg-line-strong/35")} style={{ height: `${n ? Math.max(6, Math.round((n / weekMax) * 100)) : 3}%` }} />
          ))}
        </div>
        <p className="text-[0.8rem] text-muted">Games a week. Last 7 days: {r.weeks[7]!.toLocaleString()}.</p>
      </section>

      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 border-t border-line pt-3.5 text-[0.88rem]">
        {facts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="text-right tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      <p className="rounded-[12px] bg-sunk px-3 py-2.5 text-[0.8rem] text-muted">Not shown here: messages, answers, notes, photos, voice notes, scores, winners and anything from After Dark.</p>
    </aside>
  );
}
