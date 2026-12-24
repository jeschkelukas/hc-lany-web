// The current season, built from the GameStats snapshot (data/gamestats/snapshot.json, written by
// `npm run data:update`) and the hand-entered data in data/manual/. Ports the logic of the old
// widgets: the club's draw with bye weeks and moved games, friendlies, hand-entered penalties and
// notes (HC Lány-first), goals per period, goalies' goals against and season average.
import { competitionName } from "./competition";
import snapshotJson from "../../data/gamestats/snapshot.json";
import seasonJson from "../../data/manual/season-2026-27.json";
import extrasJson from "../../data/manual/match-extras.json";
import teamLogosJson from "../../data/manual/team-logos.json";
import { timeInPeriod, periodOfClock } from "../../scripts/gamestats/clock.mjs";
import { TEAM, flipName, slugify, decimal } from "./format";
import { orient, parsePair, resultOf, type Goal, type Lineup, type MatchNote, type MatchView, type Score, type Side } from "./model";
import { dict } from "../i18n";

/* eslint-disable @typescript-eslint/no-explicit-any */
const snapshot = snapshotJson as any;
const season = seasonJson as any;
const extras = (extrasJson as any).games as Record<string, { periods?: string[]; penalties?: string; notes?: (string | { player?: string; text: string })[] }>;

export const CURRENT_SEASON_ID: string = season.season;
export const CURRENT_SEASON_LABEL: string = season.label;
/** GameStats league name as published ("2. liga 2026/27"); compared by the automation, not shown. */
export const CURRENT_LEAGUE_RAW: string = snapshot.league ?? season.league;
/** Display name ("BNB Cup 2. liga"), see src/lib/competition.ts. */
export const LEAGUE_LABEL: string = competitionName(CURRENT_LEAGUE_RAW);
export const CURRENT_LEAGUE = LEAGUE_LABEL;
export const UPDATED_AT: string | null = snapshot.updatedAt ?? null;
export const GAMESTATS_URL = "https://mini.gamestats.cz/i/bnb-cup";
export const GOALIE = "Brankář";

const images = (snapshot.images ?? { photos: {}, logos: {} }) as { photos: Record<string, string>; logos: Record<string, string> };
/** GameStats name ("Last First") -> image file in src/assets/gamestats/players/. */
export const photoFileOf = (gsName: string): string | null => images.photos[gsName] ?? null;
const extraLogos = teamLogosJson as { logos: Record<string, string>; aliases: Record<string, string> };
export const logoFileOf = (team: string): string | null => {
  const name = extraLogos.aliases[team] ?? team;
  return images.logos[team] ?? images.logos[name] ?? extraLogos.logos[name] ?? null;
};

const kickoffSlug = (kickoff: string, home: string, away: string) => `${kickoff.slice(0, 10)}-${slugify(home === TEAM ? away : home)}`;
const sideOf = (home: string, away: string): Side | null => (home === TEAM ? "home" : away === TEAM ? "away" : null);

