// Cron Worker (Cloudflare Workers, Cron Trigger every 15 minutes): the gate that used to be
// gate.mjs in GitHub Actions. It reads only the public GameStats schedule and the deployed site's
// /build.json (results the site was built with and when), decides with the shared rules in
// scripts/gamestats/plan.mjs, and when a rebuild is due calls the Cloudflare Pages deploy hook
// (secret DEPLOY_HOOK_URL). The Pages build then runs `npm run build:cf`, which downloads the fresh
// GameStats data and builds the site.
//
// Optional KV (binding GATE): a 10-minute debounce so a running build is not triggered twice, and
// a daily copy of the deployed /data/snapshot.json (`snapshot:YYYY-MM-DD`, kept 90 days) as backup.
//
// GET /  on the worker answers with the gate decision as JSON (dry run, triggers nothing).

import { SCHEDULE_SOURCE, parseSchedule } from "../../scripts/gamestats/schedule.mjs";
import { TEAM } from "../../scripts/gamestats/util.mjs";
import { decide } from "../../scripts/gamestats/plan.mjs";

const DEBOUNCE_MS = 10 * 60_000;
const BACKUP_TTL_S = 90 * 86_400;

const pragueDate = (date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

const gate = async (env, now) => {
  const source = env.GAMESTATS_URL ? `${env.GAMESTATS_URL}/schedule` : SCHEDULE_SOURCE;
  const res = await fetch(source, { headers: { "User-Agent": "hc-lany-web gate" } });
  if (!res.ok) throw new Error(`schedule returned ${res.status}`);
  const fresh = parseSchedule(await res.text(), TEAM);
  if (!fresh) throw new Error("schedule not parsed");
  const built = await fetch(`${env.SITE_URL}/build.json?t=${now.getTime()}`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  return { reason: decide({ fresh, built, now }), built };
};

// Keeps one copy of the deployed data snapshot per day in KV.
const backup = async (env, now) => {
  if (!env.GATE) return;
  const key = `snapshot:${pragueDate(now)}`;
  if (await env.GATE.get(key, { type: "text", cacheTtl: 60 }) !== null) return;
  const res = await fetch(`${env.SITE_URL}/data/snapshot.json`);
  if (!res.ok) return;
  await env.GATE.put(key, await res.text(), { expirationTtl: BACKUP_TTL_S });
  console.log(`backup: stored ${key}`);
};

const run = async (env) => {
  const now = new Date();
  let decision;
  try {
    decision = await gate(env, now);
  } catch (error) {
    // Like the old gate: any error in the check means "build", so a broken check never freezes the site.
    decision = { reason: `check failed (${error.message})` };
  }
  if (!decision.reason) {
    console.log("gate: nothing new, skipping");
  } else if (!env.DEPLOY_HOOK_URL) {
    console.log(`gate: rebuild due (${decision.reason}), dry run: DEPLOY_HOOK_URL is not set`);
  } else {
    const last = env.GATE ? Number(await env.GATE.get("lastTrigger")) || 0 : 0;
    if (now - last < DEBOUNCE_MS && !decision.reason.startsWith("result")) {
      console.log(`gate: rebuild due (${decision.reason}) but one was triggered ${Math.round((now - last) / 60_000)} min ago`);
    } else {
      const res = await fetch(env.DEPLOY_HOOK_URL, { method: "POST" });
      // Never log the hook URL itself: it is a secret.
      console.log(`gate: rebuild (${decision.reason}), deploy hook answered ${res.status}`);
      if (env.GATE) await env.GATE.put("lastTrigger", String(now.getTime()));
    }
  }
  await backup(env, now).catch((error) => console.warn(`backup failed (${error.message})`));
  return decision;
};

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(run(env));
  },
  // Dry run for checking the setup: shows what the next cron run would decide.
  async fetch(_request, env) {
    const now = new Date();
    const decision = await gate(env, now).catch((error) => ({ reason: `check failed (${error.message})` }));
    return Response.json({ now: now.toISOString(), rebuild: Boolean(decision.reason), reason: decision.reason, builtAt: decision.built?.builtAt ?? null, hook: Boolean(env.DEPLOY_HOOK_URL) });
  },
};
