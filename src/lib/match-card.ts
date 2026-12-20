// Link-preview card of a match detail (WhatsApp, Messenger, Facebook): 1200×630 JPEG on the club navy
// like the scoreboard – both crests, the score (or the kick-off time), the competition, the period
// scores and the date, with the tricolour stripe at the bottom. Text is drawn as outlines from the
// site's own fonts (@fontsource, opentype.js), so the card looks the same on any build machine.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import opentype from "opentype.js";
import sharp from "sharp";
import { logoFileOf } from "./current";
import { TEAM, initials } from "./format";
import type { MatchView } from "./model";
import { versionOf } from "./version";

const W = 1200;
const H = 630;
const NAVY = "#2e2d6e";
const MUTED = "#c9cbe8";
const OUR_LOGO = "src/assets/brand/hc-lany-logo.jpg";
const RESULT_COLOR = { w: "#16794a", l: "#b42318", d: "#5d6283" } as const;

const require = createRequire(import.meta.url);
type Font = opentype.Font;
/** A @fontsource weight as [basic latin, latin-ext] (Czech letters live in latin-ext). */
const fontset = (family: string, weight: number): Font[] => ["latin", "latin-ext"].map((subset) => {
  const file = require.resolve(`@fontsource/${family}/files/${family}-${subset}-${weight}-normal.woff`);
  const buf = readFileSync(file);
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
});
let fonts: { display: Font[]; displayBold: Font[]; text: Font[] } | null = null;
export const loadFonts = () => (fonts ??= {
  display: fontset("barlow-condensed", 700),
  displayBold: fontset("barlow-condensed", 800),
  text: fontset("barlow", 500),
});

interface TextOpts { size: number; tracking?: number }
/** Glyphs of the text, each from the first font of the set that has it. */
const glyphs = (set: Font[], text: string, { size, tracking = 0 }: TextOpts) => {
  let x = 0;
  return {
    items: [...text].map((ch) => {
      const font = set.find((f) => f.charToGlyphIndex(ch) > 0) ?? set[0]!;
      const glyph = font.charToGlyph(ch);
      const at = x;
      x += ((glyph.advanceWidth ?? 0) * size) / font.unitsPerEm + tracking;
      return { glyph, at };
    }),
    width: Math.max(0, x - tracking),
  };
};
const textWidth = (set: Font[], text: string, opts: TextOpts) => glyphs(set, text, opts).width;
/** SVG path of the text centred on cx, baseline y. */
export const textPath = (set: Font[], text: string, cx: number, y: number, fill: string, opts: TextOpts) => {
  const { items, width } = glyphs(set, text, opts);
  const left = cx - width / 2;
  const d = items.map(({ glyph, at }) => glyph.getPath(left + at, y, opts.size).toPathData(1)).join("");
  return `<path d="${d}" fill="${fill}"/>`;
};
/** The largest size up to `size` at which the text fits `max` px. */
const fit = (set: Font[], text: string, size: number, max: number) => {
  const w = textWidth(set, text, { size });
  return w > max ? Math.floor((size * max) / w) : size;
};

const CREST = 232;
const CREST_Y = 150;
const SIDE_X = [255, W - 255] as const;

const logoFile = (team: string): string | null => {
  if (team === TEAM || /^HC Lány\b/.test(team)) return OUR_LOGO;
  const file = logoFileOf(team);
  const path = file ? `src/assets/gamestats/logos/${file}` : null;
  return path && existsSync(path) ? path : null;
};

/** A crest as in the scoreboard: the logo on a white disc, else the initials on a ringed disc. */
const crest = async (team: string, cx: number) => {
  const file = logoFile(team);
  const left = Math.round(cx - CREST / 2);
  if (!file) {
    const f = loadFonts();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CREST}" height="${CREST}"><circle cx="${CREST / 2}" cy="${CREST / 2}" r="${CREST / 2 - 3}" fill="#45447f" stroke="${MUTED}" stroke-width="5"/>${textPath(f.displayBold, initials(team), CREST / 2, CREST / 2 + 34, "#fff", { size: 96 })}</svg>`;
    return [{ input: Buffer.from(svg), left, top: CREST_Y }];
  }
  const inner = Math.round(CREST * 0.7);
  const logo = await sharp(file).resize(inner, inner, { fit: "contain", background: "#ffffff" }).flatten({ background: "#ffffff" }).toBuffer();
  const disc = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${CREST}" height="${CREST}"><circle cx="${CREST / 2}" cy="${CREST / 2}" r="${CREST / 2}" fill="#fff"/></svg>`);
  const offset = Math.round((CREST - inner) / 2);
  return [{ input: disc, left, top: CREST_Y }, { input: logo, left: left + offset, top: CREST_Y + offset }];
};

