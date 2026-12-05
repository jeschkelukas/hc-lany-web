// CPU budget check (npm run bench:cpu): runs the Pages Function /api/live in Node with a mocked
// network and measures CPU time per request (process.cpuUsage: user + system; waiting for the
// network is excluded, as on Cloudflare). Needs saved GameStats pages in scripts/bench/fixtures/
// (`npm run bench:fixtures`). Fresh module per round, so the first number is a cold isolate.
import { readFileSync } from "node:fs";
import { parseSchedule } from "../gamestats/schedule.mjs";
import { leanSchedule } from "../gamestats/lean.mjs";
import { parseGame } from "../gamestats/game.mjs";
import { matchSlug } from "../gamestats/util.mjs";

const dir = new URL("./fixtures/", import.meta.url).pathname;
const SITE = new URL("../../", import.meta.url).pathname;
const files = { schedule: readFileSync(dir + "schedule.html", "utf8"), game: readFileSync(dir + "game.html", "utf8") };
globalThis.fetch = async (url) => {
  await new Promise((r) => setTimeout(r, 5)); // network wait (not CPU)
  return new Response(String(url).includes("/matches/") ? files.game : files.schedule, { headers: { "content-type": "text/html" } });
};
const cache = new Map();
globalThis.caches = { default: { match: async (r) => cache.get(r.url)?.clone(), put: async (r, res) => { cache.set(r.url, res); } } };
const cpu = async (fn) => { const c = process.cpuUsage(); await fn(); const d = process.cpuUsage(c); return (d.user + d.system) / 1000; };
const env = { GAMESTATS_URL: "https://mini.gamestats.cz/i/bnb-cup" };
const call = async (live, slug) => { const r = await live.onRequestGet({ request: new Request(`https://site.test/api/live?slug=${slug}`), env, waitUntil: () => {} }); await r.text(); };

const slug = (() => { const s = leanSchedule(files.schedule, "HC Lány"); const m = s.matches.filter((x) => x.score && x.url).at(-1); return m ? matchSlug(m) : ""; })();
// warm up Node's own fetch/Response machinery (native in workerd; would otherwise be billed to our code)
for (let i = 0; i < 3; i++) { await (await fetch("https://x.test/schedule")).text(); new Request("https://x.test/"); Response.json({ a: 1 }); }

const results = { miss: [], hit: [] };
for (let round = 0; round < 6; round++) {
  const live = await import(SITE + `functions/api/live.js?v=${round}`);
  cache.clear();
  results.miss.push(await cpu(() => call(live, slug)));
  results.hit.push(await cpu(() => call(live, slug)));
}
const med = (v) => v.slice(1).sort((a, b) => a - b)[2].toFixed(2);
console.log(`/api/live cache miss (match page only live/today) first ${results.miss[0].toFixed(2)} ms · later median ${med(results.miss)} ms`);
console.log(`/api/live cache hit                           first ${results.hit[0].toFixed(2)} ms · later median ${med(results.hit)} ms`);

const bench = (name, fn, n = 300) => {
  for (let i = 0; i < 20; i++) fn();
  const t = []; for (let i = 0; i < n; i++) { const s = performance.now(); fn(); t.push(performance.now() - s); }
  t.sort((x, y) => x - y);
  console.log(`${name.padEnd(46)} median ${t[n >> 1].toFixed(3)} ms`);
};
bench("parser: leanSchedule", () => leanSchedule(files.schedule, "HC Lány"));
bench("parser: parseSchedule (full, fallback)", () => parseSchedule(files.schedule, "HC Lány"));
bench("parser: parseGame (match page)", () => parseGame(files.game));
