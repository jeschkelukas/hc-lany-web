// RSS 2.0 feed of the 30 newest articles (/aktuality/rss.xml). Absolute links need SITE_URL at build
// time (Cloudflare Pages sets it, see README); without it the links are site-relative.
import type { APIRoute } from "astro";
import { allNews, excerptOf } from "../../lib/news";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const GET: APIRoute = ({ site }) => {
  const abs = (path: string) => (site ? new URL(path, site).href : path);
  const items = allNews.slice(0, 30).map((n) => `    <item>
      <title>${esc(n.data.title)}</title>
      <link>${esc(abs(`/aktuality/${n.id}/`))}</link>
      <guid isPermaLink="true">${esc(abs(`/aktuality/${n.id}/`))}</guid>
      <pubDate>${new Date(`${n.data.date}T12:00:00Z`).toUTCString()}</pubDate>
      <description>${esc(excerptOf(n, 300))}</description>
    </item>`).join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Aktuality HC Lány</title>
    <link>${esc(abs("/aktuality/"))}</link>
    <description>Reporty ze zápasů a zprávy z hokejového klubu HC Lány.</description>
    <language>cs</language>
${items}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
};
