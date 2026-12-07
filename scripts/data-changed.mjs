// @ts-check
// After the data update (GitHub Actions): did the data really change? The snapshot gets a new
// updatedAt on every run (and a new checkedAt on every re-read match page); when nothing else
// changed, the committed snapshot is restored so no
// commit (and no Cloudflare build) happens. New or changed photos and logos count as a change, and
// so do new albums, videos and the articles about them (scripts/media/update.mjs).
// Writes changed=true|false to the step outputs; exit code 0 either way. The rules are in
// scripts/lib/changes.mjs.
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { changedFiles, snapshotChanged as differs } from "./lib/changes.mjs";

/** @param {string[]} args */
const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const SNAPSHOT = "data/gamestats/snapshot.json";
const files = changedFiles(git("status", "--porcelain", "--untracked-files=all", "--", "data/", "src/assets/gamestats/", "src/assets/gallery/external/", "src/content/news/", "src/content/news-en/"));

let snapshotChanged = false;
if (files.includes(SNAPSHOT)) {
  let before = null;
  try { before = JSON.parse(git("show", `HEAD:${SNAPSHOT}`)); } catch { before = null; }
  snapshotChanged = differs(before, JSON.parse(readFileSync(SNAPSHOT, "utf8")));
  if (!snapshotChanged) git("checkout", "--", SNAPSHOT);
}
const others = files.filter((f) => f !== SNAPSHOT);
const changed = snapshotChanged || others.length > 0;
console.log(changed ? `data changed: ${[...(snapshotChanged ? [SNAPSHOT] : []), ...others].join(", ")}` : "data unchanged (only the timestamp), nothing to commit");
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed ? "true" : "false"}\n`);
