import { BOARD_PICTURES } from "./boards";

/** A picture of what the game really looks like inside, for its card, or null to use its drawing. */
export function pictureFor(id: string): string | null {
  if (id === "tank-yard") return "/games/tank/hero.webp";
  return BOARD_PICTURES.has(id) ? `/games/boards/${id}.webp` : null;
}
