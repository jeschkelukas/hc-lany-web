// External link check (npm run links:external): collects every http(s) link in the built site
// (dist/), requests each one politely (one at a time, short pause, generic user agent) and reports
// redirects and failures as JSON. It changes nothing: fixes go to data/manual/external-links.json.
//
//   node scripts/check-external.mjs [--out report.json] [--skip host1,host2]
//
// Links to the old club website (hclany.estranky.cz, kept as "source" links) and GameStats match
// pages (generated from live data) are skipped by default.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const DIST = new URL("../dist/", import.meta.url).pathname;
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const SKIP = new Set(["hclany.estranky.cz", "mini.gamestats.cz", ...(arg("--skip")?.split(",") ?? [])]);
const PAUSE_MS = 400;
const TIMEOUT_MS = 15_000;
const UA = "Mozilla/5.0 (compatible; hc-lany-web link check)";

const walk = async (dir) => (await Promise.all((await readdir(dir, { withFileTypes: true })).map((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])))).flat();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const pagesOf = new Map();
for (const file of (await walk(DIST)).filter((f) => f.endsWith(".html"))) {
  const html = await readFile(file, "utf8");
  const page = `/${file.slice(DIST.length).replace(/index\.html$/, "")}`;
  for (const m of html.matchAll(/href="(https?:\/\/[^"]+)"/g)) {
    const url = m[1].replace(/&amp;/g, "&");
    let host;
    try { host = new URL(url).host; } catch { host = null; }
    if (host && SKIP.has(host)) continue;
    if (!pagesOf.has(url)) pagesOf.set(url, new Set());
    pagesOf.get(url).add(page);
  }
}

// Follows redirects by hand so every hop is visible; GET because many servers answer HEAD badly.
const check = async (url) => {
  const hops = [];
  let current = url;
  for (let i = 0; i < 8; i += 1) {
    let res;
    try {
      new URL(current);
    } catch {
      return { status: "invalid", final: null, hops };
    }
    try {
      res = await fetch(current, { method: "GET", redirect: "manual", headers: { "User-Agent": UA, Accept: "text/html,*/*" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (error) {
      return { status: `error: ${error.cause?.code ?? error.name}`, final: null, hops };
    }
    res.body?.cancel().catch(() => {});
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      const next = new URL(res.headers.get("location"), current).href;
      hops.push({ status: res.status, to: next });
      current = next;
      continue;
    }
    return { status: res.status, final: current, hops };
  }
  return { status: "too many redirects", final: current, hops };
};

const results = [];
let n = 0;
for (const [url, pages] of pagesOf) {
  n += 1;
  const r = await check(url);
  results.push({ url, ...r, pages: [...pages].slice(0, 5), pageCount: pages.size });
  if (r.hops.length || r.status !== 200) process.stderr.write(`[${n}/${pagesOf.size}] ${r.status} ${url}${r.final && r.final !== url ? ` → ${r.final}` : ""}\n`);
  await sleep(PAUSE_MS);
}

const summary = {
  checkedAt: new Date().toISOString(),
  total: results.length,
  ok: results.filter((r) => r.status === 200 && !r.hops.length).length,
  redirected: results.filter((r) => r.hops.length && r.status === 200),
  broken: results.filter((r) => r.status !== 200),
};
const out = arg("--out");
if (out) await writeFile(out, JSON.stringify(summary, null, 2));
console.log(`links:external: ${summary.total} links, ${summary.ok} OK, ${summary.redirected.length} redirected, ${summary.broken.length} broken${out ? ` (details in ${out})` : ""}`);
