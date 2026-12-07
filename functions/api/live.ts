// GET /api/live — Cloudflare Pages Function: the live state of HC Lány's game, read straight from the
// public GameStats pages and cached for 30 seconds, so the match page and the home page can follow a
// game without rebuilding the site. Returns the game that is live, or else today's / the next one.
//   { updatedAt, match: { slug, kickoff, home, away, score, live, period, url, periods, goals } | null }
// ?slug=2026-12-04-rynholec asks for one game (any date) instead.
// CPU: lean schedule read + one match page, ~0.3 ms in a warm isolate (README → "CPU budget"); the
// answer is cached for 30 s at the edge, so a busy match page costs one GameStats read per 30 s.

import { SCHEDULE_SOURCE, parseSchedule } from "../../scripts/gamestats/schedule.mjs";
import { leanSchedule, pragueDay } from "../../scripts/gamestats/lean.mjs";
import { parseGame } from "../../scripts/gamestats/game.mjs";
import { TEAM, errorMessage, hasKickoff, matchSlug } from "../../scripts/gamestats/util.mjs";
import { timeInPeriod } from "../../scripts/gamestats/clock.mjs";
import type { Score } from "../../scripts/gamestats/util.mjs";
import type { Game } from "../../scripts/gamestats/game.mjs";

/** Bindings from wrangler.toml ([vars]). */
export interface Env {
  GAMESTATS_URL?: string;
}

export interface LiveGoal {
  period: number | null;
  time: string;
  clock: string;
  team: string;
  score: Score | null;
  scorer: string | null;
  assists: string[];
}

export interface LiveMatch {
  slug: string;
  kickoff: string;
  home: string;
  away: string;
  score: Score | null;
  live: boolean;
  period: string | null;
  url: string | null;
  periods: Score[] | null;
  goals: LiveGoal[];
}

export interface LiveResponse {
  updatedAt: string;
  league: string;
  match: LiveMatch | null;
}

const TTL_S = 30;

const pragueToday = () => pragueDay(new Date());

/** Only GameStats' own match pages are fetched, whatever a link on the schedule says. */
const sameOrigin = (url: string, base: string) => URL.canParse(url) && URL.canParse(base) && new URL(url).origin === new URL(base).origin;

const get = async (url: string): Promise<string> => {
  const res = await fetch(url, { headers: { "User-Agent": "hc-lany-web live" }, cf: { cacheTtl: TTL_S, cacheEverything: true } });
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  return res.text();
};

const build = async (env: Env, wanted: string | null): Promise<LiveResponse> => {
  const base = env.GAMESTATS_URL ?? SCHEDULE_SOURCE.replace(/\/schedule$/, "");
  // Lean read of our rows only (see scripts/gamestats/lean.mjs); full parser as the fallback.
  const html = await get(`${base}/schedule`);
  const schedule = leanSchedule(html, TEAM) ?? parseSchedule(html, TEAM);
  if (!schedule) throw new Error("schedule not parsed");
  const today = pragueToday();
  const matches = schedule.matches.filter(hasKickoff);
  const match = wanted
    ? matches.find((m) => matchSlug(m) === wanted)
    : matches.find((m) => m.live)
      ?? matches.find((m) => m.kickoff.startsWith(today))
      ?? matches.filter((m) => !m.score).sort((a, b) => a.kickoff.localeCompare(b.kickoff))[0];
  if (!match) return { updatedAt: new Date().toISOString(), league: schedule.league, match: null };
  let detail: Game | null = null;
  // The match page (goals, periods) only for a game that is live or today: other games are in the
  // static pages already, and skipping the parse keeps a cold request well inside 10 ms CPU.
  const current = match.live || match.kickoff.startsWith(today);
  if (match.url && match.score && current && sameOrigin(match.url, base)) detail = parseGame(await get(match.url));
  const goals = (detail?.events ?? []).filter((e) => e.type === "goal").map((e) => ({
    period: e.period, time: timeInPeriod(e.time, e.period), clock: e.time, team: e.team, score: e.score, scorer: e.scorer, assists: e.assists,
  }));
  return {
    updatedAt: new Date().toISOString(),
    league: schedule.league,
    match: {
      slug: matchSlug(match), kickoff: match.kickoff, home: match.home, away: match.away,
      score: match.score, live: match.live, period: match.live ? match.note : null, url: match.url,
      periods: detail?.periods ?? null, goals,
    },
  };
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const url = new URL(request.url);
  const wanted = url.searchParams.get("slug");
  const cacheKey = new Request(`${url.origin}/api/live?slug=${wanted ?? ""}`);
  const cache = caches.default;
  const hit = await cache.match(cacheKey);
  if (hit) return hit;
  try {
    const body = await build(env, wanted);
    const res = Response.json(body, { headers: { "Cache-Control": `public, max-age=${TTL_S}` } });
    waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  } catch (error) {
    return Response.json({ error: "GameStats je teď nedostupný.", detail: errorMessage(error) }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
};
