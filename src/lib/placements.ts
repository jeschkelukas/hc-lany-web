// Final places from data/manual/placements.json (places the archive tables do not give) and the
// promotions and relegations marked there. Read by src/lib/archive.ts (season summaries) and
// src/lib/people.ts (player careers).

export type LeagueMove = "up" | "down";
export interface PlacementStage {
  stage: string | null; place: number | null; teams: number | null; approx?: boolean;
  gp?: number; w?: number; d?: number; l?: number; gf?: number; ga?: number; pts?: number;
  source?: string; sources?: string[]; note?: string;
  /** Set on the last stage: promoted ("up") or relegated ("down") after this season. */
  move?: LeagueMove;
}
export interface Placement { seasonId: string; competitionId: string; competition?: string; stages: PlacementStage[] }

const file = import.meta.glob<{ default: { placements: Placement[] } }>("../../data/manual/placements.json", { eager: true });
const placements: Placement[] = Object.values(file)[0]?.default.placements ?? [];

export const placementOf = (seasonId: string, competitionId: string): Placement | undefined =>
  placements.find((p) => p.seasonId === seasonId && p.competitionId === competitionId);

export const leagueMove = (seasonId: string, competitionId: string): LeagueMove | null =>
  placementOf(seasonId, competitionId)?.stages.at(-1)?.move ?? null;
