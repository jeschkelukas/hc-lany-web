// /data/snapshot.json: the GameStats snapshot this build was made from. The next Cloudflare build
// starts from it (SNAPSHOT_URL in scripts/update.mjs), `npm run data:pull` copies it into git, and
// the cron worker keeps a daily copy in KV.
import type { APIRoute } from "astro";
import snapshot from "../../../data/gamestats/snapshot.json";

export const GET: APIRoute = () =>
  new Response(JSON.stringify(snapshot), { headers: { "Content-Type": "application/json; charset=utf-8" } });
