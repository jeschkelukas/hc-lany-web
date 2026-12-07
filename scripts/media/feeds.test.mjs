// @ts-check
// Feed parsing and the automatic news items of the media update, on saved feeds (__fixtures__/,
// the first four items of each feed on 7 Dec 2026).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  albumArticle, articleFile, attr, czDate, decode, enDate, inPartOrder, pragueDay, rajceItems, slugify, tag, videoArticle, videosByDay, videosCs, youtubeItems,
} from "./feeds.mjs";

/** @import { FeedItem } from "./feeds.mjs" */

const feed = (/** @type {string} */ name) => readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), "utf8");

describe("XML helpers", () => {
  it("decodes CDATA and entities once", () => {
    expect(decode(" <![CDATA[HC Lány & spol.]]> ")).toBe("HC Lány & spol.");
    expect(decode("&lt;b&gt; &quot;x&quot; &#39;y&apos; &amp;amp;")).toBe("<b> \"x\" 'y' &amp;");
  });

  it("reads the first tag and an attribute", () => {
    expect(tag("<a><title>A</title><title>B</title></a>", "title")).toBe("A");
    expect(tag('<link rel="x">L</link>', "link")).toBe("L");
    expect(tag("<a/>", "title")).toBeNull();
    expect(attr('<media:thumbnail url="https://i/x.jpg" width="1"/>', "media:thumbnail", "url")).toBe("https://i/x.jpg");
    expect(attr("<x/>", "media:thumbnail", "url")).toBeNull();
  });
});

describe("rajceItems", () => {
  const items = rajceItems(feed("rajce.rss"));

  it("reads the albums with title, Prague date and thumbnail", () => {
    expect(items).toHaveLength(4);
    expect(items[0]).toEqual({
      id: "https://www.rajce.idnes.cz/hclany/album/winter-classic-2026",
      url: "https://www.rajce.idnes.cz/hclany/album/winter-classic-2026",
      title: "WINTER CLASSIC 2026",
      date: "2026-01-19",
      thumb: "https://img44.rajce.idnes.cz/d4402/19/19851/19851589_c471016d71c205af09f6fe922cb8ceb1/thumb/_WinterClassic.jpg?ver=0",
    });
    expect(items[1]?.title).toBe("2022_03_29 - HC Lány - HC Mladotice");
  });

  it("takes the publish day in Prague, not in UTC", () => {
    const xml = "<item><title>hclany | Late</title><link>https://r/a</link><pubDate>Mon, 19 Jan 2026 23:30:00 +0000</pubDate></item>";
    expect(rajceItems(xml)[0]?.date).toBe("2026-01-20");
  });

  it("skips items without a link or title and copes without a date", () => {
    expect(rajceItems("<item><title>x</title></item><item><link>https://r/b</link></item>")).toEqual([]);
    expect(rajceItems("<item><title>Album</title><link>https://r/c</link></item>")).toEqual([{ id: "https://r/c", url: "https://r/c", title: "Album", date: null, thumb: null }]);
  });
});

describe("youtubeItems", () => {
  it("reads the videos with id, collapsed title, date and thumbnail", () => {
    const items = youtubeItems(feed("youtube.xml"));
    expect(items).toHaveLength(4);
    expect(items[0]).toEqual({
      id: "8wOdUg9-NOk", url: "https://www.youtube.com/watch?v=8wOdUg9-NOk", title: "2022 03 29 HC Lány HC Mladotice 09",
      date: "2022-04-01", thumb: "https://i1.ytimg.com/vi/8wOdUg9-NOk/hqdefault.jpg",
    });
  });

  it("skips entries without an id", () => {
    expect(youtubeItems("<entry><title>x</title></entry>")).toEqual([]);
  });
});

describe("text helpers", () => {
  it("writes dates and plurals", () => {
    expect(czDate("2026-01-19")).toBe("19. 1. 2026");
    expect(enDate("2026-01-19")).toBe("19 January 2026");
    expect(pragueDay("2026-07-01T22:30:00Z")).toBe("2026-07-02");
    expect(videosCs(2)).toBe("přibyla 2 videa");
    expect(videosCs(4)).toBe("přibyla 4 videa");
    expect(videosCs(5)).toBe("přibylo 5 videí");
    expect(slugify("Nové fotky: WINTER CLASSIC 2026!")).toBe("nove-fotky-winter-classic-2026");
    expect(slugify("x".repeat(100))).toHaveLength(70);
  });
});

