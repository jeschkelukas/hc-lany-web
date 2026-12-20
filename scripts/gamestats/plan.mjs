// @ts-check
// When the data update runs. cron-job.org starts the "Update data" workflow every 15 minutes (:00,
// :15, :30, :45 via workflow_dispatch; an hourly GitHub schedule is the backup). Each run first
// does a quick check (scripts/gate.mjs: only the public GameStats schedule against the snapshot
// committed in git) and runs the full update (npm run data:update) only when
//   - a result is new or changed (also a game that was live in the snapshot and is final now),
//   - a game of ours was added, moved or removed, or a new season started,
//   - a recent game's public match page changed (scorers, assists, line-ups corrected after the
//     game; checked on the first run of every hour for games up to GAME_WATCH_DAYS old),
//   - a player's photo changed on GameStats (player pages, also checked on the first run of every
//     hour; the update then reads every player page and downloads the new photos),
//   - it is the daily refresh (first run after 04:00 Prague time: late corrections, rosters,
//     player pages),
//   - or the run is forced.
// The running score of a live game never needs an update: the site reads it from /api/live.
// A data commit happens only when the data really changed (scripts/data-changed.mjs), and every
// push to main is built and deployed by Cloudflare Pages – so builds follow data changes.
// Pure functions only (shared by scripts and the /api/live function).

/** @import { Schedule, ScheduleMatch } from "./schedule.mjs" */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

// Kick-off times are Prague local time (the season is in winter, CET).
/** @param {{ kickoff: string }} m */
export const kickoffDate = (m) => new Date(`${m.kickoff.replace(" ", "T")}:00+01:00`);

// A played (or running) game's public match page is read on every full update while the game is
// up to two weeks old, so late corrections (e.g. assists) show up by the next daily refresh; older
// games are read once and then kept from the snapshot.
export const GAME_REFRESH_DAYS = 14;
/**
 * @param {{ kickoff: string }} m
 * @param {object | null | undefined} entry the stored game, if any
 * @param {Date} now
 */
export const gameDue = (m, entry, now) => !entry || now.getTime() - kickoffDate(m).getTime() <= GAME_REFRESH_DAYS * DAY;

// After a game its match page is often corrected (scorer, assists) without the score changing, which
// the schedule check cannot see. So on the first run of every hour the gate also reads the pages of
// games played in the last few days and compares them with the snapshot.
export const GAME_WATCH_DAYS = 3;
/** The first run of an hour (the :00 run). @param {Date} now */
export const isHourlyWindow = (now) => now.getUTCMinutes() < 15;

/**
 * Finished games of ours whose match page the gate reads on this run.
 * @param {{ fresh: Schedule, now: Date }} input
 * @returns {(ScheduleMatch & { kickoff: string, score: [number, number], url: string })[]}
 */
export const gamesToWatch = ({ fresh, now }) => isHourlyWindow(now)
  ? fresh.matches.flatMap((m) => {
    if (!m.kickoff || !m.score || !m.url || m.live) return [];
    const age = now.getTime() - kickoffDate({ kickoff: m.kickoff }).getTime();
    return age >= 0 && age <= GAME_WATCH_DAYS * DAY ? [{ ...m, kickoff: m.kickoff, score: m.score, url: m.url }] : [];
  })
  : [];

/**
 * Whether a re-read match page differs from the stored game (periods, timeline, line-ups). A page
 * with fewer goals than both the score and the stored timeline counts as a glitch, as in the update.
 * @param {{ periods: unknown, events: { type: string }[], lineups: unknown } | null | undefined} stored
 * @param {{ periods: unknown, events: { type: string }[], lineups: unknown }} page
 * @param {[number, number]} score
 */
