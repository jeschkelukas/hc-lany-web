// @ts-check
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { errorMessage } from "./util.mjs";

/** @import { Schedule, LeagueMatch } from "./schedule.mjs" */
/** @import { Scoring } from "./scoring.mjs" */
/** @import { Standings } from "./standings.mjs" */
/** @import { FetchedGame } from "./game.mjs" */
/** @import { MatchScorer, PlayerPage } from "./player.mjs" */

/** @typedef {{ name: string, id: string }} RosterEntry */

/**
 * A player's season line from their GameStats page. Goalies also keep the kick-offs of the games
 * they were listed in (for their goals against).
 * @typedef {Omit<PlayerPage, "photoUrl"> & { id: string, photoUrl: string | null, games?: string[] }} RosterStats
 */

/**
 * A roster line in the snapshot: the full season line, or only the id while no page was read.
 * @typedef {Partial<RosterStats> & { id: string }} RosterLine
 */

/** @typedef {FetchedGame & { checkedAt: string }} StoredGame */

/**
 * data/gamestats/snapshot.json: the last good GameStats data, written by scripts/update.mjs.
 * @typedef {object} Snapshot
 * @property {string} league
 * @property {string} updatedAt ISO time of the run
 * @property {Scoring} scoring
 * @property {Standings} standings
 * @property {Schedule} schedule
 * @property {LeagueMatch[]} leagueMatches
 * @property {RosterEntry[]} rosterIds
 * @property {Record<string, RosterLine>} roster by GameStats name
 * @property {Record<string, MatchScorer[]>} matchScorers by kick-off
 * @property {Record<string, StoredGame>} matchGames by match slug
 * @property {{ photos: Record<string, string>, logos: Record<string, string> }} images file names by player / team name
 */

// The last good GameStats data is kept in data/gamestats/snapshot.json, versioned in git (the
// "Update data" workflow commits it; git history is the backup of every state) and published with
// every deploy at /data/snapshot.json, so a fresh download that came back thinner
// than what we already had cannot wipe the site. Within one season points, played matches and
// recorded scorers only ever grow; a new season (different league label) starts from scratch.
export const SNAPSHOT_PATH = "data/gamestats/snapshot.json";

/**
 * The committed snapshot, or null when it is missing or unreadable. Its shape is trusted: only
 * scripts/update.mjs writes it.
 * @param {string} [path]
 * @returns {Snapshot | null}
 */
export const loadSnapshot = (path = SNAPSHOT_PATH) => {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    console.warn(`Snapshot unreadable (${errorMessage(error)}), ignoring it`);
    return null;
  }
};

/** @param {Date} date */
export const pragueDate = (date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

/** @param {Snapshot} snapshot */
export const saveSnapshot = (snapshot) => {
  mkdirSync("data/gamestats", { recursive: true });
  writeFileSync(SNAPSHOT_PATH, `${JSON.stringify(snapshot, null, 2)}\n`);
};

/**
 * @template T
 * @param {T[]} items
 * @param {(item: T) => number} pick
 */
const sum = (items, pick) => items.reduce((total, item) => total + pick(item), 0);

// Keeps the archived value when the fresh one measures lower within the same season.
/**
 * @template T
 * @param {string} label
 * @param {T} fresh
 * @param {T | null | undefined} archived
 * @param {(value: T) => number} measure
 * @param {boolean} sameSeason
 * @returns {T}
 */
const keepRicher = (label, fresh, archived, measure, sameSeason) => {
  if (!archived || !sameSeason) return fresh;
  const now = measure(fresh);
  const before = measure(archived);
  if (now >= before) return fresh;
  console.warn(`${label}: fresh data looks incomplete (${now} < ${before}), keeping the archived version`);
  return archived;
};

/** @param {Scoring} fresh @param {Scoring | null | undefined} archived @param {boolean} sameSeason */
export const guardScoring = (fresh, archived, sameSeason) =>
  keepRicher("scoring", fresh, archived, (s) => sum(s.players, (p) => p.pts), sameSeason);

/** @param {Standings} fresh @param {Standings | null | undefined} archived @param {boolean} sameSeason */
export const guardStandings = (fresh, archived, sameSeason) =>
  keepRicher("standings", fresh, archived, (s) => sum(s.teams, (t) => t.gp), sameSeason);

/** @param {Schedule} fresh @param {Schedule | null | undefined} archived @param {boolean} sameSeason */
export const guardSchedule = (fresh, archived, sameSeason) =>
  keepRicher("schedule", fresh, archived, (s) => s.matches.filter((m) => m.score && !m.live).length, sameSeason);

// Per match, keep whichever list records more HC Lány goals and assists (fresh wins a tie).
/**
 * @template {{ g: number, a: number }} S
 * @param {Map<string, S[]>} fresh
 * @param {Record<string, S[]> | null | undefined} archived
 * @param {boolean} sameSeason
 * @returns {Map<string, S[]>}
 */
export const mergeMatchScorers = (fresh, archived, sameSeason) => {
  const merged = new Map(fresh);
  if (!archived || !sameSeason) return merged;
  for (const [kickoff, oldList] of Object.entries(archived)) {
    const newList = merged.get(kickoff);
    /** @param {S[] | undefined} list */
    const points = (list) => sum(list ?? [], (s) => s.g + s.a);
    if (!newList || points(oldList) > points(newList)) {
      if (newList) console.warn(`match ${kickoff}: fresh scorers look incomplete, keeping the archived list`);
      merged.set(kickoff, oldList);
    }
  }
  return merged;
};
