// Pure rules of the archive (src/lib/archive.ts): which table rows and teams are ours, how a club
// report is paired with a game, how a season's record is summed up. Kept free of astro:content so
// the unit tests can import them.
import { TEAM, slugify } from "./format";
import type { MatchView, Score } from "./model";
import type { ArchiveCompetition } from "./schema";
import type { StandingRow } from "./current";
import type { LeagueMove } from "./placements";

export const isOurs = (team: string) => team === TEAM || /^HC Lány\b/i.test(team) || /^Lány\b/i.test(team);
// Which of our teams a table row is: "HC LÁNY", "Lány A", "HC Lány B", "HC Lány dorost"…
export const squadOf = (team: string) => (/\bB\b/.test(team) ? "B" : /dorost/i.test(team) ? "dorost" : /žác|žák/i.test(team) ? "žáci" : "A");
/** Our row in a table of the competition played by `compTeam` (A, B, juniors are told apart). */
export const isOursIn = (rowTeam: string, compTeam: string) => isOurs(rowTeam) && squadOf(rowTeam) === squadOf(compTeam);

export const stems = (name: string) => slugify(name).split("-").filter((w) => w.length >= 4 && !/^\d+$/.test(w)).map((w) => w.slice(0, 5));
const DAY = 86_400_000;

/** The part of a news entry the pairing reads (a parsed club match report). */
export interface ReportEntry {
  data: { date: string; report?: { score: Score | number[]; opponent: string; matchDate?: string | null } | null };
}

// Pairs a report with a game by score (Lány-first), opponent name and date (the stated match date,
// or a publish date up to 30 days after the game) — the rule of the old widgets.
export const reportFits = (entry: ReportEntry, m: MatchView): boolean => {
  const r = entry.data.report;
  if (!r || !m.score || !m.ours || !m.date) return false;
  const ours = m.ours === "home" ? m.score : [m.score[1], m.score[0]];
  if (ours[0] !== r.score[0] || ours[1] !== r.score[1]) return false;
  const want = stems(m.opponent);
  if (!stems(r.opponent).some((s) => want.includes(s))) return false;
  if (r.matchDate) return r.matchDate === m.date;
  const game = Date.parse(m.date);
  const published = Date.parse(entry.data.date);
  return published >= game - DAY && published <= game + 30 * DAY;
};

export const toStandings = (c: Pick<ArchiveCompetition, "standings" | "team">): StandingRow[] => {
  const rows = c.standings ?? [];
  // One row of ours in the table is ours whatever its name ("HC Lány" in the B team's league);
  // with more of our teams in one table, A / B / juniors are told apart by the name.
  const ourRows = rows.filter((s) => isOurs(s.team));
  const mine = (team: string) => (ourRows.length === 1 ? isOurs(team) : isOursIn(team, c.team));
  return rows.map((s, i) => ({
  rank: s.rank ?? i + 1, team: mine(s.team) ? c.team.replace(/ A$/, "") : s.team, gp: s.gp, w: s.w, otw: s.otw ?? null, d: s.d, otl: s.otl ?? null, l: s.l,
  gf: s.gf, ga: s.ga, pts: s.pts,
  scoreText: s.gf != null && s.ga != null ? `${s.gf}:${s.ga}` : "–",
  form: [], logo: null, ours: mine(s.team),
  }));
};

const rowKey = (r: StandingRow) => [r.rank, r.gp, r.w, r.otw, r.d, r.otl, r.l, r.gf, r.ga, r.pts].join("/");
/** Tables of two of our teams in one league: the same table, each marking its own row under the club name. */
export const sameTable = (a: StandingRow[], b: StandingRow[]) => a.length > 0 && a.length === b.length
  && a.every((r, i) => { const o = b[i]!; return rowKey(r) === rowKey(o) && (r.ours || o.ours || r.team === o.team); });
/** One table of several of our teams: every one of our rows marked, each under its own name (A, B…). */
export const mergeTables = (tables: StandingRow[][]): StandingRow[] => (tables[0] ?? []).map((r, i) => {
  const rows = tables.map((t) => t[i] ?? r);
  return { ...r, team: (rows.find((x) => !x.ours) ?? r).team, ours: rows.some((x) => x.ours) };
});

export type RosterGroup = "goalies" | "defense" | "forwards" | "other";
export const groupOf = (pos: string | null | undefined): RosterGroup => {
  const p = (pos ?? "").toLowerCase();
  return /gólman|golman|brank/.test(p) ? "goalies" : /obr/.test(p) ? "defense" : /útoč|utoc/.test(p) ? "forwards" : "other";
};

/** What a season summary needs of a competition. */
export interface SummaryInput {
  id: string; label: string; team: string; standings: StandingRow[]; matches: MatchView[];
}

export interface CompetitionSummary {
  competitionId: string;
  label: string;
  team: string;
  final: boolean; // false while the season is running
  place: number | null;
  teams: number | null;
  w: number; d: number; l: number; games: number;
  gf: number | null; ga: number | null; pts: number | null;
  hasTable: boolean;
  approx: boolean;
  stage: string | null; // stage of the final place ("nadstavba, skupina A")
  move: LeagueMove | null; // promoted or relegated after the season
  earlier: { stage: string | null; place: number | null; teams: number | null }[]; // earlier stages
  note: string | null;
  sources: string[];
}

/** Our place and record in one competition: from the table when there is one, else from the games. */
export const summarize = (c: SummaryInput, final: boolean): CompetitionSummary => {
  const row = c.standings.find((t) => t.ours);
  const played = c.matches.filter((m) => m.result && m.ours);
  const fromGames = {
    w: played.filter((m) => m.result === "w").length, d: played.filter((m) => m.result === "d").length, l: played.filter((m) => m.result === "l").length,
    gf: played.reduce((a, m) => a + (m.ours === "home" ? m.score![0] : m.score![1]), 0), ga: played.reduce((a, m) => a + (m.ours === "home" ? m.score![1] : m.score![0]), 0),
  };
  const useRow = !!row && row.w != null;
  return {
    competitionId: c.id, label: c.label, team: c.team, final,
    place: row?.rank ?? null, teams: c.standings.length || null,
    w: useRow ? (row!.w ?? 0) + (row!.otw ?? 0) : fromGames.w,
    d: useRow ? row!.d ?? 0 : fromGames.d,
    l: useRow ? (row!.l ?? 0) + (row!.otl ?? 0) : fromGames.l,
    games: useRow ? row!.gp ?? played.length : played.length,
    gf: useRow ? row!.gf : played.length ? fromGames.gf : null,
    ga: useRow ? row!.ga : played.length ? fromGames.ga : null,
    pts: row?.pts ?? null,
    hasTable: !!row,
    approx: false, stage: null, move: null, earlier: [], note: null, sources: [],
  };
};
