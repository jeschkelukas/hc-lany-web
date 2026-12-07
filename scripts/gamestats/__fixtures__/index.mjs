// @ts-check
// Saved, trimmed GameStats pages for the unit tests (this folder, from
// https://mini.gamestats.cz/i/bnb-cup on 7 Dec 2026). Test-only: nothing in the data update imports it.
import { readFileSync } from "node:fs";

/** @param {"schedule" | "overview" | "stats" | "game" | "player" | "goalie"} name */
export const fixture = (name) => readFileSync(new URL(`./${name}.html`, import.meta.url), "utf8");

/**
 * The schedule page with one of our games turned live (the LIVE badge GameStats shows in the last
 * column while a game runs), as no game was running when the page was saved.
 * @param {string} kickoffText the date cell text of the game, e.g. "04. 12. 2026 21:50"
 * @param {string} [period]
 */
export const scheduleWithLive = (kickoffText, period = "2. třetina") => {
  const html = fixture("schedule");
  const at = html.indexOf(`${kickoffText}</a>`);
  if (at < 0) throw new Error(`no game at ${kickoffText}`);
  const end = html.indexOf("</tr>", at);
  const row = html.slice(at, end).replace('<td class="text-end"></td>', `<td class="text-end"><span class="badge badge-live">LIVE</span> ${period}</td>`);
  return html.slice(0, at) + row + html.slice(end);
};
