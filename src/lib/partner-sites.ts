// Games against clubs whose own websites have a page for the same game. HC Důl Kladno (1994–2016) has a
// historical website, https://hcdulkladno.cz, with a page per game against HC Lány at /zapas/<date>-hc-lany/
// (English: /en/game/<date>-hc-lany/). Only the dates listed here have such a page.
const DUL_KLADNO_GAMES = new Set([
  "2007-11-11", "2008-11-09", "2008-12-14", "2009-12-13", "2010-03-13", "2010-11-28", "2011-01-30", "2011-11-06",
  "2012-01-07", "2012-10-27", "2012-12-16", "2013-11-24", "2014-01-18", "2014-12-07", "2015-02-22", "2021-10-24",
]);

export const dulKladnoGameUrl = (date: string | null | undefined, opponent: string, locale: string): string | null =>
  date && DUL_KLADNO_GAMES.has(date) && /Důl|^Kladno$/.test(opponent)
    ? `https://hcdulkladno.cz${locale === "en" ? "/en/game" : "/zapas"}/${date}-hc-lany/`
    : null;
