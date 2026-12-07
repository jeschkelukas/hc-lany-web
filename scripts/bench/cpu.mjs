// @ts-check
// CPU budget check (npm run bench:cpu): runs the Pages Function /api/live in Node with a mocked
// network and measures CPU time per request (process.cpuUsage: user + system; waiting for the
// network is excluded, as on Cloudflare). Needs saved GameStats pages in scripts/bench/fixtures/
// (`npm run bench:fixtures`). Fresh module per round, so the first number is a cold isolate.
// The function is TypeScript: it is transpiled here with the project's own TypeScript (types
// erased only, as wrangler's esbuild does) into fixtures/live.mjs, next to the fixtures.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { parseSchedule } from "../gamestats/schedule.mjs";
import { leanSchedule } from "../gamestats/lean.mjs";
import { parseGame } from "../gamestats/game.mjs";
import { hasKickoff, matchSlug } from "../gamestats/util.mjs";

const dir = new URL("./fixtures/", import.meta.url).pathname;
const SITE = new URL("../../", import.meta.url).pathname;
const files = { schedule: readFileSync(dir + "schedule.html", "utf8"), game: readFileSync(dir + "game.html", "utf8") };
/** @param {string | URL | Request} url */
const mockFetch = async (url) => {
  await new Promise((r) => setTimeout(r, 5)); // network wait (not CPU)
  return new Response(String(url).includes("/matches/") ? files.game : files.schedule, { headers: { "content-type": "text/html" } });
};
/** @type {Map<string, Response>} */
const cache = new Map();
const mockCaches = {
  default: {
    /** @param {Request} r */
    match: async (r) => cache.get(r.url)?.clone(),
    /** @param {Request} r @param {Response} res */
    put: async (r, res) => { cache.set(r.url, res); },
  },
};
Object.assign(globalThis, { fetch: mockFetch, caches: mockCaches });
/** @param {() => Promise<void>} fn */
const cpu = async (fn) => { const c = process.cpuUsage(); await fn(); const d = process.cpuUsage(c); return (d.user + d.system) / 1000; };
const env = { GAMESTATS_URL: "https://mini.gamestats.cz/i/bnb-cup" };
/**
 * @typedef {{ onRequestGet: (context: { request: Request, env: typeof env, waitUntil: () => void }) => Promise<Response> }} LiveModule
 */
/** @param {LiveModule} live @param {string} slug */
const call = async (live, slug) => { const r = await live.onRequestGet({ request: new Request(`https://site.test/api/live?slug=${slug}`), env, waitUntil: () => {} }); await r.text(); };

const source = readFileSync(SITE + "functions/api/live.ts", "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, verbatimModuleSyntax: true } });
// The transpiled copy lives in fixtures/, so its imports of scripts/ point at absolute file URLs.
writeFileSync(dir + "live.mjs", outputText.replaceAll('from "../../scripts/', `from "${pathToFileURL(SITE).href}scripts/`));

const slug = (() => { const m = leanSchedule(files.schedule, "HC Lány")?.matches.filter(hasKickoff).filter((x) => x.score && x.url).at(-1); return m ? matchSlug(m) : ""; })();
// warm up Node's own fetch/Response machinery (native in workerd; would otherwise be billed to our code)
for (let i = 0; i < 3; i++) { await (await fetch("https://x.test/schedule")).text(); new Request("https://x.test/"); Response.json({ a: 1 }); }

/** @type {{ miss: number[], hit: number[] }} */
const results = { miss: [], hit: [] };
for (let round = 0; round < 6; round++) {
  /** @type {LiveModule} */
  const live = await import(`${dir}live.mjs?v=${round}`);
  cache.clear();
  results.miss.push(await cpu(() => call(live, slug)));
  results.hit.push(await cpu(() => call(live, slug)));
}
/** @param {number[]} v */
const med = (v) => (v.slice(1).sort((a, b) => a - b)[2] ?? Number.NaN).toFixed(2);
/** @param {number | undefined} n */
const ms = (n) => (n ?? Number.NaN).toFixed(2);
console.log(`/api/live cache miss (match page only live/today) first ${ms(results.miss[0])} ms · later median ${med(results.miss)} ms`);
console.log(`/api/live cache hit                           first ${ms(results.hit[0])} ms · later median ${med(results.hit)} ms`);

/** @param {string} name @param {() => unknown} fn @param {number} [n] */
const bench = (name, fn, n = 300) => {
  for (let i = 0; i < 20; i++) fn();
  /** @type {number[]} */
  const t = []; for (let i = 0; i < n; i++) { const s = performance.now(); fn(); t.push(performance.now() - s); }
  t.sort((x, y) => x - y);
  console.log(`${name.padEnd(46)} median ${(t[n >> 1] ?? Number.NaN).toFixed(3)} ms`);
};
bench("parser: leanSchedule", () => leanSchedule(files.schedule, "HC Lány"));
bench("parser: parseSchedule (full, fallback)", () => parseSchedule(files.schedule, "HC Lány"));
bench("parser: parseGame (match page)", () => parseGame(files.game));
