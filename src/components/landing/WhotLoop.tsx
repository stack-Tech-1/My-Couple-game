"use client";

import { useEffect, useRef, useState } from "react";

/** The still is frame 45 of the loop, so the video takes over from it without a jump. */
const STILL_AT = 44 / 24;

/**
 * The Whot 20 slapping onto the pile: a 3 second loop, silent. The still shows first; the video
 * only loads for people who haven't asked for less motion or less data, and pauses off screen.
 */
export function WhotLoop() {
  const ref = useRef<HTMLVideoElement>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType ?? "")) return;

    let seen = false;
    const ready = () => {
      v.currentTime = STILL_AT;
      v.play().then(() => setLive(true)).catch(() => {});
    };
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return v.pause();
      if (!seen) {
        seen = true;
        v.src = "/landing/whot-loop.mp4";
        v.addEventListener("loadeddata", ready, { once: true });
        v.load();
      } else if (v.readyState >= 2) v.play().catch(() => {});
    });
    io.observe(v);
    return () => {
      io.disconnect();
      v.removeEventListener("loadeddata", ready);
    };
  }, []);

  return (
    <div aria-hidden className="cut relative aspect-[4/5] w-full overflow-hidden bg-[#120a0a]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/landing/whot-loop-540.webp"
        srcSet="/landing/whot-loop-540.webp 540w, /landing/whot-loop-1080.webp 1080w"
        sizes="(min-width: 1024px) 460px, 92vw"
        width={1080}
        height={1350}
        alt=""
        fetchPriority="high"
        className="absolute inset-0 h-full w-full object-cover"
      />
      <video
        ref={ref}
        muted
        loop
        playsInline
        preload="none"
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${live ? "opacity-100" : "opacity-0"}`}
      />
    </div>
  );
}
