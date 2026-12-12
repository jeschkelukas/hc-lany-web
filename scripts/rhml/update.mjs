// @ts-check
// npm run rhml:update — current-season RHML stats of HC Lány players who also play in the RHML
// (Regionální hokejová mělnická liga, an amateur league around Mělník and Neratovice). rhml.cz runs on
// WordPress with the SportsPress plugin, whose public REST API serves the same numbers as the player
// pages (https://rhml.cz/player/<slug>/): no login, no key; robots.txt only closes /wp-admin/.
//
// Config: data/players/rhml.json (API base, league ids, confirmed player mapping slug → RHML player id).
// Output: data/players/external.json — only the rows of the current season that come from an RHML
// player page are (re)written, one per club; rows counted from game reports (sources /event/…) and
// older seasons are never touched, honours on a rewritten row are kept. Numbers within a season never
// go down (scripts/lib/external-rows.mjs): a lower value or a row the source no longer lists keeps the
// stored row. Idempotent: the file is written only when a row actually changed.
//
// One request per run (all mapped players at once). CI safety: the request times out after
// `timeoutMs` (15 s); any network or data problem prints a warning and exits 0 without writing. The
// script runs at most once per `minIntervalHours` (20 h) — the last successful run is kept in
// data/players/rhml-state.json (git-ignored); `--force` bypasses the check. `--dry-run` prints what
// would change without writing anything. RHML_API_BASE overrides the API base URL.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { errorMessage } from "../gamestats/util.mjs";
import { guardSeasonRows, mergeOwnedSeasonRows, seasonOfDate, withRowSources } from "../lib/external-rows.mjs";
import { isMain } from "../lib/is-main.mjs";

/** @import { ExternalEntry } from "../lib/external-rows.mjs" */

/**
 * A confirmed HC Lány player in data/players/rhml.json.
 * @typedef {object} RhmlPlayer
 * @property {string} slug profile slug on this site
 * @property {string} name
 * @property {number} rhmlId SportsPress player id
 * @property {boolean} [watch]
 */

/**
 * data/players/rhml.json (only the fields the updater reads).
 * @typedef {object} RhmlConfig
 * @property {string} site "https://rhml.cz" – player links must start with it
 * @property {string} apiBase
 * @property {Record<string, string>} leagues SportsPress league id → league name of the row
 * @property {string | null} [currentSeason] pins a season ("2026/27") instead of the one of today's date
 * @property {number} [timeoutMs]
 * @property {number} [minIntervalHours]
 * @property {RhmlPlayer[]} [players]
 */

/**
 * One season line of a SportsPress player's statistics (numbers come as numbers or digit strings).
 * @typedef {{ name?: unknown, team?: unknown, gp?: unknown, g?: unknown, a?: unknown, p?: unknown, pim?: unknown, ga?: unknown, sv?: unknown } & Record<string, unknown>} RhmlStatLine
 */

/**
 * A player as the API returns it, after the shape check of parsePlayers().
 * @typedef {object} RhmlApiPlayer
 * @property {number} id
 * @property {string} link
 * @property {Record<string, Record<string, RhmlStatLine>>} statistics league id → season id → line
 */

/**
 * A row of data/players/external.json written by this script.
 * @typedef {object} RhmlRow
 * @property {string} season "2026/27"
 * @property {string} club
 * @property {string} league
 * @property {number} gp
 * @property {number} g
 * @property {number} a
 * @property {number} pts
 * @property {number} pim
 * @property {number | null} gaa
 * @property {number | null} svp
 * @property {string[]} sources
 */

/** @typedef {{ name?: string, entries?: ExternalEntry[], sources?: string[] } & Record<string, unknown>} ExternalPerson */

const ROOT = new URL("../../", import.meta.url).pathname;
const UA = "hc-lany-web rhml update (+https://hclany.cz)";

/**
 * @template T
 * @param {string} f
 * @param {T} fallback
 * @returns {T}
 */
const readJson = (f, fallback) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : fallback);
/** @param {string} f @param {unknown} v */
const writeJson = (f, v) => writeFileSync(f, `${JSON.stringify(v, null, 2)}\n`);
/** @param {number} n */
const round2 = (n) => Math.round(n * 100) / 100;

/** @type {Record<string, string>} */
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—" };

/**
 * Plain text of an HTML fragment: tags dropped, entities decoded, spaces collapsed.
 * `<a href="https://rhml.cz/team/ab-neratovice/">AB Neratovice</a>` → "AB Neratovice"
 * @param {unknown} html
 */
export const htmlText = (html) =>
  String(html ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code) => {
      if (code[0] !== "#") return NAMED[code.toLowerCase()] ?? m;
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    })
    .replace(/\s+/g, " ")
    .trim();

/**
 * A count from the API (16 or "16"); anything else is a sign the API changed and throws.
 * @param {unknown} v
 * @param {string} what
 */
export const count = (v, what) => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\s*\d+\s*$/.test(v) ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < 0) throw new Error(`rhml: ${what} is not a count: ${JSON.stringify(v)}`);
  return n;
};

