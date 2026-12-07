// @ts-check
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { errorMessage } from "./util.mjs";

// GameStats upload names are content hashes, so a cached image in src/assets/gamestats/ stays valid
// for as long as the URL stays the same: only new or changed images are downloaded. Images are
// stored as WebP at a sensible maximum size; astro:assets makes the responsive variants.
const SIZES = { players: { width: 640, height: 800 }, logos: { width: 256, height: 256 } };
export const IMAGE_DIR = "src/assets/gamestats";

/** @typedef {keyof typeof SIZES} ImageKind */

let downloads = 0;
export const imageDownloads = () => downloads;

/**
 * Downloads one image (unless cached) and returns its file name in IMAGE_DIR/<kind>/, or null.
 * @param {ImageKind} kind
 * @param {string | null | undefined} url
 * @returns {Promise<string | null>}
 */
export const saveImage = async (kind, url) => {
  if (!url) return null;
  const base = (new URL(url).pathname.split("/").pop() ?? "").replace(/\.[a-z0-9]+$/i, "");
  const file = `${base}.webp`;
  const path = `${IMAGE_DIR}/${kind}/${file}`;
  if (existsSync(path)) return file;
  try {
    const res = await fetch(url);
    downloads += 1;
    if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) throw new Error(String(res.status));
    const { width, height } = SIZES[kind];
    const out = await sharp(Buffer.from(await res.arrayBuffer()))
      .rotate()
      .resize({ width, height, fit: "inside", withoutEnlargement: true })
      .webp({ quality: kind === "logos" ? 92 : 82 })
      .toBuffer();
    mkdirSync(`${IMAGE_DIR}/${kind}`, { recursive: true });
    writeFileSync(path, out);
    return file;
  } catch (error) {
    console.warn(`${kind}: ${url} failed (${errorMessage(error)}), no image`);
    return null;
  }
};