export const gamePageChanged = (stored, page, score) => {
  if (!stored) return true;
  /** @param {{ events: { type: string }[] }} g */
  const goals = (g) => g.events.filter((e) => e.type === "goal").length;
  if (goals(page) < score[0] + score[1] && goals(page) < goals(stored)) return false;
  /** @param {{ periods: unknown, events: unknown, lineups: unknown }} g */
  const facts = (g) => JSON.stringify([g.periods, g.events, g.lineups]);
  return facts(page) !== facts(stored);
};

/**
 * The first roster player whose GameStats photo differs from the stored one (a new upload gets a new
 * URL), or null. Players whose page was not read are skipped.
 * @param {Record<string, { photoUrl?: string | null }> | null | undefined} stored snapshot.roster
 * @param {Map<string, { photoUrl: string | null }>} pages freshly read player pages by name
 * @returns {string | null}
 */
export const photoChanged = (stored, pages) => {
  for (const [name, page] of pages) {
    if (!stored?.[name] || !page.photoUrl) continue;
    if (page.photoUrl !== (stored[name].photoUrl ?? null)) return name;
  }
  return null;
};

/** Daily refresh window: the run that starts between 04:00 and 04:14 Prague time (the :00 run). */
export const DAILY_HOUR = 4;
/** @param {Date} now */
export const isDailyWindow = (now) => {
  const y = now.getUTCFullYear();
  /** @param {number} m */
  const lastSunday = (m) => { const d = new Date(Date.UTC(y, m + 1, 0, 1)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d; };
  const local = new Date(now.getTime() + (now >= lastSunday(2) && now < lastSunday(9) ? 2 : 1) * 3_600_000);
  return local.getUTCHours() === DAILY_HOUR && local.getUTCMinutes() < 15;
};

/**
 * The gate decision. `fresh` is the parsed GameStats schedule ({ league, matches }), `snapshot` the
 * committed data/gamestats/snapshot.json. Returns a reason string (run the update) or null (skip).
 * @param {{ fresh: Schedule, snapshot: { schedule?: Schedule | null } | null | undefined, now: Date, force?: boolean }} input
 * @returns {string | null}
 */
export const gateReason = ({ fresh, snapshot, now, force = false }) => {
  if (force) return "forced";
  const known = snapshot?.schedule;
  if (!known?.matches) return "no snapshot";
  if (fresh.league !== known.league) return "new season";
  /** @param {ScheduleMatch} m */
  const key = (m) => `${m.kickoff}|${m.home}|${m.away}`;
  const byKey = new Map(known.matches.map((m) => [key(m), m]));
  // A final result (new, changed, or a game that was live last time) runs right away; the running
  // score of a live game does not.
  const changed = fresh.matches.find((m) => m.score && !m.live
    && (JSON.stringify(m.score) !== JSON.stringify(byKey.get(key(m))?.score ?? null) || byKey.get(key(m))?.live));
  if (changed?.score) return `result ${changed.home} – ${changed.away} ${changed.score.join(":")}`;
  const freshKeys = new Set(fresh.matches.map(key));
  const moved = fresh.matches.find((m) => !byKey.has(key(m))) ?? known.matches.find((m) => !freshKeys.has(key(m)));
  if (moved) return `schedule changed (${moved.home} – ${moved.away}, ${moved.kickoff ?? "no date"})`;
  if (isDailyWindow(now)) return "daily refresh";
  return null;
};

/** Gate reason of a changed player photo (the update then reads every player page). */
export const PHOTO_REASON = "player photo changed";

/**
 * The gate's step outputs: `full` runs the update, `daily` also reads every player page and checks
 * every image again (daily refresh, forced run, first snapshot, a new season or a new photo).
 * @param {{ reason: string | null, force: boolean, now: Date }} input
 * @returns {{ full: boolean, daily: boolean }}
 */
export const gateOutputs = ({ reason, force, now }) => ({
  full: Boolean(reason),
  daily: force || isDailyWindow(now) || (reason ?? "").startsWith("no snapshot") || (reason ?? "").startsWith("new season")
    || (reason ?? "").startsWith(PHOTO_REASON),
});
