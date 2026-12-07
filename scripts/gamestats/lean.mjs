// @ts-check
// Lean reading of the GameStats schedule for the Cloudflare Workers free plan (10 ms CPU per cron
// run, network waits not counted). No DOM, no pass over the whole page: indexOf finds the league
// section with HC Lány and, by the team id in `data-filter-teams`, only our ~20 rows; just those
// rows are split into cells. Result has the same shape as parseSchedule() (schedule.mjs), which
// stays the fallback when the markup changes. Measured CPU: see README → "CPU budget".
import { cellsOf, decode, parseScore, stripTags, toKey, GAMESTATS } from "./util.mjs";

/** @import { Schedule, ScheduleMatch } from "./schedule.mjs" */

// Resolved and checked as in parseSchedule(): relative to the league page, https only.
/** @param {string | undefined} cell @returns {string | null} */
const linkIn = (cell) => {
  const i = cell ? cell.indexOf('href="') : -1;
  if (!cell || i < 0) return null;
  const url = new URL(decode(cell.slice(i + 6, cell.indexOf('"', i + 6))), GAMESTATS);
  return url.protocol === "https:" ? url.href : null;
};

/**
 * { league, matches } like parseSchedule, or null when the page does not look as expected.
 * @param {string} html
 * @param {string} team
 * @returns {Schedule | null}
 */
export const leanSchedule = (html, team) => {
  // our team's option in the filter of its league: <option value="<id>">HC Lány</option>
  const opt = html.indexOf(`">${team}</option>`);
  if (opt < 0) return null;
  const idStart = html.lastIndexOf('value="', opt) + 7;
  const teamId = html.slice(idStart, opt);
  const start = html.lastIndexOf("<section", opt);
  const end = html.indexOf("</section>", opt);
  if (start < 0 || end < 0 || !teamId || teamId.length > 40) return null;
  const leagueAt = html.indexOf('<p class="text-secondary mb-3">', start);
  const league = leagueAt > 0 && leagueAt < end ? (decode(html.slice(leagueAt + 31, html.indexOf("</p>", leagueAt))).split(" · ")[0] ?? "").trim() : "";
  /** @type {ScheduleMatch[]} */
  const matches = [];
  let at = start;
  for (;;) {
    at = html.indexOf('data-filter-teams="', at);
    if (at < 0 || at > end) break;
    const attrEnd = html.indexOf('"', at + 19);
    const rowEnd = html.indexOf("</tr>", attrEnd);
    if (html.slice(at + 19, attrEnd).includes(teamId)) {
      const c = cellsOf(html.slice(attrEnd, rowEnd));
      const [date = "", home = "", score = "", away = "", last] = c;
      if (c.length >= 4) {
        const live = last?.includes("badge-live") ?? false;
        matches.push({
          kickoff: toKey(stripTags(date)), home: stripTags(home), away: stripTags(away),
          score: parseScore(stripTags(score)), live,
          note: last ? stripTags(last).replace(/^LIVE\s*/, "") : "",
          url: linkIn(score) ?? linkIn(date) ?? linkIn(last),
        });
      }
    }
    at = rowEnd;
  }
  return matches.length ? { league, matches } : null;
};

/**
 * FNV-1a 32-bit: a cheap fingerprint of our rows, to compare with the last run (KV).
 * @param {string} s
 */
export const fnv1a = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16);
};

/**
 * Fingerprint of what matters for a rebuild: league, kick-offs, teams, scores, live flags.
 * @param {Schedule} s
 */
export const scheduleHash = (s) => fnv1a(`${s.league}|${s.matches.map((m) => `${m.kickoff},${m.home},${m.away},${m.score?.join(":") ?? ""},${m.live ? 1 : 0}`).join(";")}`);

// Prague calendar day "YYYY-MM-DD" without Intl (whose first use costs CPU in a fresh isolate):
// CET, CEST between the last Sundays of March and October (01:00 UTC), as in the EU.
/** @param {number} y @param {number} m */
const lastSunday = (y, m) => { const d = new Date(Date.UTC(y, m + 1, 0, 1)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d; };
/** @param {Date} date */
export const pragueDay = (date) => {
  const y = date.getUTCFullYear();
  const summer = date >= lastSunday(y, 2) && date < lastSunday(y, 9);
  return new Date(date.getTime() + (summer ? 2 : 1) * 3_600_000).toISOString().slice(0, 10);
};

export { GAMESTATS };
