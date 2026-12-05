// /data/snapshot.json: the GameStats snapshot this build was made from (the same file as
// data/gamestats/snapshot.json in git), public for anyone who wants the data.
import type { APIRoute } from "astro";
import snapshot from "../../../data/gamestats/snapshot.json";

export const GET: APIRoute = () =>
  new Response(JSON.stringify(snapshot), { headers: { "Content-Type": "application/json; charset=utf-8" } });
