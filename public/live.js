// Live follow for a match detail page (loaded only for current-season league games). On the day of
// the game it polls /api/live (Cloudflare Pages Function, 30 s cache) every 30 s while the game is
// live and every 2 minutes around kick-off; it updates the score, the LIVE badge and the period, and
// lists the goals so far. When the game is over it reloads once to show the rebuilt page (or keeps
// the live data until the rebuild is deployed). Without the endpoint (astro dev) it does nothing.
(() => {
  const script = document.currentScript;
  const slug = script?.dataset.liveFollow;
  if (!slug) return;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(new Date());
  const builtStatus = script.dataset.status;
  // Only the day of the game (or a game the build saw live) is followed.
  if (script.dataset.date !== today && builtStatus !== "live") return;
  const board = document.querySelector("[data-scoreboard]");
  const timeline = document.querySelector("[data-live-timeline]");
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const flip = (n) => { const w = String(n ?? "").replace(/^#\d+\s*/, "").split(/\s+/); return [...w.slice(1), w[0]].join(" "); };
  // Texts in the page language (data-labels from the page), Czech as the fallback.
  let L = {};
  try { L = JSON.parse(script.dataset.labels || "{}"); } catch { /* keep the fallback */ }
  const names = L.periods ?? ["1. třetina", "2. třetina", "3. třetina", "Prodloužení", "Nájezdy"];
  const playing = L.playing ?? "Právě se hraje";
  let timer = 0;
  // One polite live region announces only what changed (a goal or the score), instead of
  // re-reading the whole timeline on every refresh.
  const announcer = document.createElement("p");
  announcer.className = "visually-hidden";
  announcer.setAttribute("role", "status");
  document.body.append(announcer);
  let lastScore = null, lastGoals = null;
  const announce = (m) => {
    const score = m.score ? `${m.score[0]}:${m.score[1]}` : null;
    const goals = m.goals?.length ?? 0;
    if (lastScore !== null && score && score !== lastScore) {
      const g = goals > (lastGoals ?? 0) ? m.goals[goals - 1] : null;
      announcer.textContent = g?.scorer
        ? `${L.goal ?? "Gól"} ${score}: ${flip(g.scorer)}${g.team ? ` (${g.team})` : ""}`
        : `${L.score ?? "Skóre"} ${score}`;
    }
    lastScore = score ?? lastScore;
    lastGoals = goals;
  };

  const render = (m) => {
    if (!board || !m) return;
    const badge = board.querySelector("[data-live-badge]");
    if (badge) badge.hidden = !m.live;
    const state = board.querySelector("[data-live-state]");
    if (state && m.live) state.textContent = `${playing}${m.period ? ` · ${m.period}` : ""}`;
    if (m.score) {
      let score = board.querySelector("[data-live-score]");
      const kickoff = board.querySelector(".hl-scoreboard__kickoff");
      if (!score && kickoff) {
        score = document.createElement("div");
        score.className = "hl-scoreboard__score";
        score.setAttribute("data-live-score", "");
        kickoff.replaceWith(score);
      }
      if (score) score.textContent = `${m.score[0]}:${m.score[1]}`;
    }
    // While live, the goals so far replace the (static) timeline.
    if (timeline && m.live && m.goals?.length) {
      const rows = m.goals.map((g) => `<div class="live-ev${g.team === "HC Lány" ? " live-ev--ours" : ""}"><span class="live-ev__p">${esc(names[g.period] ?? "")} ${esc(g.time)}</span><span class="live-ev__who"><b>${esc(flip(g.scorer))}</b>${g.assists?.length ? `<small>${g.assists.map((a) => esc(flip(a))).join(", ")}</small>` : ""}<small>${esc(g.team)}</small></span><b class="live-ev__s">${g.score ? `${g.score[0]}:${g.score[1]}` : ""}</b></div>`).join("");
      timeline.innerHTML = `<div class="live-tl">${rows}</div><p class="live-note">${esc(L.note ?? "Obnovuje se automaticky · zdroj")} <a href="${esc(L.source ?? "https://mini.gamestats.cz/i/bnb-cup")}" target="_blank" rel="noopener">GameStats</a></p>`;
    }
    announce(m);
  };

  const tick = async () => {
    try {
      const res = await fetch(`/api/live?slug=${encodeURIComponent(slug)}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const m = data.match;
      render(m);
      if (m && !m.live && m.score && builtStatus !== "played") {
        // Final score is in: reload once a little later to pick up the rebuilt page.
        if (!sessionStorage.getItem(`hl-reloaded-${slug}`)) {
          sessionStorage.setItem(`hl-reloaded-${slug}`, "1");
          setTimeout(() => location.reload(), 120_000);
        }
        return;
      }
      if (m && !m.live && builtStatus === "played") return;
      timer = setTimeout(tick, m?.live ? 30_000 : 120_000);
    } catch {
      timer = setTimeout(tick, 120_000);
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearTimeout(timer);
    else { clearTimeout(timer); tick(); }
  });
  tick();
})();
