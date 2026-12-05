// HTML (estranky editor output) → Markdown.
// Paragraphs, line breaks, bold/italic, links, lists, headings, images (via callback) and tables.
import { tableGrid, text as plainText, absUrl } from "./html.mjs";

const BLOCK = new Set([
  "p", "div", "ul", "ol", "li", "table", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "hr", "center",
  "address", "pre", "section", "article", "dl", "dt", "dd", "iframe", "form", "figure", "figcaption", "tbody", "thead",
]);
const SKIP = new Set(["script", "style", "noscript", "form", "input", "button", "select", "textarea", "object", "embed"]);

export function escapeInline(s) {
  return s.replace(/([\\`*[\]<>])/g, "\\$1").replace(/(^|\s)_(?=\S)/g, "$1\\_");
}

function escapeLineStart(line) {
  return line
    .replace(/^(\s*)(\d+)\.(\s)/, "$1$2\\.$3")
    .replace(/^(\s*)([#>+-])(\s)/, "$1\\$2$3")
    .replace(/^(\s*)(=+|-{3,})\s*$/, "$1\\$2");
}

const isBlock = (n) => n.type === "el" && BLOCK.has(n.tag);
const hasBlockChild = (n) => (n.children || []).some((c) => isBlock(c) || (c.type === "el" && hasBlockChild(c) && !["a"].includes(c.tag)));

/**
 * Convert an element's children to Markdown.
 * opts.base: base URL for links; opts.image(node) → markdown string or "" for <img>;
 * opts.link(href, node) → href to use (e.g. local file); opts.iframe(node) → markdown.
 */
export function toMarkdown(node, opts = {}) {
  const blocks = renderBlocks(node, opts);
  return blocks
    .map((b) => b.replace(/[ \t]+$/gm, "").replace(/\\\n\s*$/g, "").trim())
    .filter((b) => b && !/^(\\?[.\s]|&nbsp;)*$/.test(b))
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function renderBlocks(node, opts) {
  const blocks = [];
  let run = [];
  const flush = () => {
    const s = finishInline(run.join(""));
    if (s) blocks.push(s);
    run = [];
  };
  for (const c of node.children || []) {
    if (c.type === "text") {
      run.push(escapeInline(c.text.replace(/[\s\u00a0]+/g, (m) => (m.includes("\u00a0") && m.length === 1 ? " " : " "))));
      continue;
    }
    if (c.type !== "el" || SKIP.has(c.tag)) continue;
    if (c.tag === "br") {
      run.push("\n");
      continue;
    }
    if (!isBlock(c) && !hasBlockChild(c)) {
      run.push(inline(c, opts));
      continue;
    }
    if (!isBlock(c)) {
      // Inline wrapper (span/font/strong) around block content: descend.
      flush();
      blocks.push(...renderBlocks(c, opts));
      continue;
    }
    flush();
    blocks.push(...block(c, opts));
  }
  flush();
  return blocks;
}

// Collapse whitespace in an inline run; "\n" from <br> become hard breaks, double <br> new paragraphs.
function finishInline(s) {
  const paras = s
    .replace(/[ \t\u00a0]+/g, " ")
    .split(/\n[ ]*\n+/)
    .map((p) =>
      p
        .split("\n")
        .map((l) => escapeLineStart(l.trim()))
        .filter(Boolean)
        .join("\\\n"),
    )
    .filter((p) => p.replace(/[\\*_\s.]/g, ""));
  return paras.join("\n\n").trim();
}

function block(n, opts) {
  switch (n.tag) {
    case "h1":
    case "h2":
    case "h3":
    case "h4":
    case "h5":
    case "h6": {
      const t = finishInline(inlineChildren(n, opts)).replace(/\\\n/g, " ");
      return t ? ["### " + t.replace(/^\*\*(.*)\*\*$/, "$1")] : [];
    }
    case "hr":
      return ["---"];
    case "ul":
    case "ol": {
      const items = n.children.filter((c) => c.type === "el" && c.tag === "li");
      const lines = items
        .map((li, i) => {
          const body = toMarkdown(li, opts).replace(/\n\n/g, "\n").replace(/\n/g, "\n   ");
          return body ? (n.tag === "ol" ? `${i + 1}. ` : "- ") + body : "";
        })
        .filter(Boolean);
      return lines.length ? [lines.join("\n")] : [];
    }
    case "table":
      return [tableMarkdown(n, opts)].filter(Boolean);
    case "iframe": {
      const md = opts.iframe ? opts.iframe(n) : "";
      return md ? [md] : [];
    }
    case "blockquote":
      return renderBlocks(n, opts).map((b) => b.replace(/^/gm, "> "));
    default:
      return renderBlocks(n, opts);
  }
}

function inlineChildren(n, opts) {
  return (n.children || [])
    .map((c) => {
      if (c.type === "text") return escapeInline(c.text.replace(/\s+/g, " "));
      if (c.type !== "el" || SKIP.has(c.tag)) return "";
      if (c.tag === "br") return "\n";
      return inline(c, opts);
    })
    .join("");
}

function wrap(inner, mark) {
  // Keep surrounding whitespace outside the emphasis markers.
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
  if (!m[2] || !m[2].replace(/[\\\s.]/g, "")) return inner;
  // Emphasis cannot span hard breaks nicely: apply per line.
  return m[1] + m[2].split("\n").map((l) => (l.trim() ? mark + l.trim() + mark : l)).join("\n") + m[3];
}

function inline(n, opts) {
  switch (n.tag) {
    case "strong":
    case "b": {
      const inner = inlineChildren(n, opts);
      return /^\s*\*\*/.test(inner.trim()) ? inner : wrap(inner, "**");
    }
    case "em":
    case "i": {
      const inner = inlineChildren(n, opts);
      return wrap(inner, "*");
    }
    case "img":
      return opts.image ? opts.image(n) : "";
    case "a": {
      const inner = inlineChildren(n, opts);
      const href0 = (n.attrs.href || "").trim();
      if (!href0 || href0.startsWith("javascript:") || href0.startsWith("#")) return inner;
      let href = absUrl(href0, opts.base || "https://hclany.estranky.cz/") || href0;
      if (opts.link) href = opts.link(href, n) ?? href;
      const label = inner.trim() || escapeInline(href);
      if (/!\[/.test(label) && label.trim().startsWith("![")) return label; // image links: keep image only
      return `[${label.replace(/\n/g, " ")}](${href.replace(/ /g, "%20").replace(/\)/g, "%29")})`;
    }
    case "iframe":
      return opts.iframe ? opts.iframe(n) : "";
    case "sup":
    case "sub":
    case "u":
    case "font":
    case "span":
    default:
      return inlineChildren(n, opts);
  }
}

export function tableMarkdown(table, opts = {}) {
  const { rows } = tableGrid(table);
  const keep = rows.filter((r) => r.some((c) => c.trim()));
  if (!keep.length) return "";
  const width = Math.max(...keep.map((r) => r.length));
  // Drop columns that are empty everywhere.
  const cols = [...Array(width).keys()].filter((i) => keep.some((r) => (r[i] || "").trim()));
  const esc = (s) => escapeInline(s || "").replace(/\|/g, "\\|").replace(/\n/g, " ");
  const lines = keep.map((r) => "| " + cols.map((i) => esc(r[i])).join(" | ") + " |");
  lines.splice(1, 0, "| " + cols.map(() => "---").join(" | ") + " |");
  return lines.join("\n");
}

export { plainText };
