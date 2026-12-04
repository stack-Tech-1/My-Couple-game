import { AVATAR_MOTIFS, type AvatarMotif } from "@/design/Avatar";
import { PLACE_ITEMS } from "@/lib/engage/place";
import { ROOM_H, ROOM_W, SPOTS, certificateBox, placeLayers } from "@/components/place/place-layout";
import { RATIO } from "@/components/place/place-art";
import { BOARD_PICTURES } from "@/games/boards";

/**
 * Share posters in four styles, each drawn as an SVG (1080 by 1920, WhatsApp Status size) and
 * turned into a picture on the phone. Pure: the same data always gives the same poster.
 *
 *  - danfo: chrome bus lettering on painted yellow metal, a red banner, a saying.
 *  - owambe: an invitation, gold on emerald velvet, for big moments.
 *  - nollywood: a film poster for the rivalry under a spotlight, with the stats as credits.
 *  - ourplace: the couple's own painted room on handmade paper, and some things in it.
 *  - gamenight: the real board of the game they play most, and the all-time score.
 *  - cloth: indigo embossed card, a sewn-on patch for the level, the streak as beads.
 *
 * The textures (painted metal, velvet, paper...) are pictures in /public/posters, made from
 * AI art sheets (scripts/art/build-posters.mjs). The SVG refers to them as "asset:/path"; the
 * phone swaps those for the pictures themselves before drawing (components/poster/render.ts).
 */
export const POSTER_W = 1080;
export const POSTER_H = 1920;
export const POSTER_STYLES = ["result", "ourplace", "gamenight", "cloth", "nollywood", "owambe", "danfo"] as const;
export type PosterStyle = (typeof POSTER_STYLES)[number];
export const STYLE_NAMES: Record<PosterStyle, string> = { result: "This game", ourplace: "Our place", gamenight: "Game night", cloth: "The cloth", nollywood: "Nollywood", owambe: "Owambe", danfo: "Danfo" };

export type PosterFace = { name: string; motif: string; hue: number };
export type PosterStat = { value: string; label: string };

/**
 * One game's result, for the "This game" poster, dressed in that game's own look:
 *  - cards: the real cards fanned on a wine card table (Whot, Memory Match);
 *  - board: the game's painted board on a lamp-lit table (Ludo, Chess, Ayo…);
 *  - icon: the game's painted icon on its own colour (the couple games);
 *  - action: the game's own scene with chrome lettering (Tank Clash);
 *  - podium: a stage and a podium, for games of three or more;
 *  - scene: a Solo game's own scene, for a score or a challenge.
 */
export type ResultFamily = "cards" | "board" | "icon" | "action" | "podium" | "scene";
export type PosterResult = {
  family: ResultFamily;
  /** "Tunde won at Whot", "We think alike", "Can you beat me?" */
  headline: string;
  /** A line under it: "Rematch coming.", "caught in Catch Am, 21 in a row". */
  line: string | null;
  /** A big number: "9/10", "48". */
  big: string | null;
  /** Up to two people with their score, the winner marked. */
  scores: { face: PosterFace; value: string | null; win: boolean }[];
  /** Games of three or more: first, second, third. */
  podium?: PosterFace[];
  /** The game's picture: its icon, board or scene. */
  art?: string | null;
  /** A second picture on top (a Solo character). */
  extra?: string | null;
  /** The icon poster's colours. */
  bg?: string;
  ink?: string;
  accent?: string;
  /** The footer line. */
  footer: string;
};
export type PosterData = {
  /** One person (Solo, friend rooms) or two (a couple). */
  people: PosterFace[];
  /** "Level 6" and "Soulmates", or a score headline for Solo. */
  level: { number: number; name: string } | null;
  /** The big moment in a few words when there's no level: "New best: 2,400 points". */
  headline: string | null;
  /** Up to three numbers. */
  stats: PosterStat[];
  /** A rivalry: what is counted ("Wins") and the two scores, in the order of `people`. */
  rivalry: { label: string; scores: [number, number] } | null;
  /** The game this is about (Solo) or the one they play most. */
  game: string | null;
  /** That game's id, for its board picture (Game night). */
  gameId?: string | null;
  /** A couple's Our place: what's in it (the Our place poster). */
  place?: { have: string[]; total: number; level: number } | null;
  /** Days in a row together (the Cloth poster's beads). */
  streak?: number;
  year: number;
  /** A photo the person chose (data URL). Nollywood only; never leaves the phone. */
  photo: string | null;
  /** Varies the sayings and quotes between people, but not between renders. */
  seed: string;
  /** A single game's result (the "This game" poster). */
  result?: PosterResult | null;
};

// ---- helpers ------------------------------------------------------------------------------------

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Rough width of `text` at `size` in a font whose average letter is `factor` of the size. */
const widthOf = (text: string, size: number, factor: number) => [...text].length * size * factor;
/** The biggest size, up to `size`, at which `text` fits in `max` pixels. */
export const fitSize = (text: string, size: number, max: number, factor: number) => Math.max(18, Math.min(size, Math.floor(max / Math.max(1, [...text].length * factor))));

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
const pickFrom = <T,>(xs: readonly T[], seed: string) => xs[hash(seed) % xs.length]!;

const NUMBER_WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen", "Twenty"];
export const numberWord = (n: number) => NUMBER_WORDS[n] ?? String(n);

const first = (d: PosterData) => d.people[0]?.name ?? "Me";
const second = (d: PosterData) => d.people[1]?.name ?? null;
/** "Ada & Tobi", or just "Ada". */
export const namesOf = (d: PosterData, join = " & ") => (second(d) ? `${first(d)}${join}${second(d)}` : first(d));
const levelLine = (d: PosterData) => (d.level ? `Level ${d.level.number}: ${d.level.name}` : (d.headline ?? "On Amah"));

/** An Amah avatar as SVG: tinted disc, outline, the person's motif. */
export function avatarSvg(p: PosterFace, cx: number, cy: number, r: number, ring?: { color: string; width: number }): string {
  const path = AVATAR_MOTIFS[(p.motif in AVATAR_MOTIFS ? p.motif : "fig") as AvatarMotif];
  const s = (r * 1.16) / 24;
  return `<g>
    ${ring ? `<circle cx="${cx}" cy="${cy}" r="${r + ring.width / 2}" fill="${ring.color}"/>` : ""}
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="hsl(${p.hue} 52% 86%)" stroke="hsl(${p.hue} 40% 28%)" stroke-width="${Math.max(3, r * 0.03)}"/>
    <g transform="translate(${cx - 12 * s} ${cy - 12 * s}) scale(${s})"><path d="${path}" fill="none" stroke="hsl(${p.hue} 45% 24%)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></g>
  </g>`;
}

