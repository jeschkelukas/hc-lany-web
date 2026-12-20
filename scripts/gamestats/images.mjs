// @ts-check
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { errorMessage } from "./util.mjs";

// A new upload on GameStats gets a new URL, so an image in src/assets/gamestats/ (named after the
// URL) is normally downloaded once. The daily refresh (`recheck`) downloads every image again and
// rewrites a file whose content changed, in case an upload is ever replaced under the same URL.
// Images are stored as WebP at a sensible maximum size; astro:assets makes the responsive variants,
// whose URLs carry a hash of the file content, so browsers and Cloudflare never serve an old photo.
const SIZES = { players: { width: 640, height: 800 }, logos: { width: 256, height: 256 } };
export const IMAGE_DIR = "src/assets/gamestats";

/** @typedef {keyof typeof SIZES} ImageKind */

let downloads = 0;
export const imageDownloads = () => downloads;

/**
 * Downloads one image (unless cached) and returns its file name in IMAGE_DIR/<kind>/, or null.
 * @param {ImageKind} kind
 * @param {string | null | undefined} url
 * @param {{ recheck?: boolean }} [opts] download even when cached, rewrite the file if it changed
 * @returns {Promise<string | null>}
 */
export const saveImage = async (kind, url, { recheck = false } = {}) => {
  if (!url) return null;
  const base = (new URL(url).pathname.split("/").pop() ?? "").replace(/\.[a-z0-9]+$/i, "");
  const file = `${base}.webp`;
  const path = `${IMAGE_DIR}/${kind}/${file}`;
  const cached = existsSync(path);
  if (cached && !recheck) return file;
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
    if (cached && readFileSync(path).equals(out)) return file;
    if (cached) console.log(`${kind}: ${file} changed on GameStats, rewritten`);
    mkdirSync(`${IMAGE_DIR}/${kind}`, { recursive: true });
    writeFileSync(path, out);
    return file;
  } catch (error) {
    // A failed re-check keeps the cached image.
    if (cached) return file;
    console.warn(`${kind}: ${url} failed (${errorMessage(error)}), no image`);
    return null;
  }
};
