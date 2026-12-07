// Tiny, safe markdown renderer for short texts stored in JSON (season intros, tournament notes,
// club texts). Escapes HTML first; supports paragraphs, line breaks, headings, lists, **bold**,
// *italic* and [links](url). Long articles go through Astro's own markdown pipeline instead.
import { fixUrl, isUnlinked } from "./external-links.mjs";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const inline = (s: string) => esc(s)
  .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text: string, raw: string) => {
    if (isUnlinked(raw)) return text;
    const url = fixUrl(raw);
    const safe = /^(https?:|mailto:|tel:|\/|#)/i.test(url) ? url : "#";
    const ext = /^https?:/i.test(safe) ? ' target="_blank" rel="noopener"' : "";
    return `<a href="${safe}"${ext}>${text}</a>`;
  })
  .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
  .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");

export const marked = (md: string | null | undefined): string => {
  if (!md) return "";
  return md.trim().split(/\n{2,}/).map((block) => {
    const lines = block.split("\n");
    const [, hashes, heading] = /^(#{2,4})\s+(.*)$/.exec(block) ?? [];
    if (hashes && heading !== undefined && lines.length === 1) return `<h${hashes.length}>${inline(heading)}</h${hashes.length}>`;
    if (lines.every((l) => /^\s*[-*]\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*]\s+/, ""))}</li>`).join("")}</ul>`;
    if (lines.every((l) => /^\s*\d+\.\s+/.test(l))) return `<ol>${lines.map((l) => `<li>${inline(l.replace(/^\s*\d+\.\s+/, ""))}</li>`).join("")}</ol>`;
    return `<p>${lines.map(inline).join("<br>")}</p>`;
  }).join("\n");
};