const svgOpen = (bg: string, defs = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${POSTER_W}" height="${POSTER_H}" viewBox="0 0 ${POSTER_W} ${POSTER_H}"><defs>${defs}</defs><rect width="${POSTER_W}" height="${POSTER_H}" fill="${bg}"/>`;

const text = (x: number, y: number, s: string, attrs: string) => `<text x="${x}" y="${y}" ${attrs}>${esc(s)}</text>`;

/** A painted background plate, filling the poster. */
const plate = (name: string) => `<image href="asset:/posters/${name}.webp" x="0" y="0" width="${POSTER_W}" height="${POSTER_H}" preserveAspectRatio="xMidYMid slice"/>`;
/** A picture from /public, swapped for the real thing before drawing. */
const picture = (path: string, x: number, y: number, w: number, h: number, extra = "") => `<image href="asset:${esc(path)}" x="${x}" y="${y}" width="${w}" height="${h}" ${extra}/>`;

/** Shared effects: chrome and gold lettering, a soft drop shadow, gold medal rims. */
const FX = `<linearGradient id="chrome" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbfbf6"/><stop offset=".38" stop-color="#c3c7ca"/><stop offset=".52" stop-color="#6c7176"/><stop offset=".7" stop-color="#dfe2e3"/><stop offset="1" stop-color="#868b90"/></linearGradient>
  <linearGradient id="goldv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2b8"/><stop offset=".35" stop-color="#e8c25a"/><stop offset=".55" stop-color="#a8761f"/><stop offset=".75" stop-color="#f3d684"/><stop offset="1" stop-color="#8a5a12"/></linearGradient>
  <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff4c8"/><stop offset=".45" stop-color="#c9952e"/><stop offset=".8" stop-color="#7a5512"/><stop offset="1" stop-color="#e6c36a"/></linearGradient>
  <filter id="drop" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="10" stdDeviation="8" flood-color="#000" flood-opacity=".45"/></filter>`;

/** An avatar as a glossy medallion: a gold rim, the face, and a highlight. */
function medal(p: PosterFace, cx: number, cy: number, r: number): string {
  return `<g filter="url(#drop)"><circle cx="${cx}" cy="${cy}" r="${r * 1.12}" fill="url(#rim)"/>${avatarSvg(p, cx, cy, r)}<ellipse cx="${cx - r * 0.3}" cy="${cy - r * 0.42}" rx="${r * 0.45}" ry="${r * 0.2}" fill="#fff" opacity=".35"/></g>`;
}
/** Chrome letters with a coloured drop, like a painted bus or a film title. */
const chrome = (x: number, y: number, s: string, attrs: string, drop: string, d = 8) =>
  text(x + d, y + d, s, `${attrs} fill="${drop}"`) + text(x, y, s, `${attrs} fill="url(#chrome)" stroke="#161616" stroke-width="5" paint-order="stroke"`);

// ---- danfo --------------------------------------------------------------------------------------

const SAYINGS = ["No shaking", "Love na teamwork", "We move", "Enjoy your life", "God's time is the best", "No food for lazy man", "Slow and steady", "Who no play no win"];

function danfo(d: PosterData): string {
  const Y = "#f7c600";
  const K = "#111111";
  const R = "#d6261d";
  const saying = pickFrom(SAYINGS, d.seed);
  const out: string[] = [svgOpen(Y, FX), plate("danfo")];
  // A black band across the top carries the name.
  out.push(`<rect y="0" width="1080" height="86" fill="${K}"/>`);
  out.push(text(540, 58, "AMAH", `text-anchor="middle" font-family="Bungee" font-size="36" letter-spacing="14" fill="${Y}"`));
  out.push(text(540, 250, saying.toUpperCase(), `text-anchor="middle" font-family="Bungee" font-size="${fitSize(saying, 52, 900, 0.72)}" letter-spacing="3" fill="${K}"`));
  // The names, painted big with a red drop shadow.
  const names = d.people.map((p) => p.name.toUpperCase());
  const lines = names.length === 2 ? [names[0]!, "&", names[1]!] : [names[0]!];
  let y = names.length === 2 ? 440 : 760;
  for (const line of lines) {
    const amp = line === "&";
    const size = amp ? 150 : fitSize(line, 220, 940, 0.78);
    out.push(chrome(540, y, line, `text-anchor="middle" font-family="Alfa Slab One" font-size="${size}"`, R));
    y += amp ? 190 : size * 0.95;
  }
  // The red banner.
  const banner = levelLine(d).toUpperCase();
  out.push(`<g transform="rotate(-3 540 1010)"><rect x="90" y="925" width="900" height="150" fill="${K}"/><rect x="78" y="913" width="900" height="150" fill="${R}" stroke="${K}" stroke-width="8"/>`);
  out.push(text(528, 1010, banner, `text-anchor="middle" dominant-baseline="middle" font-family="Alfa Slab One" font-size="${fitSize(banner, 64, 820, 0.62)}" fill="#fff7d0"`) + "</g>");
  // Stat panels.
  const stats = d.stats.slice(0, 2);
  stats.forEach((s, i) => {
    const x = 70 + i * 480;
    out.push(`<rect x="${x}" y="1140" width="${stats.length === 1 ? 940 : 460}" height="230" rx="24" fill="${K}" fill-opacity=".92" stroke="${Y}" stroke-width="6"/>`);
    out.push(text(x + 36, 1270, s.value, `font-family="Bungee" font-size="${fitSize(s.value, 120, 390, 0.78)}" fill="${Y}"`));
    out.push(text(x + 36, 1335, s.label.toUpperCase(), `font-family="Bungee" font-size="${fitSize(s.label, 34, 390, 0.7)}" fill="#ffffff"`));
  });
  if (d.rivalry && d.people.length === 2) {
    const [a, b] = d.rivalry.scores;
    const lead = a === b ? "LEVEL" : `${(a > b ? names[0] : names[1])!.slice(0, 10)} LEADS`;
    out.push(`<rect x="70" y="1395" width="940" height="160" rx="24" fill="${K}" fill-opacity=".92" stroke="${Y}" stroke-width="6"/>`);
    out.push(text(110, 1490, d.rivalry.label.toUpperCase().slice(0, 12), `font-family="Bungee" font-size="${fitSize(d.rivalry.label, 40, 260, 0.75)}" fill="#ffffff"`));
    out.push(text(540, 1515, `${a} : ${b}`, `text-anchor="middle" font-family="Bungee" font-size="100" fill="${Y}"`));
    out.push(text(980, 1490, lead, `text-anchor="end" font-family="Bungee" font-size="${fitSize(lead, 30, 250, 0.7)}" fill="#ffffff"`));
  }
  out.push(text(540, 1660, `"${pickFrom(SAYINGS.filter((s) => s !== saying), d.seed + "b")}"`, `text-anchor="middle" font-family="Alfa Slab One" font-size="54" fill="${K}"`));
  // Number plate.
  out.push(`<rect x="190" y="1730" width="700" height="110" rx="16" fill="#ffffff" stroke="${K}" stroke-width="6"/>`);
  out.push(text(225, 1778, "LAGOS", `font-family="Bungee" font-size="24" fill="#0a7a3c"`) + text(225, 1808, "AMAH", `font-family="Bungee" font-size="24" fill="#0a7a3c"`));
  out.push(text(860, 1804, "PLAYAMAH.APP", `text-anchor="end" font-family="Bungee" font-size="46" letter-spacing="2" fill="${K}"`));
  out.push("</svg>");
  return out.join("");
}

// ---- owambe -------------------------------------------------------------------------------------

const GOLD = `<linearGradient id="gold" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9a6b1f"/><stop offset=".28" stop-color="#f9e08a"/><stop offset=".5" stop-color="#c9952e"/><stop offset=".68" stop-color="#fff1b8"/><stop offset="1" stop-color="#a8761f"/></linearGradient>`;

function owambe(d: PosterData): string {
  const out: string[] = [svgOpen("#06402f", `${GOLD}${FX}`), plate("owambe")];
  const two = d.people.length === 2;
  out.push(text(540, 330, two ? "The families of" : "The family of", `text-anchor="middle" font-family="Playfair Display" font-style="italic" font-weight="600" font-size="52" fill="#e8d39b"`));
  const names = namesOf(d);
  out.push(text(540, 540, names, `text-anchor="middle" font-family="Pinyon Script" font-size="${fitSize(names, 170, 740, 0.42)}" fill="url(#gold)"`));
  const announce = d.level ? (two ? "joyfully announce that they have reached" : "joyfully announces reaching") : two ? "joyfully announce" : "joyfully announces";
  out.push(text(540, 740, announce, `text-anchor="middle" font-family="Playfair Display" font-style="italic" font-weight="600" font-size="${fitSize(announce, 50, 900, 0.46)}" fill="#e8d39b"`));
  const big = d.level ? `LEVEL ${numberWord(d.level.number).toUpperCase()}` : (d.headline ?? "A NEW BEST").toUpperCase();
  out.push(text(540, 930, big, `text-anchor="middle" font-family="Playfair Display" font-weight="700" font-size="${fitSize(big, 150, 900, 0.68)}" letter-spacing="6" fill="url(#gold)"`));
  if (d.level) {
    const nm = d.level.name.toUpperCase();
    const w = Math.min(860, widthOf(nm, 52, 0.95) + 110);
    out.push(`<rect x="${540 - w / 2}" y="985" width="${w}" height="96" rx="48" fill="url(#gold)"/>`);
    out.push(text(540, 1050, nm, `text-anchor="middle" font-family="Manrope" font-weight="800" font-size="${fitSize(nm, 52, w - 80, 0.95)}" letter-spacing="10" fill="#062e22"`));
  }
  out.push(`<line x1="140" y1="1170" x2="940" y2="1170" stroke="#d6ad55" stroke-opacity=".55" stroke-width="3"/>`);
  out.push(text(540, 1250, "Order of events", `text-anchor="middle" font-family="Playfair Display" font-style="italic" font-weight="600" font-size="44" fill="#e8d39b"`));
  const events = [...d.stats.map((s) => `${s.value} ${s.label}`), ...(d.rivalry && d.people.length === 2 ? [`${d.rivalry.label}: ${d.people[0]!.name} ${d.rivalry.scores[0]}, ${d.people[1]!.name} ${d.rivalry.scores[1]}`] : [])].slice(0, 4);
  events.forEach((e, i) => out.push(text(540, 1340 + i * 68, e, `text-anchor="middle" font-family="Manrope" font-weight="700" font-size="${fitSize(e, 40, 820, 0.55)}" fill="#f4e2b0"`)));
  out.push(text(540, 1700, pickFrom(["Aso-ebi optional. Jollof plenty.", "Small chops will be served.", "Dress code: your best agbada.", "Spraying is allowed."], d.seed), `text-anchor="middle" font-family="Playfair Display" font-style="italic" font-weight="600" font-size="40" fill="#cdb57a"`));
  out.push(text(540, 1800, "PLAYAMAH.APP", `text-anchor="middle" font-family="Manrope" font-weight="800" font-size="40" letter-spacing="6" fill="url(#gold)"`));
  out.push("</svg>");
  return out.join("");
}

// ---- nollywood ----------------------------------------------------------------------------------

const FILM_TITLES: Record<string, string> = {
  Whot: "Whot Battle",
  Ludo: "Ludo Loyalty",
  Ayo: "Ayo Assassins",
  Chess: "Checkmate in Ikeja",
  Draughts: "King Me, Lagos",
  "Connect Four": "Four Corners",
  "X and O": "X Marks the Heart",
  "Box Am": "Box Am Gidigba",
  "Naija Landlord": "Landlord of Lekki",
  "Spell Am": "Spell Am Well",
  "Word Duel": "Word of Honour",
  "Mama Put": "Mama Put Millionaire",
  "Okada Rush": "Okada Rush Hour",
  "Pump Am": "Pump Am Again",
  "Smash": "Smash Hit",
  "Catch": "Catch Me If You Can",
  "Mosquito Wahala": "Night of the Mosquito",
  "Zobo Sort": "The Zobo Code",
};
export const filmTitle = (game: string | null) => (game ? (FILM_TITLES[game] ?? `${game} Palava`) : "Love and Wahala");
const QUOTES = ["Dem no won gree for each other.", "I laughed, I cried, I asked for a rematch.", "Two people. One phone. No peace.", "The rivalry of the year.", "Better than my landlord's generator."];
const BY = ["THE WHOLE COMPOUND", "THEIR GROUP CHAT", "THE NEIGHBOURS", "MAMA PUT CUSTOMERS", "EVERY AUNTY AT THE PARTY"];

function nollywood(d: PosterData): string {
  const defs = `<radialGradient id="glow" cx=".5" cy=".34" r=".7"><stop offset="0" stop-color="#c2321f"/><stop offset=".45" stop-color="#5a1210"/><stop offset=".8" stop-color="#120708"/></radialGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#120708" stop-opacity="0"/><stop offset="1" stop-color="#120708"/></linearGradient>`;
  const out: string[] = [svgOpen("#120708", `${defs}${FX}`), plate("nollywood")];
  out.push(text(540, 130, "★★★★★", `text-anchor="middle" font-family="Anton" font-size="46" letter-spacing="12" fill="#f2c94c"`));
  const starring = `${namesOf(d, " & ").toUpperCase()} IN`;
  out.push(text(540, 200, starring, `text-anchor="middle" font-family="Anton" font-size="${fitSize(starring, 42, 900, 0.5)}" letter-spacing="8" fill="#e9d7c9"`));
  // The stars of the film.
  if (d.photo) {
    out.push(`<clipPath id="ph"><circle cx="540" cy="620" r="330"/></clipPath><image href="${esc(d.photo)}" x="210" y="290" width="660" height="660" preserveAspectRatio="xMidYMid slice" clip-path="url(#ph)"/>`);
  } else if (d.people.length === 2) {
    out.push(medal(d.people[0]!, 400, 640, 220) + medal(d.people[1]!, 690, 660, 220));
  } else out.push(medal(d.people[0]!, 540, 640, 260));
  const title = filmTitle(d.game).toUpperCase();
  const words = title.split(" ");
  const split = words.length >= 2 ? [words.slice(0, Math.ceil(words.length / 2)).join(" "), words.slice(Math.ceil(words.length / 2)).join(" ")] : [title];
  split.forEach((line, i) => {
    const size = fitSize(line, 230, 980, 0.46);
    out.push(chrome(540, 1180 + i * 210, line, `text-anchor="middle" font-family="Anton" font-size="${size}"`, "#c2321f", 7));
  });
  const qy = split.length === 2 ? 1520 : 1340;
  out.push(text(540, qy, `"${pickFrom(QUOTES, d.seed)}"`, `text-anchor="middle" font-family="Playfair Display" font-style="italic" font-weight="600" font-size="44" fill="#f2c94c"`));
  out.push(text(540, qy + 64, pickFrom(BY, d.seed + "q"), `text-anchor="middle" font-family="Anton" font-size="28" letter-spacing="6" fill="#b79c8f"`));
  // The credits block: the stats, in tiny condensed caps.
  const credits = [
    ["STARRING", namesOf(d, " AND ").toUpperCase()],
    ...(d.level ? [["LEVEL", `${d.level.number} ${d.level.name.toUpperCase()}`]] : d.headline && !d.stats.length ? [["FEATURING", d.headline.toUpperCase()]] : []),
    ...d.stats.slice(0, 3).map((s) => [s.value, s.label.toUpperCase()]),
    ...(d.rivalry ? [["SCORE", `${d.rivalry.scores[0]} TO ${d.rivalry.scores[1]}`]] : []),
  ];
  const line1 = credits.slice(0, 3).map(([k, v]) => `${k} ${v}`).join("  /  ");
  const line2 = credits.slice(3).map(([k, v]) => `${k} ${v}`).join("  /  ");
  out.push(text(540, qy + 160, line1, `text-anchor="middle" font-family="Anton" font-size="${fitSize(line1, 32, 920, 0.42)}" letter-spacing="2" fill="#e9d7c9"`));
  if (line2) out.push(text(540, qy + 206, line2, `text-anchor="middle" font-family="Anton" font-size="${fitSize(line2, 32, 920, 0.42)}" letter-spacing="2" fill="#e9d7c9"`));
  out.push(text(540, 1860, "NOW SHOWING ON PLAYAMAH.APP", `text-anchor="middle" font-family="Anton" font-size="44" letter-spacing="10" fill="#f2c94c"`));
  out.push("</svg>");
  return out.join("");
}

// ---- our place ----------------------------------------------------------------------------------

/** Which picture shows an earned thing on its own (cushions show on the sofa, and so on). */
const ITEM_ART: Record<string, string> = { cushions: "sofa-cushions", books: "shelf-full", bookshelf: "shelf", photo2: "photos", plant_mid: "plant-2", plant_big: "plant-3", plant_flower: "plant-4" };
const itemArt = (id: string) => ITEM_ART[id] ?? SPOTS[id]?.art ?? id;

function ourplace(d: PosterData): string {
  const ink = "#2a1d17";
  const soft = "#8a6a52";
  const place = d.place ?? { have: [], total: PLACE_ITEMS.length, level: d.level?.number ?? 1 };
  const out: string[] = [svgOpen("#f6ecd9", FX), plate("ourplace")];
  const names = namesOf(d);
  out.push(text(190, 330, names, `font-family="Fraunces" font-weight="800" font-size="${fitSize(names, 76, 520, 0.56)}" fill="${ink}"`));
  out.push(text(190, 378, d.people.length === 2 ? "Our place. We filled it ourselves." : "My place on Amah.", `font-family="Manrope" font-weight="700" font-size="30" fill="${soft}"`));
  if (d.people.length === 2) out.push(medal(d.people[0]!, 820, 300, 44) + medal(d.people[1]!, 900, 318, 44));
  else out.push(medal(d.people[0]!, 880, 310, 50));
  // The room itself, in a wooden frame: the painting, then every earned thing in its spot.
  const rx = 190, ry = 430, rw = 700, k = rw / ROOM_W, rh = ROOM_H * k;
  out.push(`<rect x="${rx - 16}" y="${ry - 16}" width="${rw + 32}" height="${rh + 32}" rx="6" fill="#6b3f1f" filter="url(#drop)"/>`);
  out.push(`<clipPath id="room"><rect x="${rx}" y="${ry}" width="${rw}" height="${rh}"/></clipPath><g clip-path="url(#room)">`);
  out.push(picture("/place/room-day.webp", rx, ry, rw, rh, 'preserveAspectRatio="none"'));
  for (const l of placeLayers(place.have)) out.push(picture(`/place/${l.art}.webp`, rx + l.x * k, ry + l.y * k, l.w * k, l.h * k, 'preserveAspectRatio="none"'));
  const cert = certificateBox(place.have);
  if (cert) out.push(text(rx + (cert.x + cert.w / 2) * k, ry + (cert.y + cert.h / 2) * k + 8, `Level ${place.level}`, `text-anchor="middle" font-family="Fraunces" font-weight="800" font-size="22" fill="#f4dc8c"`));
  out.push("</g>");
  const count = place.have.length;
  out.push(text(540, ry + rh + 62, `${count} of ${place.total} things, every one earned together`, `text-anchor="middle" font-family="Playfair Display" font-style="italic" font-weight="600" font-size="32" fill="${soft}"`));
  // Three of the things in it: the hardest-won ones (the list goes from easy to hard).
  const shown = PLACE_ITEMS.filter((i) => place.have.includes(i.id)).slice(-3).reverse();
  if (shown.length) {
    out.push(text(190, 1030, "IN OUR PLACE", `font-family="Manrope" font-weight="800" font-size="24" letter-spacing="6" fill="#b5852a"`));
    shown.forEach((item, i) => {
      const x = 190 + i * 242, y = 1052, w = 216, h = 236;
      out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="#fffaf0" fill-opacity=".9"/>`);
      const art = itemArt(item.id);
      const r = RATIO[art] ?? 1;
      const ih = Math.min(110, 170 / r), iw = ih * r;
      out.push(picture(`/place/${art}.webp`, x + (w - iw) / 2, y + 22, iw, ih, 'preserveAspectRatio="none"'));
      const nm = item.name.replace(/^(A|An|Your|The) /, "");
      out.push(text(x + w / 2, y + 172, nm.charAt(0).toUpperCase() + nm.slice(1), `text-anchor="middle" font-family="Manrope" font-weight="800" font-size="${fitSize(nm, 28, w - 24, 0.55)}" fill="${ink}"`));
      out.push(text(x + w / 2, y + 206, `for ${item.how}`, `text-anchor="middle" font-family="Manrope" font-weight="600" font-size="${fitSize("for " + item.how, 20, w - 24, 0.52)}" fill="${soft}"`));
    });
  }
  // The numbers.
  const boxes = [...(d.level ? [{ value: String(d.level.number), label: `Level: ${d.level.name}` }] : []), ...d.stats].slice(0, 3);
  const bw = (700 - (boxes.length - 1) * 18) / Math.max(1, boxes.length);
  boxes.forEach((b, i) => {
    const x = 190 + i * (bw + 18);
    out.push(`<rect x="${x}" y="1330" width="${bw}" height="170" rx="12" fill="${ink}"/>`);
    out.push(text(x + bw / 2, 1415, b.value, `text-anchor="middle" font-family="Fraunces" font-weight="800" font-size="${fitSize(b.value, 76, bw - 30, 0.6)}" fill="#f0a928"`));
    out.push(text(x + bw / 2, 1468, b.label, `text-anchor="middle" font-family="Manrope" font-weight="800" font-size="${fitSize(b.label, 26, bw - 24, 0.56)}" fill="#f6ecd9"`));
  });
  out.push(text(540, 1610, "PLAYAMAH.APP", `text-anchor="middle" font-family="Manrope" font-weight="800" font-size="30" letter-spacing="8" fill="${soft}"`));
  out.push("</svg>");
  return out.join("");
}

// ---- game night ---------------------------------------------------------------------------------

function gamenight(d: PosterData): string {
  const wine = "#6b1e2b";
  const card = "#f3ead8";
  const out: string[] = [svgOpen("#d98a9a", FX), plate("gamenight")];
  const game = d.game ?? "Game night";
  out.push(`<rect x="80" y="110" width="${Math.min(920, Math.max(520, widthOf(game, 110, 0.56) + 80))}" height="200" rx="16" fill="${card}" filter="url(#drop)"/>`);
  out.push(text(120, 168, "GAME NIGHT AT OURS", `font-family="Manrope" font-weight="800" font-size="28" letter-spacing="5" fill="#a0464f"`));
  out.push(text(120, 275, game, `font-family="Fraunces" font-weight="800" font-size="${fitSize(game, 110, 840, 0.56)}" fill="${wine}"`));
  // The real board.
  out.push(`<rect x="80" y="350" width="920" height="620" rx="22" fill="${card}" filter="url(#drop)"/>`);
  const board = d.gameId && BOARD_PICTURES.has(d.gameId) ? `/games/boards/${d.gameId}.webp` : null;
  out.push(`<clipPath id="board"><rect x="115" y="385" width="850" height="550" rx="14"/></clipPath>`);
  if (board) out.push(`<g clip-path="url(#board)">${picture(board, 115, 385, 850, 550, 'preserveAspectRatio="xMidYMid slice"')}</g>`);
  else out.push(picture("/games/cards/back.webp", 300, 440, 300, 440, 'transform="rotate(-6 450 660)"') + picture("/games/cards/back.webp", 480, 440, 300, 440, 'transform="rotate(7 630 660)"'));
  // The all-time score.
  out.push(`<rect x="80" y="1020" width="920" height="380" rx="24" fill="#163d2c" stroke="#c9952e" stroke-width="6" filter="url(#drop)"/>`);
  out.push(text(540, 1090, "ALL-TIME SCORE", `text-anchor="middle" font-family="Manrope" font-weight="800" font-size="30" letter-spacing="8" fill="#e6d39a"`));
  const [p0, p1] = d.people;
  const [a, b] = d.rivalry?.scores ?? [0, 0];
  if (p0) out.push(medal(p0, 220, 1220, 72) + text(220, 1350, p0.name, `text-anchor="middle" font-family="Manrope" font-weight="800" font-size="${fitSize(p0.name, 34, 230, 0.58)}" fill="#f3efe3"`));
  if (p1) out.push(medal(p1, 860, 1220, 72) + text(860, 1350, p1.name, `text-anchor="middle" font-family="Manrope" font-weight="800" font-size="${fitSize(p1.name, 34, 230, 0.58)}" fill="#f3efe3"`));
  const big = Math.min(150, Math.floor(400 / Math.max(3, `${a}${b}`.length * 0.62 + 1.4)));
  out.push(`<text x="540" y="1268" text-anchor="middle" font-family="Fraunces" font-weight="800" font-size="${big}" fill="url(#goldv)">${a}<tspan font-size="${Math.round(big * 0.4)}" dx="14" dy="-6">to</tspan><tspan dx="14" dy="6">${b}</tspan></text>`);
  const line = p0 && p1 ? (a === b ? (a ? "Dead level. Rematch tonight?" : "No winner yet. Watch this space.") : a > b ? `${p0.name} is ahead. ${p1.name} wants a rematch.` : `${p1.name} is ahead. ${p0.name} wants a rematch.`) : "Who's next?";
  out.push(`<rect x="80" y="1450" width="920" height="130" rx="16" fill="${card}" filter="url(#drop)"/>`);
  out.push(text(540, 1532, line, `text-anchor="middle" font-family="Playfair Display" font-style="italic" font-weight="600" font-size="${fitSize(line, 46, 860, 0.46)}" fill="${wine}"`));
  out.push(`<rect x="370" y="1700" width="340" height="70" rx="35" fill="${wine}"/>`);
  out.push(text(540, 1746, "PLAYAMAH.APP", `text-anchor="middle" font-family="Manrope" font-weight="800" font-size="28" letter-spacing="6" fill="#f5c9a8"`));
  out.push("</svg>");
  return out.join("");
}

// ---- the cloth ----------------------------------------------------------------------------------

function cloth(d: PosterData): string {
  const indigo = "#1f2a5c";
  const defs = `${FX}<radialGradient id="bead" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#ff8a95"/><stop offset=".45" stop-color="#d0213a"/><stop offset="1" stop-color="#6e0c1a"/></radialGradient>
    <radialGradient id="bead-off" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fffaf0"/><stop offset=".6" stop-color="#e8dcc2"/><stop offset="1" stop-color="#a8977a"/></radialGradient>`;
  const out: string[] = [svgOpen(indigo, defs), plate("cloth")];
  if (d.people.length === 2) out.push(medal(d.people[0]!, 470, 250, 82) + medal(d.people[1]!, 610, 250, 82));
  else out.push(medal(d.people[0]!, 540, 250, 92));
  const names = namesOf(d);
  out.push(text(540, 455, names, `text-anchor="middle" font-family="Fraunces" font-weight="800" font-size="${fitSize(names, 86, 900, 0.55)}" fill="#fff8f0" filter="url(#drop)"`));
  // The sewn-on patch.
  out.push(`<rect x="90" y="540" width="900" height="580" rx="6" fill="#f4ead6" filter="url(#drop)"/><rect x="114" y="564" width="852" height="532" rx="4" fill="none" stroke="#c4ae82" stroke-width="4" stroke-dasharray="16 11"/>`);
  out.push(text(540, 650, d.level ? "WE REACHED" : "ON AMAH", `text-anchor="middle" font-family="Manrope" font-weight="800" font-size="32" letter-spacing="9" fill="#b5852a"`));
  const big = d.level ? `Level ${d.level.number}` : (d.headline ?? "On Amah");
  out.push(text(540, 850, big, `text-anchor="middle" font-family="Fraunces" font-weight="800" font-size="${fitSize(big, 200, 800, 0.55)}" fill="${indigo}"`));
  if (d.level) out.push(text(540, 950, d.level.name, `text-anchor="middle" font-family="Playfair Display" font-style="italic" font-weight="600" font-size="${fitSize(d.level.name, 84, 760, 0.46)}" fill="#b8233b"`));
  const facts = d.stats.filter((x) => !/in a row/.test(x.label)).slice(0, 2).map((x) => `${x.value} ${x.label}`).join("  ·  ");
  if (facts) {
    const w = Math.min(820, widthOf(facts, 34, 0.55) + 80);
    out.push(`<rect x="${540 - w / 2}" y="1000" width="${w}" height="70" rx="4" fill="#efe2c6" stroke="#c4ae82" stroke-width="2"/>`);
    out.push(text(540, 1046, facts, `text-anchor="middle" font-family="Manrope" font-weight="700" font-size="${fitSize(facts, 34, w - 40, 0.55)}" fill="${indigo}"`));
  }
  // The streak, as waist beads: one for each of the last seven days in a row.
  const streak = Math.max(0, d.streak ?? 0);
  out.push(`<path d="M70 1240 Q540 1340 1010 1240" fill="none" stroke="#d9c38f" stroke-width="5"/>`);
  for (let i = 0; i < 7; i++) {
    const x = 160 + i * 126.7;
    const y = 1240 + Math.sin((i / 6) * Math.PI) * 50;
    out.push(`<circle cx="${x}" cy="${y}" r="44" fill="url(#${i < Math.min(streak, 7) ? "bead" : "bead-off"})" filter="url(#drop)"/>`);
  }
  const say = streak > 1 ? `${streak} days in a row, together` : d.people.length === 2 ? "Every day we both show up, a bead" : "Every day I show up, a bead";
  out.push(text(540, 1450, say, `text-anchor="middle" font-family="Playfair Display" font-style="italic" font-weight="600" font-size="${fitSize(say, 54, 900, 0.46)}" fill="#e9e2f7"`));
  out.push(text(540, 1800, "PLAYAMAH.APP", `text-anchor="middle" font-family="Manrope" font-weight="800" font-size="32" letter-spacing="8" fill="#c9d2f2"`));
  out.push("</svg>");
  return out.join("");
}

// ---- this game ----------------------------------------------------------------------------------

/** A medal with the name under it, and the score above it if there is one. */
function scorer(p: { face: PosterFace; value: string | null; win: boolean }, cx: number, cy: number, r: number, ink: string): string {
  const out = [medal(p.face, cx, cy, r)];
  if (p.win) out.push(picture("/together/crown.webp", cx - r * 0.75, cy - r * 2.05, r * 1.5, r * 1.1));
  out.push(text(cx, cy + r + 62, p.face.name, `text-anchor="middle" font-family="Manrope" font-weight="800" font-size="${fitSize(p.face.name, 40, r * 3.2, 0.58)}" fill="${ink}"`));
  if (p.value) out.push(text(cx, cy + r + 128, p.value, `text-anchor="middle" font-family="Fraunces" font-weight="800" font-size="56" fill="${ink}"`));
  return out.join("");
}

const footerPill = (label: string, bg: string, ink: string) => {
  const w = Math.min(960, widthOf(label, 30, 0.6) + 110);
  return `<rect x="${540 - w / 2}" y="1760" width="${w}" height="84" rx="42" fill="${bg}"/>` + text(540, 1814, label, `text-anchor="middle" font-family="Manrope" font-weight="800" font-size="${fitSize(label, 30, w - 60, 0.6)}" fill="${ink}"`);
};
const mark = (y: number, fill: string) => text(540, y, "AMAH", `text-anchor="middle" font-family="Manrope" font-weight="800" font-size="40" letter-spacing="16" fill="${fill}"`);

function resultCards(d: PosterData, r: PosterResult): string {
  const out: string[] = [svgOpen("#3a0b16", FX), plate("plates/cards"), mark(130, "#f4d48a")];
  // Three cards fanned in the middle of the table: a back, a face, the Whot 20 (or backs, for Memory Match).
  const whot = d.gameId === "whot";
  const card = (x: number, rot: number, inner: string) => `<g transform="rotate(${rot} ${x + 150} 980)" filter="url(#drop)"><clipPath id="c${rot}"><rect x="${x}" y="360" width="300" height="430" rx="24"/></clipPath><g clip-path="url(#c${rot})">${inner}</g><rect x="${x}" y="360" width="300" height="430" rx="24" fill="none" stroke="#1c1416" stroke-width="5"/></g>`;
  const back = (x: number) => picture("/games/cards/back.webp", x - 12, 348, 324, 454, 'preserveAspectRatio="xMidYMid slice"');
  const face = (x: number) => picture("/games/cards/face.webp", x, 360, 300, 430, 'preserveAspectRatio="xMidYMid slice"') + text(x + 34, 430, "14", 'font-family="Playfair Display" font-weight="700" font-size="56" fill="#5b1a2b"') + `<circle cx="${x + 150}" cy="575" r="62" fill="#5b1a2b"/>`;
  out.push(card(230, -16, back(230)));
  out.push(card(390, 0, whot ? face(390) : back(390)));
  out.push(card(550, 16, whot ? picture("/games/cards/whot20.webp", 538, 348, 324, 454, 'preserveAspectRatio="xMidYMid slice"') : back(550)));
  out.push(text(540, 1010, r.headline, `text-anchor="middle" font-family="Playfair Display" font-weight="900" font-size="${fitSize(r.headline, 96, 900, 0.5)}" fill="url(#goldv)" filter="url(#drop)"`));
  if (r.line) out.push(text(540, 1085, r.line, `text-anchor="middle" font-family="Manrope" font-weight="700" font-size="${fitSize(r.line, 40, 880, 0.55)}" fill="#f3e6cf"`));
  pair(out, r, 1390, "#fff3da");
  out.push(footerPill(r.footer, "#c9a24a", "#3a0b16"));
  out.push("</svg>");
  return out.join("");
}

/** Two scorers side by side, or one in the middle. */
function pair(out: string[], r: PosterResult, cy: number, ink: string) {
  const [a, b] = r.scores;
  if (a && b) out.push(scorer(a, 330, cy, 92, ink) + scorer(b, 750, cy, 92, ink));
  else if (a) out.push(scorer(a, 540, cy, 100, ink));
}

function resultBoard(d: PosterData, r: PosterResult): string {
  const out: string[] = [svgOpen("#2a160c", FX), plate("plates/wood"), mark(120, "#f3d684")];
  const ludo = d.gameId === "ludo";
  const art = ludo ? "/games/ludo/luxe-board.webp" : (r.art ?? (d.gameId && BOARD_PICTURES.has(d.gameId) ? `/games/boards/${d.gameId}.webp` : null));
  if (art) {
    const [w, h] = ludo ? [760, 760] : [920, 600];
    const x = 540 - w / 2, y = ludo ? 180 : 250;
    out.push(`<clipPath id="board"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="26"/></clipPath><g filter="url(#drop)"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="26" fill="#f3ead8"/><g clip-path="url(#board)">${picture(art, x, y, w, h, 'preserveAspectRatio="xMidYMid slice"')}</g></g>`);
  }
  const ty = ludo ? 1060 : 1000;
  out.push(`<rect x="80" y="${ty - 110}" width="920" height="${r.line ? 210 : 150}" rx="20" fill="#f3ead8" filter="url(#drop)"/>`);
  out.push(text(540, ty, r.headline, `text-anchor="middle" font-family="Playfair Display" font-weight="900" font-size="${fitSize(r.headline, 84, 840, 0.58)}" fill="#1e5b3a"`));
  if (r.line) out.push(text(540, ty + 66, r.line, `text-anchor="middle" font-family="Manrope" font-weight="700" font-size="${fitSize(r.line, 38, 840, 0.55)}" fill="#5c4a2e"`));
  pair(out, r, ludo ? 1440 : 1400, "#fbeed6");
  out.push(footerPill(r.footer, "#f3d684", "#2a160c"));
  out.push("</svg>");
  return out.join("");
}

function resultIcon(_d: PosterData, r: PosterResult): string {
  const bg = r.bg ?? "#f2bda4", ink = r.ink ?? "#e6a588", wine = r.accent ?? "#5b1a2b";
  const defs = `${FX}<pattern id="dots" width="96" height="96" patternUnits="userSpaceOnUse"><circle cx="24" cy="24" r="13" fill="${ink}"/></pattern><radialGradient id="halo" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fffaf0" stop-opacity=".95"/><stop offset="1" stop-color="#fffaf0" stop-opacity="0"/></radialGradient>`;
  const out: string[] = [svgOpen(bg, defs), `<rect width="${POSTER_W}" height="${POSTER_H}" fill="url(#dots)" opacity=".6"/>`, mark(130, wine)];
  out.push(`<ellipse cx="540" cy="560" rx="420" ry="360" fill="url(#halo)"/>`);
  if (r.art) out.push(picture(r.art, 210, 260, 660, 600, 'preserveAspectRatio="xMidYMid meet" filter="url(#drop)"'));
  out.push(`<rect x="70" y="920" width="940" height="${r.scores.length ? 800 : 560}" rx="48" fill="#fffbf3" opacity=".92"/>`);
  let y = 1080;
  if (r.big) {
    out.push(text(540, y + 40, r.big, `text-anchor="middle" font-family="Fraunces" font-weight="800" font-size="${fitSize(r.big, 190, 820, 0.6)}" fill="${wine}"`));
    y += 150;
  }
  out.push(text(540, y, r.headline, `text-anchor="middle" font-family="Playfair Display" font-weight="900" font-size="${fitSize(r.headline, 84, 840, 0.58)}" fill="${wine}"`));
  if (r.line) out.push(text(540, y + 66, r.line, `text-anchor="middle" font-family="Manrope" font-weight="700" font-size="${fitSize(r.line, 38, 840, 0.55)}" fill="${wine}" opacity=".8"`));
  if (r.scores.length) pair(out, r, y + 330, wine);
  out.push(footerPill(r.footer, wine, "#fff3e6"));
  out.push("</svg>");
  return out.join("");
}

function resultAction(_d: PosterData, r: PosterResult): string {
  const defs = `${FX}<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1426" stop-opacity=".55"/><stop offset=".22" stop-color="#1b1426" stop-opacity="0"/><stop offset=".75" stop-color="#1b1426" stop-opacity="0"/><stop offset="1" stop-color="#1b1426"/></linearGradient>`;
  const out: string[] = [svgOpen("#1b1426", defs)];
  if (r.art) out.push(picture(r.art, 0, 0, POSTER_W, 1100, 'preserveAspectRatio="xMidYMid slice"'));
  out.push(`<rect width="${POSTER_W}" height="1100" fill="url(#fade)"/>`, mark(130, "#fff3da"));
  out.push(chrome(540, 1180, r.headline, `text-anchor="middle" font-family="Fraunces" font-weight="900" font-size="${fitSize(r.headline, 96, 900, 0.55)}"`, "#b0601a", 7));
  if (r.line) out.push(text(540, 1260, r.line, `text-anchor="middle" font-family="Manrope" font-weight="700" font-size="${fitSize(r.line, 40, 880, 0.55)}" fill="#e9e2f7"`));
  pair(out, r, 1500, "#fff3da");
  out.push(footerPill(r.footer, "#f2b13a", "#1b1426"));
  out.push("</svg>");
  return out.join("");
}

function resultPodium(d: PosterData, r: PosterResult): string {
  const out: string[] = [svgOpen("#2b1240", FX), plate("plates/stage"), mark(130, "#ffd65c")];
  out.push(text(540, 300, r.headline, `text-anchor="middle" font-family="Playfair Display" font-weight="900" font-size="${fitSize(r.headline, 92, 920, 0.5)}" fill="url(#goldv)" filter="url(#drop)"`));
  if (r.line) out.push(text(540, 375, r.line, `text-anchor="middle" font-family="Manrope" font-weight="700" font-size="${fitSize(r.line, 40, 900, 0.55)}" fill="#f3e6ff"`));
  // The podium: silver left, gold middle, bronze right (as painted).
  out.push(picture("/together/podium.webp", 120, 1060, 840, 440, 'preserveAspectRatio="xMidYMid meet" filter="url(#drop)"'));
  const [p1, p2, p3] = r.podium ?? [];
  const spot = (p: PosterFace | undefined, cx: number, cy: number, rr: number, place: string) => {
    if (!p) return;
    out.push(medal(p, cx, cy, rr));
    out.push(text(cx, cy + rr + 60, p.name, `text-anchor="middle" font-family="Manrope" font-weight="800" font-size="${fitSize(p.name, 38, rr * 3, 0.58)}" fill="#fff8f0"`));
    out.push(text(cx, cy - rr - 24, place, `text-anchor="middle" font-family="Fraunces" font-weight="800" font-size="40" fill="#ffd65c"`));
  };
  spot(p1, 540, 760, 110, "1st");
  if (p1) out.push(picture("/together/crown.webp", 540 - 85, 560, 170, 125));
  spot(p2, 290, 900, 86, "2nd");
  spot(p3, 790, 930, 80, "3rd");
  out.push(text(540, 1640, d.game ?? "", `text-anchor="middle" font-family="Fraunces" font-weight="800" font-size="${fitSize(d.game ?? "", 64, 900, 0.55)}" fill="#fff8f0"`));
  out.push(footerPill(r.footer, "#ffd65c", "#2b1240"));
  out.push("</svg>");
  return out.join("");
}

function resultScene(_d: PosterData, r: PosterResult): string {
  const out: string[] = [svgOpen("#3a1a08", FX)];
  if (r.art) out.push(picture(r.art, 0, 0, POSTER_W, POSTER_H, 'preserveAspectRatio="xMidYMid slice"'));
  out.push(mark(110, "#ffffff"));
  out.push(`<rect x="70" y="200" width="940" height="${r.big ? 560 : 400}" rx="44" fill="#fff6e2" stroke="#3a1a08" stroke-width="8" filter="url(#drop)"/>`);
  out.push(text(540, 320, r.headline, `text-anchor="middle" font-family="Playfair Display" font-weight="900" font-size="${fitSize(r.headline, 86, 860, 0.5)}" fill="#b3261e"`));
  let y = 320;
  if (r.big) {
    out.push(text(540, y + 230, r.big, `text-anchor="middle" font-family="Fraunces" font-weight="800" font-size="${fitSize(r.big, 230, 800, 0.6)}" fill="#3a1a08"`));
    y += 230;
  }
  if (r.line) out.push(text(540, y + 100, r.line, `text-anchor="middle" font-family="Manrope" font-weight="700" font-size="${fitSize(r.line, 40, 860, 0.55)}" fill="#3a1a08"`));
  if (r.extra) out.push(picture(r.extra, 520, 1000, 600, 760, 'preserveAspectRatio="xMidYMax meet" filter="url(#drop)"'));
  const [a] = r.scores;
  if (a) out.push(medal(a.face, 230, 1500, 110) + text(230, 1680, a.face.name, `text-anchor="middle" font-family="Manrope" font-weight="800" font-size="${fitSize(a.face.name, 44, 360, 0.58)}" fill="#fff" stroke="#3a1a08" stroke-width="6" paint-order="stroke"`));
  out.push(footerPill(r.footer, "#3a1a08", "#fff6e2"));
  out.push("</svg>");
  return out.join("");
}

const RESULT_DRAW: Record<ResultFamily, (d: PosterData, r: PosterResult) => string> = { cards: resultCards, board: resultBoard, icon: resultIcon, action: resultAction, podium: resultPodium, scene: resultScene };

function result(d: PosterData): string {
  return d.result ? RESULT_DRAW[d.result.family](d, d.result) : danfo(d);
}

const DRAW: Record<PosterStyle, (d: PosterData) => string> = { result, danfo, owambe, nollywood, ourplace, gamenight, cloth };

export function posterSvg(style: PosterStyle, d: PosterData): string {
  return DRAW[style](d);
}

/** The styles that suit this poster: Our place needs a couple's room, Game night a score. */
export function stylesFor(d: PosterData): PosterStyle[] {
  return POSTER_STYLES.filter((s) => (s !== "result" || !!d.result) && (s !== "ourplace" || !!d.place) && (s !== "gamenight" || (!!d.rivalry && d.people.length === 2)));
}

/** The style that suits the moment best, shown first. */
export function defaultStyle(d: PosterData): PosterStyle {
  if (d.result) return "result";
  if (d.photo || d.rivalry) return "nollywood";
  if (d.place) return "ourplace";
  if (d.level && d.people.length === 2) return "cloth";
  return "danfo";
}
