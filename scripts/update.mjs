// @ts-check
// npm run data:update — downloads the current season from the public GameStats pages
// (https://mini.gamestats.cz/i/bnb-cup, no login) into data/gamestats/snapshot.json and the player
// photos and team logos into src/assets/gamestats/. The Astro build turns the snapshot into pages.
//
// Runs locally and in GitHub Actions (workflow "Update data", after the quick check scripts/gate.mjs);
// the workflow commits the snapshot when it really changed and Cloudflare Pages builds the push.
// The committed snapshot is the baseline for the guards below.
//
// Safeguards (unchanged from the old widgets): within one season points, played games and recorded
// scorers never go down; a player's season line with more games than HC Lány has played is a misread
// page and is dropped; columns are looked up by header. If GameStats cannot be read or parsed at all
// the script fails and the committed data stays as it is.

import { readFileSync } from "node:fs";
import { TEAM, download, errorMessage, hasKickoff, isOutage, matchSlug } from "./gamestats/util.mjs";
import { GOALIE, SOURCE, parseTeamScoring, playerUrl } from "./gamestats/scoring.mjs";
import { STANDINGS_SOURCE, parseStandings } from "./gamestats/standings.mjs";
import { SCHEDULE_SOURCE, parseLeagueMatches, parseSchedule } from "./gamestats/schedule.mjs";
import { fetchGames } from "./gamestats/game.mjs";
import { fetchPlayerPages, playerMatchesFromArchive, scorersByMatch } from "./gamestats/player.mjs";
import { gameDue } from "./gamestats/plan.mjs";
import { imageDownloads, saveImage } from "./gamestats/images.mjs";
import { guardSchedule, guardScoring, guardStandings, loadSnapshot, mergeMatchScorers, saveSnapshot } from "./gamestats/snapshot.mjs";

/** @import { Score } from "./gamestats/util.mjs" */
/** @import { ScheduleMatch, Schedule } from "./gamestats/schedule.mjs" */
/** @import { ScoringPlayer } from "./gamestats/scoring.mjs" */
/** @import { GameEvent, Game } from "./gamestats/game.mjs" */
/** @import { PlayerPage } from "./gamestats/player.mjs" */
/** @import { RosterEntry, RosterLine, RosterStats, StoredGame } from "./gamestats/snapshot.mjs" */

const daily = process.env.DAILY === "1";
const refreshGames = process.env.REFRESH_GAMES === "1" || process.argv.includes("--refresh-games");

/** @param {GameEvent[] | undefined} events */
const goalsOf = (events) => {
  /** @type {Score} */
  let before = [0, 0];
  return (events ?? []).flatMap((e) => {
    if (e.type !== "goal" || !e.score) return [];
    const side = e.score[0] > before[0] ? "home" : "away";
    before = e.score;
    return [{ ...e, side }];
  });
};

/**
 * A played (or running) game with a public match page.
 * @param {ScheduleMatch} m
 * @returns {m is ScheduleMatch & { kickoff: string, score: Score, url: string }}
 */
const hasGamePage = (m) => Boolean(m.kickoff && m.score && m.url);