/**
 * "2026/2027" → "2026/27"; null for anything that is not a season (the "Celkem" total, the header line).
 * @param {unknown} name
 */
export const seasonLabel = (name) => {
  const m = /^(\d{4})\s*[/-]\s*(\d{2}|\d{4})$/.exec(String(name ?? "").trim());
  if (!m) return null;
  const start = Number(m[1]);
  const end = m[2] ?? "";
  if (Number(end.slice(-2)) !== (start + 1) % 100) return null;
  return `${start}/${end.slice(-2)}`;
};

/**
 * Checks the shape of the /players response and returns the players by id. Throws when the response
 * is not a list of players with an id, a link on `site` and a statistics object.
 * @param {unknown} json
 * @param {string} site
 * @returns {Map<number, RhmlApiPlayer>}
 */
export const parsePlayers = (json, site) => {
  if (!Array.isArray(json)) throw new Error("rhml: players response is not a list");
  /** @type {Map<number, RhmlApiPlayer>} */
  const byId = new Map();
  for (const p of json) {
    if (typeof p !== "object" || p === null) throw new Error("rhml: player entry is not an object");
    const { id, link, statistics } = /** @type {{ id?: unknown, link?: unknown, statistics?: unknown }} */ (p);
    if (typeof id !== "number" || typeof link !== "string" || !link.startsWith(`${site}/player/`)) throw new Error(`rhml: unexpected player entry ${JSON.stringify({ id, link })}`);
    // A player without any game yet comes with an empty list instead of an object.
    const stats = Array.isArray(statistics) && statistics.length === 0 ? {} : statistics;
    if (typeof stats !== "object" || stats === null || Array.isArray(stats)) throw new Error(`rhml: player ${id} has no statistics object`);
    byId.set(id, { id, link, statistics: /** @type {Record<string, Record<string, RhmlStatLine>>} */ (stats) });
  }
  return byId;
};

/**
 * external.json rows of one player in one season: one row per league and club with at least one game.
 * Lines of leagues the config does not name are returned in `unknown` (for a warning), not as rows.
 * @param {RhmlConfig} cfg
 * @param {RhmlApiPlayer} player
 * @param {string} season "2026/27"
 * @returns {{ rows: RhmlRow[], unknown: string[] }}
 */
export const playerRows = (cfg, player, season) => {
  /** @type {RhmlRow[]} */
  const rows = [];
  /** @type {string[]} */
  const unknown = [];
  for (const [leagueId, lines] of Object.entries(player.statistics)) {
    if (typeof lines !== "object" || lines === null) continue;
    for (const line of Object.values(lines)) {
      if (typeof line !== "object" || line === null || seasonLabel(line.name) !== season) continue;
      const what = `player ${player.id} ${season}`;
      const gp = count(line.gp, `${what} gp`);
      if (gp === 0) continue;
      const league = cfg.leagues[leagueId];
      if (!league) { unknown.push(`league ${leagueId}: ${gp} GP`); continue; }
      const club = htmlText(line.team);
      if (!club || club === "-") throw new Error(`rhml: ${what} has no team`);
      const g = count(line.g, `${what} g`);
      const a = count(line.a, `${what} a`);
      const pts = line.p == null ? g + a : count(line.p, `${what} p`);
      const ga = line.ga == null ? 0 : count(line.ga, `${what} ga`);
      const sv = line.sv == null ? 0 : count(line.sv, `${what} sv`);
      const goalie = ga + sv > 0;
      rows.push({
        season, club, league, gp, g, a, pts, pim: count(line.pim ?? 0, `${what} pim`),
        gaa: goalie ? round2(ga / gp) : null,
        svp: goalie ? round2((sv / (sv + ga)) * 100) : null,
        sources: [player.link],
      });
    }
  }
  return { rows: rows.sort((x, y) => x.league.localeCompare(y.league) || x.club.localeCompare(y.club)), unknown };
};

/**
 * Rows this script owns: rows of a configured RHML league sourced from an RHML player page. Rows counted
 * by hand from game reports (https://rhml.cz/event/…) are left alone.
 * @param {RhmlConfig} cfg
 * @returns {(e: ExternalEntry) => boolean}
 */
export const isRhmlRow = (cfg) => {
  const leagues = new Set(Object.values(cfg.leagues));
  return (e) => typeof e.league === "string" && leagues.has(e.league) && (e.sources ?? []).some((u) => u.startsWith(`${cfg.site}/player/`));
};

/**
 * The new entries of one person, or null when nothing changes. `log` gets the guard's decisions.
 * @param {RhmlConfig} cfg
 * @param {ExternalEntry[]} entries
 * @param {string} season
 * @param {RhmlRow[]} rows
 * @param {(msg: string) => void} log
 * @returns {ExternalEntry[] | null}
 */
export const updateEntries = (cfg, entries, season, rows, log) => {
  const owned = isRhmlRow(cfg);
  const stored = entries.filter((e) => e.season === season && owned(e));
  const { rows: guarded, kept } = guardSeasonRows(stored, rows);
  for (const k of kept) log(k);
  const next = mergeOwnedSeasonRows(entries, season, guarded, owned);
  return JSON.stringify(next) === JSON.stringify(entries) ? null : next;
};

