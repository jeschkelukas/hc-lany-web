// @ts-check
// Quick check before the data update (GitHub Actions, step "gate"; locally: node scripts/gate.mjs).
// Reads only the public GameStats schedule and compares it with the snapshot committed in git
// (rules in scripts/gamestats/plan.mjs). Writes full=true|false and daily=true|false to the step
// outputs. Any error here means "update" – a broken check never freezes the data.
import { appendFileSync } from "node:fs";
import { TEAM, download, errorMessage } from "./gamestats/util.mjs";
import { SCHEDULE_SOURCE, parseSchedule } from "./gamestats/schedule.mjs";
import { leanSchedule } from "./gamestats/lean.mjs";
import { gateReason, isDailyWindow } from "./gamestats/plan.mjs";
import { loadSnapshot } from "./gamestats/snapshot.mjs";

const now = new Date();
const force = process.env.FORCE === "true" || process.env.REFRESH_GAMES === "true";
const reason = await (async () => {
  const html = await download(SCHEDULE_SOURCE);
  const fresh = leanSchedule(html, TEAM) ?? parseSchedule(html, TEAM);
  if (!fresh) throw new Error("schedule not parsed");
  return gateReason({ fresh, snapshot: loadSnapshot(), now, force });
})().catch((error) => `check failed (${errorMessage(error)})`);

const daily = force || isDailyWindow(now) || (reason ?? "").startsWith("no snapshot") || (reason ?? "").startsWith("new season");
console.log(reason ? `gate: update (${reason})` : "gate: nothing new, skipping");
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `full=${reason ? "true" : "false"}\ndaily=${daily ? "true" : "false"}\n`);
