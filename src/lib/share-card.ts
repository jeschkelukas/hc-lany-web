// Link-preview card of a player profile (WhatsApp, Messenger, Facebook): 1200×630 JPEG with the
// player's portrait on the left and the club crest on the club navy, tricolour stripe at the bottom.
// No text: the preview already shows the page title and description, and a build machine may lack fonts.
import { existsSync } from "node:fs";
import sharp from "sharp";
import { currentPlayers } from "./current";
import { slugify, splitName } from "./format";
import type { Person } from "./people";

const W = 1200;
const H = 630;
const NAVY = "#2e2d6e";
const CREST = "src/assets/brand/hc-lany-crest.png";

/** The portrait the profile shows: a club photo from src/assets/hraci/, else the GameStats photo. */
export const portraitPath = (person: Person): string | null => {
  const { first, last } = splitName(person.name);
  const base = `src/assets/hraci/${slugify(`${last} ${first}`)}`;
  const club = ["jpg", "jpeg", "png", "webp"].map((ext) => `${base}.${ext}`).find((p) => existsSync(p));
  if (club) return club;
  const photo = person.gsName ? currentPlayers.find((p) => p.gsName === person.gsName)?.photo : null;
  const gs = photo ? `src/assets/gamestats/players/${photo}` : null;
  return gs && existsSync(gs) ? gs : null;
};

export const shareCard = async (portrait: string): Promise<Buffer> => {
  const photoW = Math.round((H * 4) / 5);
  const photo = await sharp(portrait).rotate().resize(photoW, H, { fit: "cover", position: "attention" }).toBuffer();
  const crest = await sharp(CREST).resize({ height: 360, fit: "inside" }).toBuffer();
  const { width: cw = 316 } = await sharp(crest).metadata();
  const stripe = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="14"><rect width="400" height="14" fill="#fff"/><rect x="400" width="400" height="14" fill="#e0392b"/><rect x="800" width="400" height="14" fill="#67bdea"/></svg>`);
  return sharp({ create: { width: W, height: H, channels: 3, background: NAVY } })
    .composite([
      { input: photo, left: 0, top: 0 },
      { input: crest, left: photoW + Math.round((W - photoW - cw) / 2), top: Math.round((H - 14 - 360) / 2) },
      { input: stripe, left: 0, top: H - 14 },
    ])
    .jpeg({ quality: 84, mozjpeg: true })
    .toBuffer();
};
