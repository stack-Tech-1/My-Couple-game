import { BOARD_PICTURES } from "@/games/boards";
import { ICON_RATIO } from "@/games/icon-art";
import { lookFor } from "@/games/look";
import type { GameCategory } from "@/games/catalog";
import type { PosterData, PosterFace, PosterResult, ResultFamily } from "./styles";

/** Solo games with a painted scene of their own (and a character to stand in front of it). */
export const SOLO_SCENES: Record<string, { art: string; extra?: string }> = {
  "catch-am": { art: "/games/catch/market.webp", extra: "/games/catch/seller-win.webp" },
  "blend-am": { art: "/games/blend/table.webp", extra: "/games/blend/tailor-proud.webp" },
  "okada-rush": { art: "/games/okada/hero.webp" },
  "mama-put": { art: "/games/mama-put/scene.webp", extra: "/games/mama-put/cust-aunty-happy.webp" },
  reflex: { art: "/games/reflex/pitch.webp", extra: "/games/reflex/striker-kick.webp" },
  "tank-clash": { art: "/games/tank/hero.webp" },
};

const CARD_GAMES = new Set(["whot", "memory-match"]);
const ACTION = new Set(["tank-yard"]);

/** Which poster a game's result gets. */
export function resultFamily(gameId: string, players: number): ResultFamily {
  if (players >= 3) return "podium";
  if (CARD_GAMES.has(gameId)) return "cards";
  if (ACTION.has(gameId)) return "action";
  if (gameId === "ludo" || BOARD_PICTURES.has(gameId)) return "board";
  return "icon";
}

/** The game's own picture for its poster. */
function artFor(gameId: string, family: ResultFamily): string | null {
  if (family === "action") return gameId === "tank-yard" ? "/games/tank/hero.webp" : null;
  if (family === "board") return BOARD_PICTURES.has(gameId) ? `/games/boards/${gameId}.webp` : null;
  return ICON_RATIO[gameId] ? `/games/icons/${gameId}.webp` : null;
}

type Outcome = "win" | "tie" | "coop_win" | "coop_loss" | "complete" | "abandoned" | string | null;

/**
 * A two-or-more-player game's result as poster data. Written to be shared, so it names people
 * rather than saying "you". `scores` are the game's own points, by player id, when it has them.
 */
export function posterFromGame(g: {
  gameId: string;
  gameName: string;
  category: GameCategory;
  outcome: Outcome;
  winner: string | null;
  /** In play order. */
  players: { id: string; face: PosterFace }[];
  scores?: Record<string, number> | null;
  seed: string;
  /** Wins between these players in this game so far (for two players). */
  tally?: Record<string, number> | null;
}): PosterData {
  const family = resultFamily(g.gameId, g.players.length);
  const look = lookFor(g.gameId, g.category);
  const winner = g.players.find((p) => p.id === g.winner) ?? null;
  const others = g.players.filter((p) => p.id !== g.winner);
  const at = family === "cards" || family === "board" || family === "action" ? `at ${g.gameName}` : g.gameName;
  const both = g.players.map((p) => p.face.name).join(" and ");
  let headline: string;
  let line: string | null = null;
  switch (g.outcome) {
    case "win":
      headline = winner ? `${winner.face.name} won ${at}` : `${g.gameName}: game over`;
      line = others.length === 1 ? `${others[0]!.face.name} wants a rematch.` : `${others.length} others are after the crown.`;
      break;
    case "tie":
      headline = "Dead even";
      line = `${g.gameName}, ${both}`;
      break;
    case "coop_win":
      headline = "We did it, together";
      line = `${g.gameName}, ${both}`;
      break;
    case "coop_loss":
      headline = "So close, together";
      line = `${g.gameName}, ${both}. Again?`;
      break;
    default:
      headline = `We played ${g.gameName}`;
      line = both;
  }
  const scoreOf = (id: string) => (g.scores && typeof g.scores[id] === "number" ? String(g.scores[id]) : g.tally && typeof g.tally[id] === "number" ? `${g.tally[id]} ${g.tally[id] === 1 ? "win" : "wins"}` : null);
  // The podium: winner first, then by score if the game keeps one.
  const ranked = [...g.players].sort((a, b) => (a.id === g.winner ? -1 : b.id === g.winner ? 1 : (g.scores?.[b.id] ?? 0) - (g.scores?.[a.id] ?? 0)));
  const result: PosterResult = {
    family,
    headline,
    line,
    big: null,
    scores: family === "podium" ? [] : g.players.slice(0, 2).map((p) => ({ face: p.face, value: scoreOf(p.id), win: g.outcome === "win" && p.id === g.winner })),
    podium: family === "podium" ? ranked.slice(0, 3).map((p) => p.face) : undefined,
    art: artFor(g.gameId, family),
    bg: look.bg,
    ink: look.ink,
    accent: look.accent === "#e8563a" ? "#7a2414" : look.accent,
    footer: g.outcome === "win" && family !== "podium" ? "Think you can do better? PLAYAMAH.APP" : "Come and play us on PLAYAMAH.APP",
  };
  return {
    people: g.players.map((p) => p.face),
    level: null,
    headline,
    stats: [],
    rivalry: null,
    game: g.gameName,
    gameId: g.gameId,
    year: new Date().getFullYear(),
    photo: null,
    seed: g.seed,
    result,
  };
}

/**
 * A Solo score or challenge as poster data, in the game's own scene. Games without a painted scene
 * get no "This game" poster (result is null): the other styles suit them better.
 */
export function posterFromSolo(s: { gameId: string; gameName: string; face: PosterFace; headline: string; big: string | null; line: string | null; challenge: boolean; bg: string; ink: string; accent: string; seed: string }): PosterData {
  const scene = SOLO_SCENES[s.gameId];
  const result: PosterResult | null = scene
    ? { family: "scene", headline: s.challenge ? "Can you beat me?" : s.headline, line: s.line, big: s.big, scores: [{ face: s.face, value: null, win: false }], art: scene.art, extra: scene.extra ?? null, footer: s.challenge ? "Tap my link to take the challenge" : "Beat me on PLAYAMAH.APP" }
    : null;
  return { people: [s.face], level: null, headline: s.challenge ? s.headline : (s.big ?? s.headline), stats: s.big ? [{ value: s.big, label: s.line ?? "" }] : [], rivalry: null, game: s.gameName, gameId: s.gameId, year: new Date().getFullYear(), photo: null, seed: s.seed, result };
}
