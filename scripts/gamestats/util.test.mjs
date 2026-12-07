// @ts-check
import { describe, expect, it, vi } from "vitest";
import { cellsOf, decode, download, errorMessage, hasKickoff, inBatches, isOutage, matchSlug, parseScore, rowsOf, slug, stripTags, toKey } from "./util.mjs";
import { PERIOD_MINUTES, periodOfClock, timeInPeriod } from "./clock.mjs";

describe("text helpers", () => {
  it("decodes HTML entities once", () => {
    expect(decode("L&aacute;ny")).toBe("L&aacute;ny");
    expect(decode("Kańouři &amp; spol. &#269;&#x161; &quot;A&quot; &#039;B&apos; &lt;i&gt;&nbsp;x")).toBe("Kańouři & spol. čš \"A\" 'B' <i> x");
    expect(decode("&amp;lt;")).toBe("&lt;");
  });

  it("strips tags and decodes", () => {
    expect(stripTags(' <span class="x">HC Lány<img src="a.png"></span> ')).toBe("HC Lány");
  });

  it("splits table rows and cells", () => {
    const table = '<tr data-x="1"><td class="a">1</td><td>2</td></tr><tr><td>3</td></tr>';
    expect(rowsOf(table).map(cellsOf)).toEqual([["1", "2"], ["3"]]);
  });

  it("slugifies team names", () => {
    expect(slug("Nové Strašecí")).toBe("nove-straseci");
    expect(slug("Kralovice 1944")).toBe("kralovice-1944");
  });
});

describe("kick-offs and scores", () => {
  it("turns Czech dates into sortable kick-off keys", () => {
    expect(toKey("05. 11. 2026 20:30")).toBe("2026-11-05 20:30");
    expect(toKey("5.1.2027 9:05")).toBe("2027-01-05 09:05");
    expect(toKey("termín bude upřesněn")).toBeNull();
  });

  it("reads a score", () => {
    expect(parseScore("6 : 6")).toEqual([6, 6]);
    expect(parseScore("13:3 pp")).toEqual([13, 3]);
    expect(parseScore("–")).toBeNull();
  });

  it("builds the detail slug from the opponent", () => {
    expect(matchSlug({ kickoff: "2026-12-04 21:50", home: "Rynholec", away: "HC Lány" })).toBe("2026-12-04-rynholec");
    expect(matchSlug({ kickoff: "2026-12-18 20:15", home: "HC Lány", away: "Nové Strašecí" })).toBe("2026-12-18-nove-straseci");
  });

  it("narrows games with a kick-off", () => {
    expect([{ kickoff: "2026-12-04 21:50" }, { kickoff: null }].filter(hasKickoff)).toHaveLength(1);
  });
});

describe("clock", () => {
  it("shows the time within the 15-minute period", () => {
    expect(PERIOD_MINUTES).toBe(15);
    expect(timeInPeriod("06:53", 0)).toBe("6:53");
    expect(timeInPeriod("23:46", 1)).toBe("8:46");
    expect(timeInPeriod("43:34", 2)).toBe("13:34");
    expect(timeInPeriod("47:10", 3)).toBe("2:10");
    expect(timeInPeriod("45:00", 4)).toBe("0:00");
  });

  it("falls back to the clock when it does not fit the period", () => {
    expect(timeInPeriod("23:46", 0)).toBe("23:46");
    expect(timeInPeriod("05:00", 2)).toBe("05:00");
    expect(timeInPeriod("23:46", null)).toBe("23:46");
    expect(timeInPeriod("23:46", 1.5)).toBe("23:46");
    expect(timeInPeriod("SN", 4)).toBe("SN");
    expect(timeInPeriod(null, 0)).toBe("");
  });

  it("derives the period from the clock alone", () => {
    expect(periodOfClock("00:01")).toBe(0);
    expect(periodOfClock("15:00")).toBe(0);
    expect(periodOfClock("15:01")).toBe(1);
    expect(periodOfClock("44:59")).toBe(2);
    expect(periodOfClock("52:00")).toBe(3);
    expect(periodOfClock("")).toBeNull();
    expect(periodOfClock(undefined)).toBeNull();
  });
});

describe("network helpers", () => {
  it("downloads a page and fails on HTTP errors", async () => {
    const fetchMock = vi.fn(async (/** @type {string} */ url, /** @type {RequestInit} */ _init) => new Response(url.endsWith("/ok") ? "<html>" : "no", { status: url.endsWith("/ok") ? 200 : 503 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(download("https://x.test/ok")).resolves.toBe("<html>");
    await expect(download("https://x.test/down", 0)).rejects.toThrow("https://x.test/down returned 503");
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ headers: { "User-Agent": "hc-lany-web data update" } });
  });

  it("retries an outage and gives up on other errors at once", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new TypeError("fetch failed");
      return new Response("<html>", { status: calls === 2 ? 502 : 200 });
    }));
    await expect(download("https://x.test/flaky", 2, 1)).resolves.toBe("<html>");
    expect(calls).toBe(3);

    calls = 0;
    vi.stubGlobal("fetch", vi.fn(async () => { calls += 1; return new Response("gone", { status: 404 }); }));
    const notFound = await download("https://x.test/gone", 2, 1).catch((/** @type {unknown} */ e) => e);
    expect(calls).toBe(1);
    expect(isOutage(notFound)).toBe(false);

    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    const down = await download("https://x.test/down", 1, 1).catch((/** @type {unknown} */ e) => e);
    expect(isOutage(down)).toBe(true);
    expect(errorMessage(down)).toBe("https://x.test/down unreachable (fetch failed)");
    expect(isOutage(new TypeError("x is undefined"))).toBe(false);
  });

  it("runs jobs in batches and keeps the order", async () => {
    vi.useFakeTimers();
    let running = 0;
    let most = 0;
    const done = inBatches([1, 2, 3, 4, 5], 2, async (n) => {
      running += 1;
      most = Math.max(most, running);
      await Promise.resolve();
      running -= 1;
      return n * 10;
    }, 100);
    await vi.runAllTimersAsync();
    await expect(done).resolves.toEqual([10, 20, 30, 40, 50]);
    expect(most).toBe(2);
    vi.useRealTimers();
  });

  it("reads the message of anything thrown", () => {
    expect(errorMessage(new Error("boom"))).toBe("boom");
    expect(errorMessage("text")).toBe("text");
    expect(errorMessage(404)).toBe("404");
  });
});