/**
 * All mapped players in one request. The `_fields` filter is not used on purpose: together with
 * `statistics` it makes this WordPress answer with an error page.
 * @param {RhmlConfig} cfg
 * @param {number[]} ids
 * @returns {Promise<unknown>}
 */
export const fetchPlayers = async (cfg, ids) => {
  const url = `${cfg.apiBase}/players?include=${ids.join(",")}&per_page=100`;
  const r = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(cfg.timeoutMs ?? 15_000) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
};

/**
 * Applies the fresh API data of every mapped player to `external` (in place). Returns how many people
 * changed; `log` gets one line per changed person and every note or guard decision.
 * @param {RhmlConfig} cfg
 * @param {Record<string, ExternalPerson>} external data/players/external.json
 * @param {RhmlPlayer[]} players
 * @param {Map<number, RhmlApiPlayer>} byId
 * @param {string} season
 * @param {string} today "YYYY-MM-DD", stamped as checkedAt on a changed person
 * @param {(msg: string) => void} log
 */
export const applyPlayers = (cfg, external, players, byId, season, today, log) => {
  let changed = 0;
  for (const pl of players) {
    const api = byId.get(pl.rhmlId);
    if (!api) { log(`${pl.slug} — RHML player ${pl.rhmlId} not in the response, rows kept`); continue; }
    const { rows, unknown } = playerRows(cfg, api, season);
    for (const u of unknown) log(`note — ${pl.slug} has ${season} games in an unmapped ${u}; add the league to rhml.json to show them`);
    /** @type {ExternalPerson} */
    const person = external[pl.slug] ?? { name: pl.name, entries: [], sources: [] };
    const entries = updateEntries(cfg, person.entries ?? [], season, rows, (msg) => log(`${pl.slug} — ${msg}`));
    if (!entries) continue;
    external[pl.slug] = { ...person, entries, sources: withRowSources(person.sources ?? [], entries), checkedAt: today };
    changed++;
    log(`${pl.slug} — ${rows.map((r) => `${r.season} ${r.club} ${r.gp} GP ${r.g}+${r.a}`).join("; ")}`);
  }
  return changed;
};

/**
 * The whole run: config, interval check, one request, the update of external.json and the state file.
 * `root` is the repository (a temporary copy in the tests); `log` and `warn` default to the console.
 * @param {{ root?: string, argv?: string[], now?: Date, log?: (msg: string) => void, warn?: (msg: string) => void }} [opts]
 */
export const run = async ({ root = ROOT, argv = process.argv.slice(2), now = new Date(), log = console.log, warn = console.warn } = {}) => {
  const CONFIG = join(root, "data/players/rhml.json");
  const EXTERNAL = join(root, "data/players/external.json");
  const STATE = join(root, "data/players/rhml-state.json");
  const args = new Set(argv);
  const dryRun = args.has("--dry-run");
  const cfg = readJson(CONFIG, /** @type {RhmlConfig | null} */ (null));
  if (!cfg) { warn("rhml: data/players/rhml.json missing, nothing to do"); return; }
  if (process.env.RHML_API_BASE) cfg.apiBase = process.env.RHML_API_BASE; // testing / mirror override
  /** @type {{ lastSuccess?: string }} */
  const state = readJson(STATE, {});
  const hours = cfg.minIntervalHours ?? 20;
  if (!args.has("--force") && state.lastSuccess && now.getTime() - Date.parse(state.lastSuccess) < hours * 3_600_000) {
    log(`rhml: last successful run ${state.lastSuccess} is less than ${hours} h ago, skipping (use --force)`);
    return;
  }
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Prague" }).format(now);
  const season = cfg.currentSeason ?? seasonOfDate(today);
  const players = (cfg.players ?? []).filter((p) => p.watch !== false);
  if (!players.length) { log("rhml: no players mapped"); return; }

  const byId = parsePlayers(await fetchPlayers(cfg, players.map((p) => p.rhmlId)), cfg.site);
  /** @type {Record<string, ExternalPerson>} */
  const external = readJson(EXTERNAL, {});
  const changed = applyPlayers(cfg, external, players, byId, season, today, (msg) => log(`rhml: ${msg}`));

  if (dryRun) { log(`rhml: dry run, ${changed} player(s) would change (${season})`); return; }
  if (changed) { writeJson(EXTERNAL, external); log(`rhml: updated ${changed} player(s) in data/players/external.json (${season})`); }
  else log(`rhml: no changes (${season})`);
  writeJson(STATE, { lastSuccess: now.toISOString(), season, playersChanged: changed });
};

if (isMain(import.meta.url)) {
  process.on("unhandledRejection", (e) => { console.warn(`rhml: warning — ${errorMessage(e)}`); process.exit(0); });
  run().catch((e) => { console.warn(`rhml: warning — update skipped: ${errorMessage(e)}`); process.exitCode = 0; });
}
