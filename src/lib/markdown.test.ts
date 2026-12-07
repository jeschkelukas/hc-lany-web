import { describe, expect, it } from "vitest";
import { marked } from "./markdown";

describe("marked", () => {
  it("returns nothing for empty input", () => {
    expect(marked(null)).toBe("");
    expect(marked(undefined)).toBe("");
    expect(marked("")).toBe("");
  });

  it("renders paragraphs and line breaks", () => {
    expect(marked("První řádek\ndruhý řádek\n\nDalší odstavec")).toBe("<p>První řádek<br>druhý řádek</p>\n<p>Další odstavec</p>");
  });

  it("renders headings of level 2 to 4 only as a block of their own", () => {
    expect(marked("## Historie")).toBe("<h2>Historie</h2>");
    expect(marked("#### Malý nadpis")).toBe("<h4>Malý nadpis</h4>");
    expect(marked("# Velký")).toBe("<p># Velký</p>");
    expect(marked("## Nadpis\ntext pod ním")).toBe("<p>## Nadpis<br>text pod ním</p>");
  });

  it("renders bullet and numbered lists", () => {
    expect(marked("- jedna\n* dvě")).toBe("<ul><li>jedna</li><li>dvě</li></ul>");
    expect(marked("1. první\n2. druhý")).toBe("<ol><li>první</li><li>druhý</li></ol>");
  });

  it("renders bold and italic text", () => {
    expect(marked("**tučně** a *kurzívou*")).toBe("<p><strong>tučně</strong> a <em>kurzívou</em></p>");
    expect(marked("5 * 3 = 15")).toBe("<p>5 * 3 = 15</p>");
  });

  it("escapes HTML before anything else", () => {
    expect(marked('<script>alert("x")</script> & co')).toBe("<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; co</p>");
    expect(marked("<img src=x onerror=alert(1)>")).not.toContain("<img");
  });

  it("links safe URLs and opens external ones in a new tab", () => {
    expect(marked("[Galerie](/galerie/)")).toBe('<p><a href="/galerie/">Galerie</a></p>');
    expect(marked("[Nahoru](#top)")).toBe('<p><a href="#top">Nahoru</a></p>');
    expect(marked("[Napište nám](mailto:info@example.cz)")).toBe('<p><a href="mailto:info@example.cz">Napište nám</a></p>');
    expect(marked("[GameStats](https://mini.gamestats.cz/i/bnb-cup)")).toBe(
      '<p><a href="https://mini.gamestats.cz/i/bnb-cup" target="_blank" rel="noopener">GameStats</a></p>',
    );
  });

  it("neutralises dangerous link targets", () => {
    expect(marked("[klik](javascript:alert(1))")).not.toContain("javascript:");
    expect(marked("[klik](javascript:alert)")).toBe('<p><a href="#">klik</a></p>');
    expect(marked("[klik](data:text/html,x)")).toBe('<p><a href="#">klik</a></p>');
    expect(marked('[klik](https://x.cz/"onmouseover="alert)')).toContain('href="https://x.cz/&quot;onmouseover=&quot;alert"');
  });

  it("applies the external link fixes (data/manual/external-links.json)", () => {
    expect(marked("[Destro](http://destro.cz/)")).toBe('<p><a href="https://www.destro.cz/" target="_blank" rel="noopener">Destro</a></p>');
  });
});
