"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * A card that slides in from the right over a list, so the list keeps its place. Closing goes back
 * to the list's own address. Escape closes it too.
 */
export function SidePanel({ label, closeHref, children }: { label: string; closeHref: string; children: ReactNode }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") router.push(closeHref, { scroll: false });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeHref, router]);

  return (
    <>
      <Link prefetch={false} href={closeHref} scroll={false} aria-label="Close" tabIndex={-1} className="fixed inset-0 z-[45] bg-black/40" />
      <div
        ref={box}
        role="dialog"
        aria-label={label}
        tabIndex={-1}
        className="fixed inset-y-0 right-0 z-[46] w-full max-w-[540px] overflow-y-auto border-l border-line bg-bg px-5 pb-[calc(32px+env(safe-area-inset-bottom))] pt-4 outline-none motion-safe:animate-[panel-in_.22s_ease-out] sm:px-6"
      >
        <div className="sticky top-0 z-[1] -mx-5 flex items-center justify-between bg-bg px-5 py-2 sm:-mx-6 sm:px-6">
          <p className="text-[0.85rem] font-semibold text-muted">{label}</p>
          <Link prefetch={false} href={closeHref} scroll={false} className="rounded-full border border-line px-3.5 py-1.5 text-[0.85rem] font-bold hover:border-line-strong">
            Close
          </Link>
        </div>
        {children}
      </div>
    </>
  );
}
