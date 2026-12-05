// /build.json: what this build knows about the current season, read by the cron worker's gate
// (workers/cron/index.js → scripts/gamestats/plan.mjs) to decide whether a rebuild is due.
import type { APIRoute } from "astro";
import snapshot from "../../data/gamestats/snapshot.json";

export const GET: APIRoute = () => {
  const schedule = (snapshot as any).schedule ?? { league: "", matches: [] };
  const body = {
    builtAt: new Date().toISOString(),
    dataUpdatedAt: (snapshot as any).updatedAt ?? null,
    league: schedule.league,
    results: (schedule.matches ?? []).map((m: any) => ({ kickoff: m.kickoff, home: m.home, away: m.away, score: m.score ?? null, live: !!m.live })),
  };
  return new Response(JSON.stringify(body, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8" } });
};