const main = async () => {
  const updatedAt = new Date();
  const [statsHtml, overviewHtml, scheduleHtml] = await Promise.all([download(SOURCE), download(STANDINGS_SOURCE), download(SCHEDULE_SOURCE)]);

  const freshScoring = parseTeamScoring(statsHtml, TEAM);
  if (!freshScoring) throw new Error(`${TEAM} not found in GameStats scoring`);
  const freshStandings = parseStandings(overviewHtml, TEAM);
  if (!freshStandings) throw new Error(`${TEAM} not found in GameStats standings`);
  const freshSchedule = parseSchedule(scheduleHtml, TEAM);
  if (!freshSchedule) throw new Error(`${TEAM} not found in GameStats schedule`);

  // Thinner data than the archived snapshot (same season) is treated as a GameStats glitch.
  const archive = loadSnapshot();
  const sameSeason = archive?.league === freshScoring.league;
  const scoring = guardScoring(freshScoring, archive?.scoring, sameSeason);
  const standings = guardStandings(freshStandings, archive?.standings, sameSeason);
  const schedule = guardSchedule(freshSchedule, archive?.schedule, sameSeason);
  const leagueMatches = parseLeagueMatches(scheduleHtml, TEAM);

  // Public match pages: timeline, official period scores and both line-ups. Read for played or
  // running games up to two weeks old, older ones only when missing (gameDue).
  /** @type {Record<string, StoredGame>} */
  const games = { ...(archive?.matchGames ?? {}) };
  const needGames = schedule.matches.filter(hasGamePage)
    .filter((m) => refreshGames || gameDue(m, games[matchSlug(m)], updatedAt));
  const fetchedGames = await fetchGames(needGames);
  for (const m of needGames) {
    const fresh = fetchedGames.get(m.kickoff);
    if (!fresh) continue;
    const known = games[matchSlug(m)];
    // A page with fewer goals than both the score and the stored timeline is taken as a glitch.
    /** @param {Game} g */
    const count = (g) => goalsOf(g.events).length;
    const keep = known && count(fresh) < m.score[0] + m.score[1] && count(fresh) < count(known);
    if (keep) console.warn(`game ${matchSlug(m)}: page has ${count(fresh)} goals, keeping the stored ${count(known)}`);
    games[matchSlug(m)] = { ...(keep ? known : fresh), checkedAt: updatedAt.toISOString() };
  }

  // Roster: data/manual/roster.json plus every HC Lány player in this season's line-ups and scoring.
  /** @type {RosterEntry[]} */
  const manual = JSON.parse(readFileSync("data/manual/roster.json", "utf8")).players;
  const roster = [...manual];
  /** @param {string} name @param {string | null} id */
  const addPlayer = (name, id) => {
    if (id && !roster.some((r) => r.id === id)) roster.push({ name, id });
  };
  for (const m of schedule.matches.filter(hasKickoff)) {
    for (const p of games[matchSlug(m)]?.lineups?.find((l) => l.team === TEAM)?.players ?? []) addPlayer(p.name, p.id);
  }
  for (const p of scoring.players) addPlayer(p.name, p.id);
  roster.sort((x, y) => x.name.localeCompare(y.name, "cs"));
  const rosterChanged = JSON.stringify(roster) !== JSON.stringify(archive?.rosterIds ?? null);

  // Player pages are read only when something may have changed: a player's season line, a new
  // result, a new season, a new player, or the daily refresh (DAILY=1 from the gate; late edits).
  /** @param {ScoringPlayer} p */
  const lineOf = (p) => `${p.gp}|${p.g}|${p.a}|${p.pts}`;
  const archivedLine = new Map((sameSeason ? archive?.scoring?.players ?? [] : []).map((p) => [p.name, lineOf(p)]));
  /** @param {Schedule | null | undefined} s */
  const scoredGames = (s) => s?.matches?.filter((m) => m.score && !m.live).length ?? -1;
  const playedSoFar = schedule.matches.filter((m) => m.kickoff && m.score).length;
  const refreshPlayers = !sameSeason || !archive?.roster || rosterChanged
    || scoring.players.some((p) => archivedLine.get(p.name) !== lineOf(p))
    || scoredGames(schedule) !== scoredGames(archive?.schedule)
    || daily
    || Object.values(archive?.roster ?? {}).some((s) => (s.position === GOALIE && !s.games) || (s.gp !== undefined && s.gp > playedSoFar) || !s.seasons);
  /** @type {Map<string, PlayerPage>} */
  const pages = refreshPlayers ? await fetchPlayerPages(roster.map((r) => ({ name: r.name, url: playerUrl(r.id) }))) : new Map();

  // A line with more games than HC Lány has played is a misread page and is dropped (so is a
  // line without a game count).
  /**
   * @template {{ gp?: number }} L
   * @param {L | null | undefined} line
   * @param {string} name
   * @returns {L | null | undefined}
   */
  const plausible = (line, name) => {
    if (!line || (line.gp !== undefined && line.gp <= playedSoFar)) return line;
    console.warn(`roster: ${name} has ${line.gp} games, more than the ${playedSoFar} played, ignoring that line`);
    return null;
  };
  /** @param {RosterLine | null | undefined} old @param {RosterStats} fresh */
  const lostGames = (old, fresh) => old?.gp !== undefined && old.gp > fresh.gp;
  /** @type {Record<string, RosterLine>} */
  const rosterStats = Object.fromEntries(roster.map(({ name, id }) => {
    const page = plausible(pages.get(name), name);
    const old = sameSeason ? plausible(archive?.roster?.[name], name) : null;
    /** @type {RosterStats | null | undefined} */
    const fresh = page && {
      id, number: page.number, position: page.position, gp: page.gp, g: page.g, a: page.a, pts: page.pts, pim: page.pim,
      photoUrl: page.photoUrl, seasons: page.seasons, matches: page.matches,
    };
    // Goalies keep the games they were listed in, for their goals against.
    if (fresh && fresh.position === GOALIE) fresh.games = fresh.matches.map((m) => m.kickoff).sort();
    if (fresh && old && lostGames(old, fresh)) console.warn(`roster: ${name} lost games (${fresh.gp} < ${old.gp}), keeping the archived line`);
    return [name, (fresh && !lostGames(old, fresh) ? fresh : old) ?? { id }];
  }));

  // Per-game points of every HC Lány scorer; players whose page was not read keep the snapshot's.
  const playerMatches = [
    ...playerMatchesFromArchive(sameSeason ? archive?.matchScorers : null, new Set(roster.map((r) => r.name).filter((n) => !pages.has(n)))),
    ...[...pages].map(([name, page]) => ({ name, matches: page.matches })),
  ];
  const scorers = mergeMatchScorers(scorersByMatch(playerMatches), archive?.matchScorers, sameSeason);

  // Images: player photos and team logos (cached by GameStats upload URL, checked again daily).
  /** @type {Record<string, string>} */
  const photos = {};
  for (const r of roster) {
    const url = rosterStats[r.name]?.photoUrl ?? scoring.players.find((p) => p.name === r.name)?.photoUrl;
    const file = await saveImage("players", url, { recheck: daily });
    if (file) photos[r.name] = file;
  }
  /** @type {Record<string, string>} */
  const logos = {};
  for (const t of standings.teams) {
    const file = await saveImage("logos", t.logoUrl, { recheck: daily });
    if (file) logos[t.name] = file;
  }

  saveSnapshot({
    league: scoring.league,
    updatedAt: updatedAt.toISOString(),
    scoring, standings, schedule, leagueMatches,
    rosterIds: roster, roster: rosterStats,
    matchScorers: Object.fromEntries([...scorers].sort()),
    matchGames: Object.fromEntries(Object.entries(games).sort()),
    images: { photos, logos },
  });

  console.log(`data:update ${scoring.league}: ${scoring.players.length} scorers, ${standings.teams.length} teams, ${schedule.matches.length} matches, `
    + `${roster.length} players (${pages.size} pages read), ${fetchedGames.size} game pages read, ${imageDownloads()} images downloaded`);
};

// An outage keeps the committed data and lets the rest of the workflow run; the next run (in 15 min)
// tries again. Anything else (a changed page, a bug) still fails the job.
main().catch((error) => {
  if (isOutage(error)) {
    console.log(`::warning::GameStats unreachable, data kept as they are: ${errorMessage(error)}`);
    return;
  }
  console.error(error);
  process.exit(1);
});
