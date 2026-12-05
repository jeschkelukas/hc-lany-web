// npm run data:pull — downloads the data snapshot of the deployed site (SITE_URL, default the
// Pages URL in workers/cron/wrangler.toml) into data/gamestats/snapshot.json, so it can be committed:
// git history stays the backup of every state even though Cloudflare builds do not commit.
import { writeFileSync } from "node:fs";

const site = process.env.SITE_URL ?? "https://hc-lany-web.pages.dev";
const res = await fetch(`${site}/data/snapshot.json`, { headers: { "Cache-Control": "no-cache" } });
if (!res.ok) {
  console.error(`${site}/data/snapshot.json returned ${res.status}`);
  process.exit(1);
}
const snapshot = await res.json();
writeFileSync("data/gamestats/snapshot.json", `${JSON.stringify(snapshot, null, 2)}\n`);
console.log(`data:pull: snapshot from ${snapshot.updatedAt} saved; commit data/gamestats/ to keep it in git history`);
