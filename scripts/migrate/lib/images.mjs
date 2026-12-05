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

/**
 * Best full-size URL for an estranky image. /img/mid|small|tiny/<id>/ share the photo-album id space
 * with /img/original/<id>/, but /img/picture/<id>/ (article pictures) does NOT – an original URL built
 * from a picture id returns an unrelated photo. The original is accepted only if its aspect ratio
 * matches the smaller version.
 */
export async function bestImageUrl(src) {
  const m = /^(https?:\/\/hclany\.estranky\.cz)\/img\/(mid|small|tiny|thumb)\/(\d+)\/(.+)$/.exec(src);
  if (!m) return src;
  const orig = `${m[1]}/img/original/${m[3]}/${m[4]}`;
  const [a, b] = [await fetchCached(src, { binary: true }), await fetchCached(orig, { binary: true })];
  if (!b.ok) return src;
  if (!a.ok) return orig;
  try {
    const [ma, mb] = [await sharp(a.buffer).metadata(), await sharp(b.buffer).metadata()];
    const ra = ma.width / ma.height;
    const rb = mb.width / mb.height;
    return Math.abs(ra - rb) / ra < 0.03 ? orig : src;
  } catch {
    return src;
  }
}