const dateLabel = (m: MatchView) => {
  if (!m.date) return "";
  const [y, mo, d] = m.date.split("-").map(Number);
  return `${d}. ${mo}. ${y}${m.time ? ` · ${m.time}` : ""}`;
};

/** Whether the card shows a score (played or running game). */
const hasScore = (m: MatchView) => Boolean(m.score && (m.status === "played" || m.status === "live"));

/** Everything the card shows, so its URL changes whenever the picture would. */
const cardFacts = (m: MatchView) => {
  const logos = [m.home, m.away].map(logoFile);
  return [JSON.stringify([m.competition, m.round, m.home, m.away, m.score, m.status, m.result, m.periods, m.date, m.time, m.venue]),
    ...logos.map((file) => (file ? { file } : null))];
};
/** The card's URL for og:image, versioned by its content (link previews are cached per URL). */
export const matchCardUrl = (m: MatchView) => `/og/zapas/${m.slug}.jpg?v=${versionOf(...cardFacts(m))}`;

export const matchCard = async (m: MatchView): Promise<Buffer> => {
  const f = loadFonts();
  const svg: string[] = [];
  // Competition and round on top, as the scoreboard's eyebrow.
  const eyebrow = [m.competition, m.round].filter(Boolean).join(" · ").toUpperCase();
  svg.push(textPath(f.display, eyebrow, W / 2, 92, MUTED, { size: fit(f.display, eyebrow, 40, 1000), tracking: 3 }));
  // Team names under the crests.
  [m.home, m.away].forEach((team, i) => {
    const size = fit(f.displayBold, team, 60, 420);
    svg.push(textPath(f.displayBold, team, SIDE_X[i]!, CREST_Y + CREST + 70, "#fff", { size }));
  });
  // Score (or kick-off), the result colour as a bar under it.
  const centre = hasScore(m) ? `${m.score![0]}:${m.score![1]}` : m.time ?? "–:–";
  svg.push(textPath(f.displayBold, centre, W / 2, CREST_Y + CREST / 2 + 70, "#fff", { size: hasScore(m) ? 210 : 150 }));
  if (m.status === "played" && m.result) {
    svg.push(`<rect x="${W / 2 - 70}" y="${CREST_Y + CREST / 2 + 100}" width="140" height="10" rx="5" fill="${RESULT_COLOR[m.result]}"/>`);
  }
  // Period scores, then the date and venue.
  const periods = hasScore(m) && m.periods?.length ? m.periods.map((p) => `${p[0]}:${p[1]}`).join("   ") : "";
  if (periods) svg.push(textPath(f.text, periods, W / 2, CREST_Y + CREST + 70, MUTED, { size: 40 }));
  const meta = [dateLabel(m), m.venue].filter(Boolean).join("   ");
  if (meta) svg.push(textPath(f.text, meta, W / 2, H - 58, MUTED, { size: fit(f.text, meta, 36, 1100) }));
  const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${svg.join("")}<rect y="${H - 14}" width="400" height="14" fill="#fff"/><rect x="400" y="${H - 14}" width="400" height="14" fill="#e0392b"/><rect x="800" y="${H - 14}" width="400" height="14" fill="#67bdea"/></svg>`);
  const crests = (await Promise.all([crest(m.home, SIDE_X[0]), crest(m.away, SIDE_X[1])])).flat();
  return sharp({ create: { width: W, height: H, channels: 3, background: NAVY } })
    .composite([...crests, { input: overlay, left: 0, top: 0 }])
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer();
};
