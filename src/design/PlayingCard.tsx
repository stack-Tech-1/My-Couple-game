"use client";

import { motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * A two-sided card that flips with weight. Used by Whot, Memory Match,
 * Truth or Dare and anything else that deals.
 */
export function PlayingCard({
  faceUp,
  front,
  back,
  width = 88,
  ratio = 1.42,
  onClick,
  label,
  selected,
  disabled,
  className,
}: {
  faceUp: boolean;
  front: ReactNode;
  back?: ReactNode;
  width?: number;
  ratio?: number;
  onClick?: () => void;
  label: string;
  selected?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const Tag = onClick ? motion.button : motion.div;

  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      disabled={onClick ? disabled : undefined}
      // Interactive cards are named by visually hidden text (the faces are decorative); static ones are images.
      aria-label={onClick ? undefined : label}
      role={onClick ? undefined : "img"}
      aria-pressed={onClick && selected !== undefined ? selected : undefined}
      className={cn("relative shrink-0 [perspective:900px] disabled:cursor-not-allowed", className)}
      style={{ width, height: width * ratio }}
      animate={{ y: selected ? -14 : 0 }}
      whileHover={onClick && !disabled && !reduce ? { y: selected ? -16 : -6 } : undefined}
      whileTap={onClick && !disabled && !reduce ? { scale: 0.97 } : undefined}
      transition={{ type: "spring", stiffness: 420, damping: 28 }}
    >
      {onClick ? <span className="sr-only">{label}</span> : null}
      <motion.div
        className="relative h-full w-full"
        style={{ transformStyle: "preserve-3d" }}
        initial={false}
        animate={{ rotateY: faceUp ? 0 : 180 }}
        transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 160, damping: 18, mass: 1.2 }}
      >
        <div
          aria-hidden
          className="absolute inset-0 overflow-hidden rounded-[10px] border-[1.5px] border-ink bg-[#fbf7f1] text-ink shadow-[0_2px_0_rgba(28,20,22,.35)]"
          style={{ backfaceVisibility: "hidden" }}
        >
          {front}
        </div>
        <div
          aria-hidden
          className="absolute inset-0 overflow-hidden rounded-[10px] border-[1.5px] border-ink shadow-[0_2px_0_rgba(28,20,22,.35)]"
          style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
        >
          {back ?? <CardBack />}
        </div>
      </motion.div>
    </Tag>
  );
}

/**
 * The back of every card: wine red with fine gold line-work and the infinity mark, painted
 * (scripts/art/build-posters.mjs → /games/cards/back.webp). Cropped a little, so the card's own
 * rounded edge frames it.
 */
export function CardBack() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/games/cards/back.webp" alt="" aria-hidden draggable={false} className="h-full w-full scale-[1.06] object-cover" />
  );
}
