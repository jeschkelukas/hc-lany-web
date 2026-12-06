// /build.json: when this build was made and which results it knows (a quick way to check what is
// deployed; the data update itself compares with the snapshot in git, scripts/gate.mjs).
import type { APIRoute } from "astro";
import snapshot from "../../data/gamestats/snapshot.json";
import { LEAGUE_LABEL } from "../lib/current";

export const GET: APIRoute = () => {
  const schedule = (snapshot as any).schedule ?? { league: "", matches: [] };
  const body = {
    builtAt: new Date().toISOString(),
    dataUpdatedAt: (snapshot as any).updatedAt ?? null,
    league: LEAGUE_LABEL,
    results: (schedule.matches ?? []).map((m: any) => ({ kickoff: m.kickoff, home: m.home, away: m.away, score: m.score ?? null, live: !!m.live })),
  };
  return new Response(JSON.stringify(body, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8" } });
};
