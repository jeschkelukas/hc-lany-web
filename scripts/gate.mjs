// @ts-check
// Quick check before the data update (GitHub Actions, step "gate"; locally: node scripts/gate.mjs).
// Reads the public GameStats schedule and compares it with the snapshot committed in git; on the
// first run of every hour also the match pages of the last few days' games and the roster's player
// pages (new photos; rules in
// scripts/gamestats/plan.mjs). Writes full=true|false and daily=true|false to the step
// outputs. Any error here means "update" – a broken check never freezes the data.
import { appendFileSync } from "node:fs";
import { TEAM, download, errorMessage, matchSlug } from "./gamestats/util.mjs";
import { SCHEDULE_SOURCE, parseSchedule } from "./gamestats/schedule.mjs";
import { leanSchedule } from "./gamestats/lean.mjs";
import { fetchGames } from "./gamestats/game.mjs";
import { fetchPlayerPages } from "./gamestats/player.mjs";
import { PHOTO_REASON, gamePageChanged, gamesToWatch, gateOutputs, gateReason, isHourlyWindow, photoChanged } from "./gamestats/plan.mjs";
import { playerUrl } from "./gamestats/scoring.mjs";
import { loadSnapshot } from "./gamestats/snapshot.mjs";

const now = new Date();
const force = process.env.FORCE === "true" || process.env.REFRESH_GAMES === "true";
const reason = await (async () => {
  const html = await download(SCHEDULE_SOURCE);
  const fresh = leanSchedule(html, TEAM) ?? parseSchedule(html, TEAM);
  if (!fresh) throw new Error("schedule not parsed");
  const snapshot = loadSnapshot();
  const reason = gateReason({ fresh, snapshot, now, force });
  if (reason) return reason;
  // A page that cannot be read is skipped (warned in fetchGames); the next hour tries again.
  const watch = gamesToWatch({ fresh, now });
  const pages = await fetchGames(watch);
  const corrected = watch.find((m) => {
    const page = pages.get(m.kickoff);
    return page && gamePageChanged(snapshot?.matchGames?.[matchSlug(m)], page, m.score);
  });
  if (corrected) return `game page changed (${corrected.home} – ${corrected.away})`;
  if (!isHourlyWindow(now)) return null;
  // New photos on GameStats get a new URL; only the player pages show it for every player.
  const players = await fetchPlayerPages((snapshot?.rosterIds ?? []).map((r) => ({ name: r.name, url: playerUrl(r.id) })));
  const newPhoto = photoChanged(snapshot?.roster, players);
  return newPhoto ? `${PHOTO_REASON} (${newPhoto})` : null;
})().catch((error) => `check failed (${errorMessage(error)})`);

const { full, daily } = gateOutputs({ reason, force, now });
console.log(reason ? `gate: update (${reason})` : "gate: nothing new, skipping");
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `full=${full ? "true" : "false"}\ndaily=${daily ? "true" : "false"}\n`);
