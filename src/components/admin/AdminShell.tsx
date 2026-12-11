"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LogoMark } from "@/design/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { findPeople } from "@/lib/admin/actions";
import { cn } from "@/lib/cn";

const ICONS: Record<string, string> = {
  today: "M4 13h4l3-8 4 14 3-6h2",
  inbox: "M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6z",
  people: "M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M17 11.6a2.6 2.6 0 1 0 0-5.2M17 14.5c2.4 0 4 1.5 4.6 4",
  rooms: "M3 11 12 4l9 7v9H3zM9 20v-6h6v6",
  plus: "M12 3l2.6 5.6 6 .8-4.4 4.2 1.1 6L12 16.8 6.7 19.6l1.1-6L3.4 9.4l6-.8z",
  games: "M7 7h10a4 4 0 0 1 4 4v3a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4v-3a4 4 0 0 1 4-4ZM8 10.5v4M6 12.5h4M16 11h.01M17.5 14h.01",
  word: "M4 5h16M4 12h10M4 19h13",
  puzzle: "M4 4h7v3a2 2 0 1 0 4 0V4h5v16H4z",
  content: "M6 3h11a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 8h6M8 12h6",
  stickers: "M5 4h14v9l-6 7H5zM13 20v-5a2 2 0 0 1 2-2h4",
  announce: "M3 10v4h3l8 5V5L6 10zM18 9a4 4 0 0 1 0 6",
  log: "M5 4h14v16H5zM9 8h6M9 12h6M9 16h3",
  health: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4",
  back: "M15 6l-6 6 6 6",
};
function Ic({ name, className }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={cn("h-[18px] w-[18px] shrink-0", className)}>
      <path d={ICONS[name]} />
    </svg>
  );
}

type Item = { href: string; label: string; icon: string };
const GROUPS: { title: string; items: Item[] }[] = [
  { title: "Today", items: [{ href: "/admin", label: "Today", icon: "today" }, { href: "/admin/inbox", label: "Inbox", icon: "inbox" }] },
  {
    title: "People",
    items: [
      { href: "/admin/users", label: "Users", icon: "people" },
      { href: "/admin/rooms", label: "Friend rooms", icon: "rooms" },
      { href: "/admin/plus", label: "Plus and money", icon: "plus" },
    ],
  },
  {
    title: "Play",
    items: [
      { href: "/admin/games", label: "Games", icon: "games" },
      { href: "/admin/words", label: "Today's word", icon: "word" },
      { href: "/admin/fixam", label: "Puzzle", icon: "puzzle" },
      { href: "/admin/content", label: "Cards and questions", icon: "content" },
      { href: "/admin/stickers", label: "Stickers", icon: "stickers" },
    ],
  },
  {
    title: "Run the app",
    items: [
      { href: "/admin/announcements", label: "Announcements", icon: "announce" },
      { href: "/admin/activity", label: "Team log", icon: "log" },
      { href: "/admin/health", label: "Health", icon: "health" },
    ],
  },
];
const ALL = GROUPS.flatMap((g) => g.items);
const TABS: Item[] = [
  { href: "/admin", label: "Today", icon: "today" },
  { href: "/admin/users", label: "People", icon: "people" },
  { href: "/admin/inbox", label: "Inbox", icon: "inbox" },
  { href: "/admin/games", label: "Play", icon: "games" },
];
const isActive = (path: string, href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));

