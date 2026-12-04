import { describe, expect, it } from "vitest";
import { POSTER_STYLES, defaultStyle, stylesFor, filmTitle, fitSize, numberWord, posterSvg, type PosterData } from "./styles";

const base: PosterData = {
  people: [{ name: "Ada", motif: "bloom", hue: 12 }, { name: "Tobi", motif: "comet", hue: 200 }],
  level: { number: 6, name: "Soulmates" },
  headline: null,
  stats: [{ value: "47", label: "days in a row" }, { value: "128", label: "games together" }],
  rivalry: { label: "Wins", scores: [31, 27] },
  game: "Whot",
  year: 2026,
  photo: null,
  seed: "x",
};

describe("share posters", () => {
  it("offers Our place only with a room, and Game night only with a score between two", () => {
    expect(stylesFor(base)).not.toContain("ourplace");
    expect(stylesFor(base)).toContain("gamenight");
    expect(stylesFor({ ...base, place: { have: ["sofa", "rug"], total: 26, level: 6 } })).toContain("ourplace");
    expect(stylesFor({ ...base, rivalry: null })).not.toContain("gamenight");
    const room = posterSvg("ourplace", { ...base, place: { have: ["sofa", "rug", "certificate"], total: 26, level: 6 } });
    expect(room).toContain("asset:/place/sofa.webp");
    expect(room).toContain("Level 6");
    expect(posterSvg("gamenight", { ...base, gameId: "whot" })).toContain("asset:/games/boards/whot.webp");
  });

  it("draws every style, for a couple, one person, and with a photo", () => {
    const solo: PosterData = { ...base, people: [base.people[0]!], level: null, headline: "New best: 2,400", rivalry: null };
    const photo: PosterData = { ...base, photo: "data:image/jpeg;base64,AAAA" };
    for (const d of [base, solo, photo])
      for (const s of POSTER_STYLES) {
        const svg = posterSvg(s, d);
        expect(svg.startsWith("<svg")).toBe(true);
        expect(svg.endsWith("</svg>")).toBe(true);
        expect(svg.toLowerCase()).toContain("playamah.app");
      }
    expect(posterSvg("nollywood", photo)).toContain("data:image/jpeg");
    // Every style is drawn on its own painted plate, fetched in as a picture ("This game" uses the game's own art).
    for (const s of POSTER_STYLES.filter((x) => x !== "result")) expect(posterSvg(s, base)).toContain(`asset:/posters/${s}.webp`);
  });

  it("escapes names, so a name can never break the picture or inject anything", () => {
    const d: PosterData = { ...base, people: [{ name: `<script>alert("x")</script>`, motif: "fig", hue: 1 }, { name: "Tobi & Co", motif: "x", hue: 2 }] };
    for (const s of POSTER_STYLES) {
      const svg = posterSvg(s, d);
      expect(svg.toLowerCase()).not.toContain("<script");
      expect(svg.toLowerCase()).toContain("&lt;script&gt;");
      expect(svg).not.toMatch(/Tobi & Co|TOBI & CO/);
    }
  });

  it("picks a sensible first style and shrinks long text to fit", () => {
    expect(defaultStyle({ ...base, photo: "data:x", rivalry: null })).toBe("nollywood");
    expect(defaultStyle(base)).toBe("nollywood");
    expect(defaultStyle({ ...base, rivalry: null, place: { have: ["sofa"], total: 26, level: 6 } })).toBe("ourplace");
    expect(defaultStyle({ ...base, rivalry: null })).toBe("cloth");
    expect(defaultStyle({ ...base, rivalry: null, people: [base.people[0]!] })).toBe("danfo");
    expect(fitSize("ADA", 220, 940, 0.78)).toBe(220);
    expect(fitSize("A VERY LONG NAME INDEED", 220, 940, 0.78)).toBeLessThan(60);
    expect(numberWord(6)).toBe("Six");
    expect(numberWord(31)).toBe("31");
    expect(filmTitle("Whot")).toBe("Whot Battle");
    expect(filmTitle("Riddle Me This")).toBe("Riddle Me This Palava");
  });
});