describe("news items", () => {
  /** @type {FeedItem} */
  const album = { id: "https://r/a", url: "https://www.rajce.idnes.cz/hclany/album/winter-classic-2026", title: "WINTER CLASSIC 2026", date: "2026-01-19", thumb: null };

  it("writes the album item in both languages", () => {
    const { slug, cs, en } = albumArticle(album, "2026-01-19", "rajce-x.jpg");
    expect(slug).toBe("nove-fotky-winter-classic-2026");
    expect(cs).toMatchObject({ title: "Nové fotky: WINTER CLASSIC 2026", date: "2026-01-19", kind: "rajce", cover: "rajce-x.jpg" });
    expect(cs.body).toContain("(19. 1. 2026)");
    expect(cs.body).toContain(`[Prohlédnout album na Rajčeti](${album.url})`);
    expect(en.title).toBe("New photos: WINTER CLASSIC 2026");
    expect(en.body).toContain("(19 January 2026)");
    expect(en.body).toContain("(/en/gallery/)");
  });

  it("writes front matter the content collection accepts", () => {
    const { cs, en } = albumArticle(album, "2026-01-19", "rajce-x.jpg");
    const file = articleFile("news", cs);
    expect(file.startsWith("---\ntitle: \"Nové fotky: WINTER CLASSIC 2026\"\ndate: \"2026-01-19\"\ncategory: \"klub\"\ntopic: \"akce\"\n")).toBe(true);
    expect(file).toContain('cover: "../../assets/gallery/external/rajce-x.jpg"');
    expect(file).toContain(`auto: { kind: "rajce", url: "${album.url}" }`);
    expect(file.endsWith(`---\n${cs.body}\n`)).toBe(true);
    const enFile = articleFile("news-en", { ...en, cover: null, title: 'Say "hi"' });
    expect(enFile).not.toContain("category:");
    expect(enFile).not.toContain("cover:");
    expect(enFile).toContain('title: "Say \\"hi\\""');
  });

  it("groups videos by upload day", () => {
    const videos = youtubeItems(feed("youtube.xml"));
    const undated = { id: "x", url: "https://www.youtube.com/watch?v=x", title: "Bez data", date: null, thumb: null };
    const byDay = videosByDay([...videos, undated]);
    expect([...byDay.keys()]).toEqual(["2022-04-01", "?"]);
    expect(byDay.get("2022-04-01")).toHaveLength(4);
  });

  it("writes one item for the parts of a game uploaded on one day", () => {
    const videos = youtubeItems(feed("youtube.xml"));
    const article = videoArticle("2022-04-01", videos, "youtube-x.jpg");
    expect(article?.slug).toBe("nova-videa-2022-04-01-2022-03-29-hc-lany-hc-mladotice");
    expect(article?.cs.title).toBe("Nová videa: 2022 03 29 HC Lány HC Mladotice");
    expect(article?.cs.excerpt).toBe("Na YouTube kanálu klubu přibyla 4 videa: 2022 03 29 HC Lány HC Mladotice.");
    expect(article?.en.excerpt).toBe("4 new videos on the club's YouTube channel: 2022 03 29 HC Lány HC Mladotice.");
    const links = (article?.cs.body ?? "").split("\n").filter((l) => l.startsWith("- ["));
    expect(links.map((l) => l.slice(3, l.indexOf("]")).split(" ").at(-1))).toEqual(["09", "11", "14", "17"]);
  });

  it("links the first part and shows its thumbnail", () => {
    // The feed lists parts 09, 17, 14, 11 (upload order); part 09 is the first of the four.
    const videos = youtubeItems(feed("youtube.xml"));
    expect(inPartOrder(videos).map((v) => v.title.slice(-2))).toEqual(["09", "11", "14", "17"]);
    const article = videoArticle("2022-04-01", videos, "youtube-8wOdUg9-NOk.jpg");
    expect(article?.cs.url).toBe("https://www.youtube.com/watch?v=8wOdUg9-NOk");
    expect(article?.en.url).toBe("https://www.youtube.com/watch?v=8wOdUg9-NOk");
    const part = (/** @type {string} */ title) => ({ id: title, url: "", title, date: null, thumb: null });
    expect(inPartOrder([part("Zápas 10"), part("Zápas 9")]).map((v) => v.title)).toEqual(["Zápas 9", "Zápas 10"]);
  });

  it("writes a single video item with its full title", () => {
    const [video] = youtubeItems(feed("youtube.xml"));
    const article = videoArticle("2022-04-01", video ? [video] : [], null);
    expect(article?.slug).toBe("nove-video-2022-04-01-2022-03-29-hc-lany-hc-mladotice-09");
    expect(article?.cs.title).toBe("Nové video: 2022 03 29 HC Lány HC Mladotice 09");
    expect(article?.en.body).toContain("A new video on the club's YouTube channel (1 April 2022)");
    expect(videoArticle("2022-04-01", [], null)).toBeNull();
  });
});