export function AdminShell({ inbox, online, health, children }: { inbox: number; online: number; health: number; children: ReactNode }) {
  const path = usePathname();
  const [palette, setPalette] = useState(false);
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [path]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const badge = (href: string) =>
    href === "/admin/inbox" && inbox ? (
      <span className="ml-auto rounded-full bg-accent px-1.5 text-[0.72rem] font-extrabold text-[#1c1416]">{inbox}</span>
    ) : href === "/admin/users" && online ? (
      <span className="ml-auto flex items-center gap-1.5 text-[0.75rem] font-bold text-[#7fd6a0]">
        <span aria-hidden className="h-2 w-2 rounded-full bg-[#5fcf8c] shadow-[0_0_0_3px_#5fcf8c33]" />
        {online}
        <span className="sr-only">on now</span>
      </span>
    ) : href === "/admin/health" && health ? (
      <span className="ml-auto rounded-full bg-accent px-1.5 text-[0.72rem] font-extrabold text-[#1c1416]">{health}</span>
    ) : null;

  const moreActive = !TABS.some((t) => isActive(path, t.href));

  return (
    <div className="admin-shell min-h-dvh">
      {/* The rail: every section, grouped. Laptops and tablets. */}
      <aside aria-label="Admin" className="fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col overflow-y-auto bg-[#1d1417] px-3 pb-4 pt-5 text-[#efe2d8] md:flex [html[data-theme=night]_&]:bg-[#0a0607]">
        <Link prefetch={false} href="/admin" className="flex items-center gap-2.5 rounded-md px-2 pb-4">
          <LogoMark size={26} />
          <span className="display text-[1.3rem]">Amah</span>
          <span className="rounded-full bg-accent px-2 py-0.5 text-[0.7rem] font-extrabold text-[#1c1416]">Admin</span>
        </Link>
        <button type="button" onClick={() => setPalette(true)} aria-label="Search pages and people (Ctrl K)" className="mx-1 mb-2 flex items-center gap-2 rounded-[12px] border border-white/15 bg-white/[0.07] px-3 py-2.5 text-left text-[0.88rem] text-[#a8948c] hover:bg-white/10">
          <Ic name="search" className="h-4 w-4" />
          Find anything
          <kbd className="ml-auto rounded-md border border-white/20 px-1.5 text-[0.68rem] font-bold">Ctrl K</kbd>
        </button>
        <nav aria-label="Admin sections" className="flex flex-col">
          {GROUPS.map((g) => (
            <div key={g.title}>
              <p className="px-3 pb-1 pt-4 text-[0.8rem] font-bold text-[#a8948c]">{g.title}</p>
              {g.items.map((l) => {
                const on = isActive(path, l.href);
                return (
                  <Link
                    prefetch={false}
                    key={l.href}
                    href={l.href}
                    aria-current={on ? "page" : undefined}
                    className={cn("flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-[0.93rem] font-semibold", on ? "bg-[#2f2125] shadow-[inset_3px_0_0_var(--accent)]" : "hover:bg-white/[0.06]")}
                  >
                    <Ic name={l.icon} className={on ? "" : "opacity-80"} />
                    {l.label}
                    {badge(l.href)}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="mt-auto flex items-center gap-2 border-t border-white/10 pt-3">
          <Link prefetch={false} href="/room" className="flex flex-1 items-center gap-2 rounded-[10px] px-3 py-2 text-[0.88rem] font-semibold text-[#cdbbb2] hover:bg-white/[0.06] hover:text-white">
            <Ic name="back" className="h-4 w-4" />
            My room
          </Link>
          <ThemeToggle className="text-[#efe2d8] hover:bg-white/10" />
        </div>
      </aside>

      {/* Phones: a slim top bar and a bottom bar of five. */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-[color-mix(in_srgb,var(--bg)_92%,transparent)] px-4 backdrop-blur-sm md:hidden">
        <Link prefetch={false} href="/admin" className="flex items-center gap-2">
          <LogoMark size={22} />
          <span className="rounded-full bg-fg px-2 py-0.5 text-[0.68rem] font-bold text-bg">Admin</span>
        </Link>
        <button type="button" onClick={() => setPalette(true)} aria-label="Search pages and people" className="ml-auto flex h-10 w-10 items-center justify-center rounded-full hover:bg-sunk">
          <Ic name="search" className="h-5 w-5" />
        </button>
        <ThemeToggle />
      </header>
      <nav aria-label="Admin sections" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 bg-[#1d1417] px-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] pt-1.5 md:hidden">
        {TABS.map((t) => {
          const on = isActive(path, t.href);
          return (
            <Link prefetch={false} key={t.href} href={t.href} aria-current={on ? "page" : undefined} className={cn("relative grid justify-items-center gap-0.5 rounded-[10px] py-1.5 text-[0.72rem] font-bold", on ? "bg-[#2f2125] text-white" : "text-[#a8948c]")}>
              <Ic name={t.icon} className="h-[22px] w-[22px]" />
              {t.label}
              {t.href === "/admin/inbox" && inbox ? <span className="absolute right-[18%] top-0.5 rounded-full bg-accent px-1.5 text-[0.68rem] text-[#1c1416]">{inbox}</span> : null}
            </Link>
          );
        })}
        <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className={cn("grid justify-items-center gap-0.5 rounded-[10px] py-1.5 text-[0.72rem] font-bold", more || moreActive ? "bg-[#2f2125] text-white" : "text-[#a8948c]")}>
          <Ic name="more" className="h-[22px] w-[22px]" />
          More
        </button>
      </nav>
      {more ? (
        <div className="fixed inset-0 z-[35] bg-black/40 md:hidden" onClick={() => setMore(false)}>
          <div className="absolute inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] max-h-[70dvh] overflow-y-auto rounded-t-[22px] bg-raised p-4" onClick={(e) => e.stopPropagation()}>
            {GROUPS.map((g) => (
              <div key={g.title} className="mb-3">
                <p className="px-1 pb-1 text-[0.8rem] font-bold text-muted">{g.title}</p>
                <div className="grid grid-cols-2 gap-2">
                  {g.items.map((l) => (
                    <Link prefetch={false} key={l.href} href={l.href} className={cn("flex items-center gap-2 rounded-[12px] border border-line px-3 py-2.5 text-[0.9rem] font-semibold", isActive(path, l.href) && "border-line-strong")}>
                      <Ic name={l.icon} />
                      {l.label}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            <Link prefetch={false} href="/room" className="mt-1 block px-1 text-[0.9rem] font-semibold underline underline-offset-2">
              Back to my room
            </Link>
          </div>
        </div>
      ) : null}

      <main className="mx-auto max-w-[1320px] px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-6 sm:px-8 md:ml-[248px] md:pb-24 md:pt-8 lg:px-10">{children}</main>
      {palette ? <Palette onClose={() => setPalette(false)} /> : null}
    </div>
  );
}

type Hit = { key: string; label: string; sub: string; href: string };

/** Ctrl K: jump to any section, or to a person by name or email. */
function Palette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [people, setPeople] = useState<Hit[]>([]);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) return setPeople([]);
    let live = true;
    const t = setTimeout(async () => {
      const res = await findPeople(s);
      if (live && res.ok) setPeople(res.data.map((p) => ({ key: p.email, label: p.name || p.email, sub: p.name ? p.email : "Person", href: `/admin/users?email=${encodeURIComponent(p.email)}` })));
    }, 220);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);

  const pages = useMemo(() => ALL.filter((p) => p.label.toLowerCase().includes(q.trim().toLowerCase())).map((p) => ({ key: p.href, label: p.label, sub: "Page", href: p.href })), [q]);
  const hits = [...pages, ...people];
  useEffect(() => setSel(0), [q]);

  const go = useCallback(
    (h: Hit | undefined) => {
      if (!h) return;
      onClose();
      router.push(h.href);
    },
    [onClose, router],
  );

  return (
    <div className="fixed inset-0 z-[60] grid place-items-start justify-center bg-black/45 px-4 pt-[12vh]" onClick={onClose}>
      <div role="dialog" aria-label="Search pages and people" className="w-full max-w-[560px] overflow-hidden rounded-[18px] border border-line bg-raised shadow-xl" onClick={(e) => e.stopPropagation()}>
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            else if (e.key === "ArrowDown") (e.preventDefault(), setSel((s) => Math.min(hits.length - 1, s + 1)));
            else if (e.key === "ArrowUp") (e.preventDefault(), setSel((s) => Math.max(0, s - 1)));
            else if (e.key === "Enter") go(hits[sel]);
          }}
          placeholder="A page, a name or an email"
          aria-label="Find a page or a person"
          className="w-full border-b border-line bg-transparent px-5 py-4 text-[1.05rem] outline-none"
        />
        <ul className="max-h-[50dvh] overflow-y-auto p-1.5" role="listbox" aria-label="Results">
          {hits.map((h, i) => (
            <li key={h.key} role="option" aria-selected={i === sel}>
              <button type="button" onMouseEnter={() => setSel(i)} onClick={() => go(h)} className={cn("flex w-full items-center justify-between gap-3 rounded-[10px] px-3 py-2.5 text-left", i === sel && "bg-sunk")}>
                <span className="truncate font-semibold">{h.label}</span>
                <span className="shrink-0 truncate text-[0.82rem] text-muted">{h.sub}</span>
              </button>
            </li>
          ))}
          {!hits.length ? <li className="px-3 py-3 text-[0.9rem] text-muted">{q.trim().length < 2 ? "Type at least two letters to find a person." : "Nothing matches."}</li> : null}
        </ul>
      </div>
    </div>
  );
}
