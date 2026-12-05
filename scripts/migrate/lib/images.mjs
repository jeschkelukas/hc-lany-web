// Image download + normalisation: max 2000 px on the long edge, JPEG q82, metadata stripped.
import sharp from "sharp";
import { mkdir, writeFile, stat, copyFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fetchCached } from "./fetch.mjs";

const exists = async (p) => !!(await stat(p).catch(() => null));

/**
 * Download an image URL and save it as a normalised JPEG at dest.
 * Returns { ok, width, height, bytes, error }.
 */
export async function saveImage(url, dest, { maxEdge = 2000, quality = 82, force = false } = {}) {
  if (!force && (await exists(dest))) {
    const meta = await sharp(dest).metadata().catch(() => null);
    if (meta) return { ok: true, width: meta.width, height: meta.height, cached: true };
  }
  const r = await fetchCached(url, { binary: true });
  if (!r.ok || !r.buffer.length) return { ok: false, error: `HTTP ${r.status}` };
  if (!/image|octet-stream/.test(r.contentType) && !/\.(jpe?g|png|gif|webp)(\?|$)/i.test(url)) {
    return { ok: false, error: `not an image (${r.contentType})` };
  }
  try {
    await mkdir(dirname(dest), { recursive: true });
    const img = sharp(r.buffer, { failOn: "none" }).rotate(); // apply EXIF orientation, then drop metadata
    const out = await img
      .resize({ width: maxEdge, height: maxEdge, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    await writeFile(dest, out.data);
    return { ok: true, width: out.info.width, height: out.info.height, bytes: out.data.length };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
}

/** Download any file (PDF etc.) verbatim. Returns { ok, bytes, contentType, error }. */
export async function saveFile(url, dest) {
  const r = await fetchCached(url, { binary: true });
  if (!r.ok) return { ok: false, error: `HTTP ${r.status}` };
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(dest, r.buffer);
  return { ok: true, bytes: r.buffer.length, contentType: r.contentType };
}

export { copyFile };
