// Polite cached HTTP client for the migration.
// Every response body is stored under .cache/estranky/ keyed by URL, so re-runs never refetch.
// Requests are strictly sequential with a minimum delay between network hits.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
export const CACHE_DIR = join(ROOT, ".cache", "estranky");
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const DELAY_MS = 1100;
// MIGRATE_OFFLINE=1: serve only from the cache, never touch the network (uncached URLs fail
// with status 0 and are not cached), e.g. to re-parse while another run is downloading.
const OFFLINE = process.env.MIGRATE_OFFLINE === "1";

let lastHit = 0;
let chain = Promise.resolve();
export const stats = { network: 0, cached: 0, failed: [] };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const keyFor = (url) => {
  const u = new URL(url);
  const safe = (u.host + u.pathname + (u.search || ""))
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .slice(0, 120);
  const hash = createHash("sha1").update(url).digest("hex").slice(0, 10);
  return join(CACHE_DIR, `${safe}__${hash}`);
};

const exists = async (p) => !!(await stat(p).catch(() => null));

/** Fetch a URL (with cache). Returns { ok, status, buffer, contentType, url }. Never throws. */
export function fetchCached(url, { binary = false } = {}) {
  const run = async () => {
    const base = keyFor(url);
    const metaPath = base + ".meta.json";
    if (await exists(metaPath)) {
      const meta = JSON.parse(await readFile(metaPath, "utf8"));
      const buffer = meta.ok ? await readFile(base + ".body") : Buffer.alloc(0);
      stats.cached++;
      return { ...meta, buffer };
    }
    if (OFFLINE) {
      stats.failed.push({ url, status: "offline" });
      return { ok: false, status: 0, contentType: "", url, buffer: Buffer.alloc(0) };
    }
    const wait = lastHit + DELAY_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastHit = Date.now();
    stats.network++;
    let meta;
    let buffer = Buffer.alloc(0);
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": UA,
          Accept: binary ? "*/*" : "text/html,application/xhtml+xml,*/*;q=0.8",
          "Accept-Language": "cs-CZ,cs;q=0.9,en;q=0.5",
        },
        redirect: "follow",
      });
      buffer = Buffer.from(await res.arrayBuffer());
      meta = { ok: res.ok, status: res.status, contentType: res.headers.get("content-type") || "", url: res.url };
    } catch (err) {
      meta = { ok: false, status: 0, contentType: "", url, error: String(err) };
    }
    lastHit = Date.now();
    await mkdir(CACHE_DIR, { recursive: true });
    // Transient errors (network, 5xx) are not cached so a re-run retries them.
    if (meta.status !== 0 && meta.status < 500) {
      await writeFile(metaPath, JSON.stringify(meta, null, 1));
      if (meta.ok) await writeFile(base + ".body", buffer);
    }
    if (!meta.ok) stats.failed.push({ url, status: meta.status });
    return { ...meta, buffer };
  };
  const p = chain.then(run);
  chain = p.catch(() => {});
  return p;
}

/** Fetch a page as text. estranky serves UTF-8. */
export async function fetchText(url) {
  const r = await fetchCached(url);
  return { ...r, text: r.ok ? r.buffer.toString("utf8") : "" };
}
