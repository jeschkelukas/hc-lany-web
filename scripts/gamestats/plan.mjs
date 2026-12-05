// How often the expensive parts run. Every trigger (the Cloudflare Cron Worker, every 15 minutes)
// first does a quick check (gate.mjs: the public GameStats schedule plus /build.json of the deployed
// site); the full rebuild runs only when a result is new or changed, the last full build is older
// than FULL_EVERY, or HC Lány is playing right now and the last full build is older than LIVE_EVERY.
// Pure functions only: shared by scripts/ (Node) and workers/cron (Cloudflare Workers runtime).

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
// Cloudflare Pages allows 500 builds a month on the free plan: a periodic rebuild every 6 hours is
// ~120 builds, results add 2–3 a week and a live game at most two (the running score itself comes
// from /api/live, not from rebuilds).
export const FULL_EVERY = 6 * HOUR;
export const LIVE_EVERY = HOUR;
// Runs start a few minutes late; without the slack an hourly step would slip to every other run.
export const SLACK = 5 * MINUTE;

// Kick-off times are Prague local time (the season is in winter, CET).
export const kickoffDate = (m) => new Date(`${m.kickoff.replace(" ", "T")}:00+01:00`);

// A played (or running) game's public match page is read on every full build while the game is
// up to two weeks old, so late corrections (e.g. assists) show up within the hour; older games are
// read once and then kept from the snapshot.
export const GAME_REFRESH_DAYS = 14;
export const gameDue = (m, entry, now) => !entry || now - kickoffDate(m) <= GAME_REFRESH_DAYS * DAY;

// The gate decision. `fresh` is the parsed GameStats schedule, `built` the deployed /build.json
// ({ builtAt, league, results: [{ kickoff, home, away, score, live }] }), `now` a Date.
// Returns a reason string (rebuild) or null (skip).
export const decide = ({ fresh, built, now, force = false }) => {
  if (force) return "forced";
  if (!built?.builtAt || !built.results) return "last build unknown";
  if (fresh.league !== built.league) return "new season";
  const key = (m) => `${m.kickoff}|${m.home}|${m.away}`;
  const known = new Map(built.results.map((m) => [key(m), m]));
  // A final result (new, changed, or a game that was live last time) rebuilds right away; the
  // running score of a live game does not (see LIVE_EVERY).
  const changed = fresh.matches.find((m) => m.score && !m.live
    && (JSON.stringify(m.score) !== JSON.stringify(known.get(key(m))?.score ?? null) || known.get(key(m))?.live));
  if (changed) return `result ${changed.home} – ${changed.away} ${changed.score.join(":")}`;
  const age = now - new Date(built.builtAt);
  const live = fresh.matches.find((m) => m.live);
  if (live && age >= LIVE_EVERY - SLACK) return `live ${live.home} – ${live.away}, last build ${Math.round(age / MINUTE)} min ago`;
  if (age >= FULL_EVERY - SLACK) return `last build ${Math.round(age / MINUTE)} min ago`;
  return null;
};
