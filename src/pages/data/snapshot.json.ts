// /data/snapshot.json: the GameStats snapshot this build was made from (the same file as
// data/gamestats/snapshot.json in git), public for anyone who wants the data. GameStats names the
// league "2. liga 2026/27"; here, as everywhere on the site, it carries the one central competition
// name (src/lib/competition.ts).
import type { APIRoute } from "astro";
import snapshot from "../../../data/gamestats/snapshot.json";
import { LEAGUE_LABEL } from "../../lib/current";

const label = (key: string, value: unknown) =>
  (key === "league" || key === "competition") && typeof value === "string" && /liga/i.test(value) ? LEAGUE_LABEL : value;

export const GET: APIRoute = () =>
  new Response(JSON.stringify(snapshot, label), { headers: { "Content-Type": "application/json; charset=utf-8" } });
