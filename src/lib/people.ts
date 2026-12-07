// People: every player who ever played for HC Lány, merged across seasons (src/lib/identity.mjs),
// with the career by season from the archive and GameStats, and confirmed outside careers.
// Reads the raw season files (not archive.ts) to stay free of import cycles.
import { competitionName } from "./competition";
import { leagueMove, type LeagueMove } from "./placements";
import snapshotJson from "../../data/gamestats/snapshot.json";
import identitiesJson from "../../data/players/identities.json";
import { buildIdentities, fold } from "./identity.mjs";
import { flipName, seasonLabel } from "./format";
import type { ArchiveSeason } from "./schema";

import { clubBornOf, seasonFiles } from "./season-files";

/* eslint-disable @typescript-eslint/no-explicit-any */
const seasonsRaw: ArchiveSeason[] = seasonFiles;
const externalFiles = import.meta.glob<{ default: unknown }>("../../data/players/external.json", { eager: true });
const external = (Object.values(externalFiles)[0]?.default ?? {}) as Record<string, { name: string; born?: number; height?: number; hand?: "L" | "R"; handType?: "shoots" | "catches"; entries: ExternalRow[]; sources: string[] }>;

const snapshot = snapshotJson as any;
const CURRENT = "2026-27";

export interface ExternalRow { season: string; club: string; league: string; gp: number | null; g: number | null; a: number | null; pts: number | null; pim: number | null; gaa?: number | null; svp?: number | null; source?: string; sources?: string[]; honours?: { cs: string; en: string; sources?: string[] }[] }

export interface CareerRow {
  seasonId: string; seasonLabel: string; competitionId: string; competition: string; team: string;
  gp: number | null; g: number | null; a: number | null; pts: number | null; pim: number | null;
  goalie: { gp: number | null; ga: number | null; gaa: number | null; so: number | null } | null;
  current: boolean;
  move: LeagueMove | null; // promoted or relegated after the season
}

export interface PersonRef { slug: string; name: string; aliases: string[] }
export interface Person extends PersonRef {
  gsName: string | null;
  career: CareerRow[];
  external: ExternalRow[];
  externalSources: string[];
  positions: string[];
  numbers: string[];
  /** Birth year only (public player pages, else the club's rosters; never the full date). */
  born: number | null;
  /** Height in cm, only from public player pages (hokej.cz, EliteProspects, eurohockey); never weight. */
  height: number | null;
  /** Stick hand (goalies: catching hand), from player pages or the old rosters. */
  hand: "L" | "R" | null;
  handType: "shoots" | "catches" | null;
}

const appearances: { name: string; seasonId: string; competitionId: string; source: string }[] = [];
for (const s of seasonsRaw) {
  for (const c of s.competitions) {
    for (const p of [...(c.scoring ?? []), ...(c.goalies ?? []), ...(c.roster ?? [])]) appearances.push({ name: p.name, seasonId: s.id, competitionId: c.id, source: "archive" });
  }
}
const currentRoster: { name: string; id: string }[] = snapshot.rosterIds ?? [];
for (const r of currentRoster) {
  const st = snapshot.roster?.[r.name];
  // Only players who have played (or are listed with a number) this season count as an appearance.
  if (st?.gp > 0 || st?.number != null) appearances.push({ name: flipName(r.name), seasonId: CURRENT, competitionId: "bnb-cup", source: "gamestats" });
}

const { people: identities } = buildIdentities(appearances, identitiesJson);

const aliasIndex = new Map<string, string>();
for (const p of identities) for (const a of p.aliases) aliasIndex.set(fold(a), p.slug);
const slugOfName = (name: string) => aliasIndex.get(fold(name.replace(/\s+/g, " ").trim()));

/** The most frequent stick in the old rosters ("L" / "P" = pravá → "R"). */
export const archiveHand = (sticks: string[]): "L" | "R" | null => {
  const norm = sticks.map((s) => (/^p|^r/i.test(s) ? "R" : /^l/i.test(s) ? "L" : null)).filter((s): s is "L" | "R" => !!s);
  if (!norm.length) return null;
  return norm.filter((s) => s === "L").length >= norm.filter((s) => s === "R").length ? "L" : "R";
};

export const people: Person[] = identities.map((p) => {
  const career: CareerRow[] = [];
  const positions = new Set<string>();
  const numbers = new Set<string>();
  const sticks: string[] = [];
  for (const s of seasonsRaw) {
    for (const c of s.competitions) {
      const line = (c.scoring ?? []).find((x) => slugOfName(x.name) === p.slug);
      const gk = (c.goalies ?? []).find((x) => slugOfName(x.name) === p.slug);
      const ro = (c.roster ?? []).find((x) => slugOfName(x.name) === p.slug);
      if (!line && !gk && !ro) continue;
      for (const x of [line, ro]) { if (x?.position) positions.add(x.position); if (x?.number) numbers.add(x.number); }
      if (ro?.stick) sticks.push(ro.stick);
      if (gk) positions.add("Brankář");
      career.push({
        seasonId: s.id, seasonLabel: seasonLabel(s.id), competitionId: c.id, competition: competitionName(c.league, c.team, s.id), team: c.team,
        gp: line?.gp ?? gk?.gp ?? null, g: line?.g ?? null, a: line?.a ?? null, pts: line?.pts ?? (line ? (line.g ?? 0) + (line.a ?? 0) : null), pim: line?.pim ?? null,
        goalie: gk ? { gp: gk.gp, ga: gk.ga, gaa: gk.gaa ?? (gk.ga != null && gk.gp ? gk.ga / gk.gp : null), so: gk.so } : null,
        current: false, move: leagueMove(s.id, c.id),
      });
    }
  }
  const gs = currentRoster.find((r) => slugOfName(flipName(r.name)) === p.slug);
  const ext = external[p.slug];
  return {
    slug: p.slug, name: p.name, aliases: p.aliases, gsName: gs?.name ?? null, career,
    external: ext?.entries ?? [], externalSources: ext?.sources ?? [], positions: [...positions], numbers: [...numbers],
    born: ext?.born ?? p.aliases.map(clubBornOf).find((y) => y != null) ?? null,
    height: ext?.height ?? null,
    hand: ext?.hand ?? archiveHand(sticks),
    handType: ext?.handType ?? (ext?.hand || archiveHand(sticks) ? (positions.has("Brankář") || [...positions].some((x) => /gólman|golman/i.test(x)) ? "catches" : "shoots") : null),
  };
});

export const personBySlug = (slug: string) => people.find((p) => p.slug === slug);
export const personByName = (name: string | null | undefined) => {
  const slug = name ? slugOfName(name) : undefined;
  return slug ? personBySlug(slug) : undefined;
};