// Every goal with its side (from the running score) and period: GameStats gives the period; without
// it the hand-entered periods (goals taken in order) or else the 15-minute clock.
export const goalsFrom = (events: any[] | undefined, ours: Side | null, handPeriods: Score[] | null): Goal[] | null => {
  if (!events?.length) return null;
  let before: Score = [0, 0];
  const raw = events.filter((e) => e.type === "goal" && e.score).map((e) => {
    const side: Side = e.score[0] > before[0] ? "home" : "away";
    before = e.score;
    return { e, side };
  });
  let periods: number[] = raw.map(({ e }) => (Number.isInteger(e.period) ? e.period : NaN));
  if (periods.some(Number.isNaN)) {
    let filled = false;
    if (handPeriods?.length === 3) {
      const out: number[] = [];
      handPeriods.forEach(([h, a], p) => { for (let i = 0; i < h + a; i += 1) out.push(p); });
      if (out.length === raw.length) { periods = out; filled = true; }
    }
    if (!filled) periods = raw.map(({ e }) => periodOfClock(e.time) ?? 0);
  }
  return raw.map(({ e, side }, i) => ({
    period: periods[i]!,
    time: timeInPeriod(e.time, periods[i]),
    clock: e.time ?? null,
    side,
    ours: side === ours,
    score: e.score as Score,
    scorer: e.scorer ? flipName(e.scorer.replace(/^#\d+\s*/, "")) : null,
    assists: (e.assists ?? []).map((a: string) => flipName(a.replace(/^#\d+\s*/, ""))),
  }));
};

/** Goals per period (0..2) as home:away pairs. */
export const tally = (goals: Goal[]): Score[] =>
  [0, 1, 2].map((p) => [goals.filter((g) => g.period === p && g.side === "home").length, goals.filter((g) => g.period === p && g.side === "away").length] as Score);

// --------------------------------------------------------------------------- matches

export interface RawMatch { kickoff: string | null; home: string; away: string; score: Score | null; live: boolean; note: string; url: string | null }
const gsMatches: RawMatch[] = snapshot.schedule?.matches ?? [];
const games: Record<string, any> = snapshot.matchGames ?? {};
const matchScorers: Record<string, { name: string; g: number; a: number; pts: number }[]> = snapshot.matchScorers ?? {};

const buildMatches = (): MatchView[] => {
  const pairKey = (m: { home: string; away: string }) => `${m.home}|${m.away}`;
  const live = new Map(gsMatches.map((m) => [pairKey(m), m]));
  const out: MatchView[] = [];
  const base = (home: string, away: string): Pick<MatchView, "seasonId" | "competitionId" | "competition" | "team" | "home" | "away" | "ours" | "opponent" | "source"> => {
    const ours = sideOf(home, away);
    return { seasonId: CURRENT_SEASON_ID, competitionId: "bnb-cup", competition: LEAGUE_LABEL, team: TEAM, home, away, ours, opponent: ours === "home" ? away : home, source: "gamestats" };
  };
  const fromGameStats = (m: RawMatch, round: string | null, planned: string | null, halfBreak = false): MatchView => {
    const kickoff = m.kickoff ?? planned ?? "";
    const slug = kickoff ? kickoffSlug(kickoff, m.home, m.away) : null;
    const b = base(m.home, m.away);
    const extra = slug ? extras[slug] : undefined;
    const game = slug ? games[slug] : undefined;
    const hand = (extra?.periods ?? []).map(parsePair).filter((p): p is Score => Boolean(p)).map((p) => orient(p, b.ours));
    const penalties = extra?.penalties ? parsePair(extra.penalties) : null;
    const goals = goalsFrom(game?.events, b.ours, hand.length === 3 ? hand : null);
    let periods: Score[] | null = game?.periods ?? null;
    let periodsEstimated = false;
    if (!periods && hand.length) periods = hand;
    if (!periods && goals && m.score && goals.length === m.score[0] + m.score[1]) { periods = tally(goals); periodsEstimated = true; }
    const ourLineup = game?.lineups?.find((l: any) => l.team === TEAM);
    const notes: MatchNote[] = (extra?.notes ?? []).map((n) => (typeof n === "string" ? { text: n } : n)).filter((n) => n.text?.trim()).map((n: any) => ({
      player: n.player ? flipName(n.player) : null,
      number: n.player ? ourLineup?.players.find((p: any) => p.name === n.player)?.number ?? null : null,
      text: n.text.trim(),
      goal: n.goal ?? null,
      badge: n.badge ?? null,
    }));
    const status = m.live ? "live" : m.score ? "played" : "upcoming";
    return {
      ...b,
      key: `gs:${slug ?? pairKey(m)}`,
      slug,
      date: kickoff ? kickoff.slice(0, 10) : null,
      time: kickoff.slice(11) || null,
      planned: planned && m.kickoff && planned !== m.kickoff ? { date: planned.slice(0, 10), time: planned.slice(11) || null } : null,
      round,
      score: m.score,
      scoreNote: null,
      status,
      result: m.live ? null : resultOf(m.score, b.ours),
      liveNote: m.live ? m.note || null : null,
      exhibition: null,
      venue: season.venue,
      periods,
      periodsEstimated,
      penalties: penalties ? orient(penalties, b.ours) : null,
      notes,
      goals,
      lineups: game?.lineups ? lineupsOf(game.lineups, m, kickoff) : null,
      scorers: (m.kickoff ? matchScorers[m.kickoff] ?? [] : []).map((s) => ({ ...s, name: flipName(s.name) })),
      gamestatsUrl: game?.url ?? m.url ?? null,
      reportSlug: null,
      report: null,
      halfBreak,
    };
  };

  for (const f of season.fixtures) {
    if (f.bye) continue;
    const m = live.get(pairKey(f));
    live.delete(pairKey(f));
    out.push(fromGameStats(m ?? { kickoff: f.planned, home: f.home, away: f.away, score: null, live: false, note: "", url: null }, `${f.round}. kolo`, f.planned, Boolean(f.halfBreak)));
  }
  // Games GameStats has but the draw does not (e.g. play-off) are added without a round.
  for (const m of live.values()) out.push(fromGameStats(m, null, null));
  for (const e of season.exhibitions ?? []) {
    const b = base(e.home, e.away);
    const slug = kickoffSlug(e.date, e.home, e.away);
    out.push({
      ...b,
      key: `ex:${slug}`,
      slug,
      date: e.date.slice(0, 10),
      time: e.date.slice(11) || null,
      planned: null,
      round: null,
      score: e.score ?? null,
      scoreNote: null,
      status: e.score ? "played" : "upcoming",
      result: resultOf(e.score ?? null, b.ours),
      liveNote: null,
      exhibition: { label: e.label, edition: e.edition, venue: e.venue, place: e.place, map: e.map, ice: e.ice, bus: e.score ? undefined : e.bus, article: e.article, calendar: e.calendar },
      competition: e.label,
      venue: e.venue,
      periods: null, periodsEstimated: false, penalties: null, notes: [], goals: null, lineups: null, scorers: [],
      gamestatsUrl: null, reportSlug: null, report: null,
    });
  }
  return out.sort((a, b) => `${a.date ?? "9"} ${a.time ?? ""}`.localeCompare(`${b.date ?? "9"} ${b.time ?? ""}`));
};

// Goalies: goals against in this game; HC Lány goalies also their per-game average over this
// season's games up to and including this one (from the second game on).
const lineupsOf = (lineups: any[], m: RawMatch, kickoff: string): Lineup[] => lineups.map((l) => ({
  team: l.team,
  ours: l.team === TEAM,
  players: l.players.map((p: any) => {
    const player = { number: String(p.number ?? ""), name: flipName(p.name), gsName: p.name, id: p.id ?? null, position: p.position ?? "", g: p.g ?? 0, a: p.a ?? 0, pim: p.pim ?? 0 } as Lineup["players"][number];
    if (p.position === GOALIE && m.score) {
      const ga = l.team === m.home ? m.score[1] : m.score[0];
      let avg: number | null = null;
      let gp: number | null = null;
      if (l.team === TEAM) {
        const played = gsMatches.filter((x) => x.kickoff && x.score && !x.live && x.kickoff <= kickoff
          && games[kickoffSlug(x.kickoff, x.home, x.away)]?.lineups?.some((lu: any) => lu.team === TEAM && lu.players.some((q: any) => q.position === GOALIE && q.name === p.name)));
        gp = played.length;
        if (played.length > 1) avg = played.reduce((s, x) => s + (x.home === TEAM ? x.score![1] : x.score![0]), 0) / played.length;
      }
      player.goalie = { ga, avg, gp };
    }
    return player;
  }),
}));

export const currentMatches: MatchView[] = buildMatches();
export const leagueMatchesOnly = currentMatches.filter((m) => !m.exhibition);

export const goalieLine = (g: NonNullable<Lineup["players"][number]["goalie"]>): string =>
  dict().goalie.line(g.ga, g.avg != null ? decimal(g.avg) : null);

// --------------------------------------------------------------------------- standings & form

export interface StandingRow {
  rank: number | null; team: string; gp: number | null; w: number | null; otw: number | null; d: number | null; otl: number | null; l: number | null;
  gf: number | null; ga: number | null; pts: number | null; scoreText: string; form: FormItem[]; logo: string | null; ours: boolean;
}

const leagueMatches: RawMatch[] = snapshot.leagueMatches ?? [];
export interface FormItem {
  result: "w" | "d" | "l";
  opponent: string;
  score: Score; // from this team's point of view
  home: boolean; // this team played at home
  date: string | null;
  href: string | null; // match detail page (our games only)
}
/** A team's last `n` results among `matches`, NEWEST FIRST (rendered left to right). */
export const formFrom = (matches: Pick<RawMatch, "kickoff" | "home" | "away" | "score">[], team: string, n = 5): FormItem[] => matches
  .filter((m) => m.score && m.kickoff && (m.home === team || m.away === team))
  .sort((a, b) => (b.kickoff ?? "").localeCompare(a.kickoff ?? ""))
  .slice(0, n)
  .map((m) => {
    const home = m.home === team;
    const ours = m.home === TEAM || m.away === TEAM;
    return {
      result: resultOf(m.score, home ? "home" : "away")!,
      opponent: home ? m.away : m.home,
      score: (home ? m.score : [m.score![1], m.score![0]]) as Score,
      home,
      date: m.kickoff?.slice(0, 10) ?? null,
      href: ours ? `/zapas/${kickoffSlug(m.kickoff!, m.home, m.away)}/` : null,
    };
  });
/** A team's last five results across the league, NEWEST FIRST (rendered left to right). */
export const formOf = (team: string, n = 5): FormItem[] => formFrom(leagueMatches, team, n);

export const currentStandings: StandingRow[] = (snapshot.standings?.teams ?? []).map((t: any) => {
  const [gf, ga] = String(t.score).split(":").map((x: string) => Number.parseInt(x, 10));
  return {
    rank: Number.parseInt(t.rank, 10) || null, team: t.name, gp: t.gp, w: t.w, otw: t.otw, d: t.d, otl: t.otl, l: t.l,
    gf: Number.isFinite(gf) ? gf! : null, ga: Number.isFinite(ga) ? ga! : null, pts: t.pts, scoreText: t.score,
    form: formOf(t.name), logo: logoFileOf(t.name), ours: t.name === TEAM,
  };
});

// --------------------------------------------------------------------------- players

export interface CurrentPlayer {
  gsName: string; name: string; id: string; number: number | null; position: string | null;
  gp: number | null; g: number; a: number; pts: number; pim: number; leagueRank: string | null;
  photo: string | null; goalie: GoalieLine | null; gameLog: GameLogRow[];
}
export interface GoalieLine { gp: number; w: number; d: number; l: number; ga: number; gaa: number | null; so: number }
export interface GameLogRow { match: MatchView; g: number; a: number; pts: number; pim: number; ga?: number }

const scoringByName = new Map<string, any>((snapshot.scoring?.players ?? []).map((p: any) => [p.name, p]));
const results = new Map(leagueMatchesOnly.filter((m) => m.status === "played").map((m) => [`${m.date} ${m.time}`, m]));

const goalieOf = (stats: any): GoalieLine => {
  const played = (stats.games ?? []).map((k: string) => results.get(k)).filter(Boolean) as MatchView[];
  const gaOf = (m: MatchView) => (m.ours === "home" ? m.score![1] : m.score![0]);
  const ga = played.reduce((s, m) => s + gaOf(m), 0);
  return {
    gp: played.length, w: played.filter((m) => m.result === "w").length, d: played.filter((m) => m.result === "d").length,
    l: played.filter((m) => m.result === "l").length, ga, gaa: played.length ? ga / played.length : null, so: played.filter((m) => gaOf(m) === 0).length,
  };
};

export const currentPlayers: CurrentPlayer[] = (snapshot.rosterIds ?? []).map(({ name, id }: { name: string; id: string }) => {
  const s = snapshot.roster?.[name] ?? {};
  const sc = scoringByName.get(name);
  const goalie = s.position === GOALIE ? goalieOf(s) : null;
  // Game log: every game the player's page lists (they include games without a point).
  const gameLog: GameLogRow[] = (s.matches ?? []).map((pm: any) => {
    const match = results.get(pm.kickoff) ?? leagueMatchesOnly.find((m) => `${m.date} ${m.time}` === pm.kickoff);
    return match ? { match, g: pm.g, a: pm.a, pts: pm.pts, pim: pm.pim ?? 0, ga: goalie ? (match.ours === "home" ? match.score?.[1] : match.score?.[0]) : undefined } : null;
  }).filter(Boolean).sort((a: GameLogRow, b: GameLogRow) => `${b.match.date}`.localeCompare(`${a.match.date}`));
  return {
    gsName: name, name: flipName(name), id, number: s.number ?? null, position: s.position ?? null,
    gp: s.gp ?? sc?.gp ?? null, g: s.g ?? sc?.g ?? 0, a: s.a ?? sc?.a ?? 0, pts: s.pts ?? sc?.pts ?? 0, pim: s.pim ?? 0,
    leagueRank: sc?.leagueRank ?? null, photo: photoFileOf(name), goalie, gameLog,
  };
});

export const playerGamestatsUrl = (id: string | null) => (id ? `${GAMESTATS_URL}/players/${id}` : null);

/** Tooltip of a form badge, Livesport style: "5:4 (HC Lány – Old Stars)" and the date on a second line;
 *  the score and teams are in home–away order. */
export const formTip = (f: FormItem, team: string, date: (d: string) => string): string => {
  const [home, away] = f.home ? [team, f.opponent] : [f.opponent, team];
  const [hs, as] = f.home ? f.score : [f.score[1], f.score[0]];
  return `${hs}:${as} (${home} – ${away})${f.date ? `\n${date(f.date)}` : ""}`;
};
