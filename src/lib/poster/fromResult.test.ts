import { describe, expect, it } from "vitest";
import { posterFromGame, posterFromSolo, resultFamily } from "./fromResult";
import { POSTER_STYLES, posterSvg, stylesFor, defaultStyle } from "./styles";

const ada = { name: "Ada", motif: "fig", hue: 340 };
const tunde = { name: "Tunde", motif: "fig", hue: 30 };

describe("a poster for every game", () => {
  it("each game gets its family's look", () => {
    expect(resultFamily("whot", 2)).toBe("cards");
    expect(resultFamily("ludo", 2)).toBe("board");
    expect(resultFamily("chess", 2)).toBe("board");
    expect(resultFamily("tank-yard", 2)).toBe("action");
    expect(resultFamily("how-well", 2)).toBe("icon");
    expect(resultFamily("whot", 4)).toBe("podium");
  });

  it("names the winner, never says 'you', and comes first in the picker", () => {
    const d = posterFromGame({ gameId: "whot", gameName: "Whot", category: "competitive" as never, outcome: "win", winner: "t", players: [{ id: "t", face: tunde }, { id: "a", face: ada }], seed: "s" });
    expect(d.result!.headline).toBe("Tunde won at Whot");
    expect(d.result!.line).toBe("Ada wants a rematch.");
    expect(defaultStyle(d)).toBe("result");
    expect(stylesFor(d)[0]).toBe("result");
    expect(posterSvg("result", d)).toContain("/games/cards/whot20.webp");
  });

  it("a team win says 'we', and scores show when the game keeps them", () => {
    const d = posterFromGame({ gameId: "how-well", gameName: "How Well Do You Know Me", category: "personal" as never, outcome: "win", winner: "a", players: [{ id: "a", face: ada }, { id: "t", face: tunde }], scores: { a: 9, t: 7 }, seed: "s" });
    expect(d.result!.scores.map((s) => s.value)).toEqual(["9", "7"]);
    const co = posterFromGame({ gameId: "in-sync", gameName: "In Sync", category: "coop" as never, outcome: "coop_win", winner: null, players: [{ id: "a", face: ada }, { id: "t", face: tunde }], seed: "s" });
    expect(co.result!.headline).toBe("We did it, together");
  });

  it("Solo games without a painted scene keep the other styles", () => {
    const withScene = posterFromSolo({ gameId: "catch-am", gameName: "Catch Am", face: ada, headline: "Beat Ada", big: "48", line: null, challenge: true, bg: "#fff", ink: "#eee", accent: "#000", seed: "s" });
    expect(withScene.result!.family).toBe("scene");
    const without = posterFromSolo({ gameId: "zobo-sort", gameName: "Zobo Sort", face: ada, headline: "Ada's new best", big: "Level 12", line: null, challenge: false, bg: "#fff", ink: "#eee", accent: "#000", seed: "s" });
    expect(without.result).toBeNull();
    expect(stylesFor(without)).not.toContain("result");
  });

  it("every style still draws", () => {
    const d = posterFromGame({ gameId: "word-duel", gameName: "Word Duel", category: "competitive" as never, outcome: "win", winner: "a", players: [{ id: "a", face: ada }, { id: "t", face: tunde }, { id: "x", face: ada }], seed: "s" });
    for (const s of POSTER_STYLES) expect(posterSvg(s, d)).toMatch(/^<svg[\s\S]*<\/svg>$/);
  });
});
