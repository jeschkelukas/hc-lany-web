// GET /api/live with a mocked network and edge cache, on saved GameStats pages.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fixture, scheduleWithLive } from "../../scripts/gamestats/__fixtures__/index.mjs";
import { onRequestGet, type Env, type LiveResponse } from "./live";

const RYNHOLEC = "https://mini.gamestats.cz/i/bnb-cup/matches/1a18cf2aeec5ccec8bb8f";
const env: Env = { GAMESTATS_URL: "https://mini.gamestats.cz/i/bnb-cup" };

let schedule = fixture("schedule");
let fetchMock: ReturnType<typeof vi.fn>;
let store: Map<string, Response>;

beforeEach(() => {
  schedule = fixture("schedule");
  fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith("/schedule")) return new Response(schedule);
    if (url.includes("/matches/")) return new Response(fixture("game"));
    return new Response("not found", { status: 404 });
  });
  store = new Map();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("caches", {
    default: {
      match: async (req: Request) => store.get(req.url)?.clone(),
      put: async (req: Request, res: Response) => { store.set(req.url, res); },
    },
  });
});
afterEach(() => {
  vi.useRealTimers();
});

const call = async (query = "", e: Env = env) => {
  const waits: Promise<unknown>[] = [];
  const context = { request: new Request(`https://hclany.cz/api/live${query}`), env: e, waitUntil: (p: Promise<unknown>) => { waits.push(p); } };
  const res = await onRequestGet(context as unknown as Parameters<typeof onRequestGet>[0]);
  await Promise.all(waits);
  return res;
};
const body = async (res: Response) => (await res.json()) as LiveResponse;
const at = (iso: string) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(iso));
};

describe("/api/live", () => {
  it("returns the next game when nothing is live or today", async () => {
    at("2026-12-07T12:00:00Z");
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=30");
    const data = await body(res);
    expect(data.league).toBe("2. liga 2026/27");
    expect(data.match).toEqual({
      slug: "2026-12-18-nove-straseci", kickoff: "2026-12-18 20:15", home: "HC Lány", away: "Nové Strašecí",
      score: null, live: false, period: null, url: null, periods: null, goals: [],
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://mini.gamestats.cz/i/bnb-cup/schedule");
  });

  it("returns today's game with goals and periods from its match page", async () => {
    at("2026-12-04T22:30:00Z");
    const data = await body(await call());
    expect(data.match).toMatchObject({ slug: "2026-12-04-rynholec", score: [3, 13], live: false, url: RYNHOLEC, periods: [[1, 5], [2, 6], [0, 2]] });
    expect(data.match?.goals).toHaveLength(16);
    expect(data.match?.goals[9]).toEqual({ period: 1, time: "8:46", clock: "23:46", team: "LAN", score: [1, 9], scorer: "Brejník Petr", assists: ["Jeschke Lukáš"] });
    expect(fetchMock).toHaveBeenCalledWith(RYNHOLEC, expect.anything());
  });

  it("never fetches a match page outside GameStats", async () => {
    at("2026-12-04T22:30:00Z");
    schedule = schedule.replaceAll('href="/i/bnb-cup/matches/1a18cf2aeec5ccec8bb8f"', 'href="https://evil.test/matches/1"');
    const data = await body(await call());
    expect(data.match).toMatchObject({ slug: "2026-12-04-rynholec", url: "https://evil.test/matches/1", periods: null, goals: [] });
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["https://mini.gamestats.cz/i/bnb-cup/schedule"]);
  });

  it("prefers a live game and reports its period", async () => {
    at("2026-12-07T12:00:00Z");
    schedule = scheduleWithLive("26. 11. 2026 22:05", "3. třetina");
    const data = await body(await call());
    expect(data.match).toMatchObject({ slug: "2026-11-26-old-stars", live: true, period: "3. třetina" });
    expect(data.match?.goals.length).toBeGreaterThan(0);
  });

  it("answers for one game by slug, without its match page on other days", async () => {
    at("2026-12-07T12:00:00Z");
    const data = await body(await call("?slug=2026-11-13-kralovice-1944"));
    expect(data.match).toMatchObject({ slug: "2026-11-13-kralovice-1944", score: [4, 6], periods: null, goals: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await body(await call("?slug=neni"))).match).toBeNull();
  });

  it("returns no game once the season is over", async () => {
    at("2027-04-01T12:00:00Z");
    schedule = schedule.replace(/<span class="text-secondary fw-normal">–<\/span>/g, "1 : 0");
    expect((await body(await call())).match).toBeNull();
  });

  it("serves a repeated request from the edge cache", async () => {
    at("2026-12-07T12:00:00Z");
    await call();
    const again = await body(await call());
    expect(again.match?.slug).toBe("2026-12-18-nove-straseci");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await call("?slug=2026-12-04-rynholec");
    expect([...store.keys()]).toEqual(["https://hclany.cz/api/live?slug=", "https://hclany.cz/api/live?slug=2026-12-04-rynholec"]);
  });

  it("uses the default GameStats league without configuration", async () => {
    at("2026-12-07T12:00:00Z");
    await call("", {});
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://mini.gamestats.cz/i/bnb-cup/schedule");
  });

  it("answers 502 without caching when GameStats fails", async () => {
    fetchMock.mockImplementation(async () => new Response("down", { status: 503 }));
    const res = await call();
    expect(res.status).toBe(502);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "GameStats je teď nedostupný.", detail: "https://mini.gamestats.cz/i/bnb-cup/schedule returned 503" });
    expect(store.size).toBe(0);
  });

  it("answers 502 when the schedule cannot be parsed", async () => {
    schedule = "<html>maintenance</html>";
    const res = await call();
    expect(res.status).toBe(502);
    expect(((await res.json()) as { detail: string }).detail).toBe("schedule not parsed");
  });
});
