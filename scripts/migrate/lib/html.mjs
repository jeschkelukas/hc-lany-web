// Minimal forgiving HTML parser and DOM helpers (no dependencies).
// Good enough for the old estranky.cz markup: builds a tree, closes implicit tags,
// ignores stray end tags and decodes entities.

const VOID = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr",
]);
const RAW = new Set(["script", "style", "textarea", "title"]);
// Tags that an opening tag of the key implicitly closes when one is open.
const AUTO_CLOSE = {
  p: new Set(["p"]),
  li: new Set(["li"]),
  tr: new Set(["tr", "td", "th"]),
  td: new Set(["td", "th"]),
  th: new Set(["td", "th"]),
  option: new Set(["option"]),
  dt: new Set(["dt", "dd"]),
  dd: new Set(["dt", "dd"]),
  thead: new Set(["tbody", "thead", "tr", "td", "th"]),
  tbody: new Set(["tbody", "thead", "tr", "td", "th"]),
};
// Block elements close an open <p>.
const CLOSES_P = new Set([
  "div", "table", "ul", "ol", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "address", "hr", "form", "section",
]);
// Boundaries the auto-closing never crosses.
const SCOPE = new Set(["table", "ul", "ol", "div", "body", "html", "td", "th"]);

const NAMED = {
  nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", ndash: "–", mdash: "—", hellip: "…",
  bdquo: "„", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", sbquo: "‚", laquo: "«", raquo: "»", uarr: "↑",
  darr: "↓", rarr: "→", larr: "←", copy: "©", reg: "®", trade: "™", deg: "°", times: "×", divide: "÷",
  middot: "·", bull: "•", euro: "€", shy: "", zwnj: "", zwj: "", ensp: " ", emsp: " ", thinsp: " ",
  uml: "¨", frac12: "½", frac14: "¼", frac34: "¾", sup2: "²", sup3: "³", plusmn: "±", sect: "§", para: "¶", ordm: "º",
  aacute: "á", Aacute: "Á", eacute: "é", Eacute: "É", iacute: "í", Iacute: "Í", oacute: "ó", Oacute: "Ó",
  uacute: "ú", Uacute: "Ú", yacute: "ý", Yacute: "Ý", ecaron: "ě", Ecaron: "Ě", scaron: "š", Scaron: "Š",
  ccaron: "č", Ccaron: "Č", rcaron: "ř", Rcaron: "Ř", zcaron: "ž", Zcaron: "Ž", dcaron: "ď", Dcaron: "Ď",
  tcaron: "ť", Tcaron: "Ť", ncaron: "ň", Ncaron: "Ň", uring: "ů", Uring: "Ů", auml: "ä", Auml: "Ä",
  ouml: "ö", Ouml: "Ö", uuml: "ü", Uuml: "Ü", szlig: "ß", agrave: "à", egrave: "è", ograve: "ò",
  acirc: "â", ecirc: "ê", ocirc: "ô", lacute: "ĺ", Lacute: "Ĺ", lcaron: "ľ", Lcaron: "Ľ", racute: "ŕ",
  oslash: "ø", aring: "å", ntilde: "ñ", ccedil: "ç", iexcl: "¡", iquest: "¿", cent: "¢", pound: "£",
};

export const unknownEntities = new Set();

export function decode(s) {
  if (!s || s.indexOf("&") < 0) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);?/g, (m, e) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (!code) return "";
      // Windows-1252 range sometimes used by old editors.
      const cp1252 = { 150: "–", 151: "—", 132: "„", 147: "“", 148: "”", 145: "‘", 146: "’", 133: "…" };
      return cp1252[code] ?? String.fromCodePoint(code);
    }
    if (e in NAMED) return NAMED[e];
    // "&version=" in query strings or "Pa&Ha" in text are not entities; report only "&xyz;".
    if (m.endsWith(";")) unknownEntities.add(e);
    return m;
  });
}

function parseAttrs(src) {
  const attrs = {};
  const re = /([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let m;
  while ((m = re.exec(src))) {
    const name = m[1].toLowerCase();
    if (!(name in attrs)) attrs[name] = decode(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return attrs;
}

/** Parse an HTML string into a tree. Returns the root node {type:"root", children}. */
export function parse(html) {
  const root = { type: "root", tag: "#root", attrs: {}, children: [], parent: null };
  const stack = [root];
  const top = () => stack[stack.length - 1];
  const add = (node) => {
    node.parent = top();
    top().children.push(node);
  };
  const closeTo = (tag) => {
    for (let i = stack.length - 1; i > 0; i--) {
      if (stack[i].tag === tag) {
        stack.length = i;
        return true;
      }
      if (SCOPE.has(stack[i].tag) && !SCOPE.has(tag)) return false;
    }
    return false;
  };
  const autoClose = (tag) => {
    const set = AUTO_CLOSE[tag];
    for (let i = stack.length - 1; i > 0; i--) {
      const t = stack[i].tag;
      if (set && set.has(t)) {
        stack.length = i;
        return;
      }
      if (SCOPE.has(t)) break;
    }
    if (CLOSES_P.has(tag)) {
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tag === "p") {
          stack.length = i;
          return;
        }
        if (SCOPE.has(stack[i].tag)) return;
      }
    }
  };

  let i = 0;
  const n = html.length;
  while (i < n) {
    const lt = html.indexOf("<", i);
    if (lt < 0) {
      add({ type: "text", text: decode(html.slice(i)) });
      break;
    }
    if (lt > i) add({ type: "text", text: decode(html.slice(i, lt)) });
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      i = end < 0 ? n : end + 3;
      continue;
    }
    if (html[lt + 1] === "!" || html[lt + 1] === "?") {
      const end = html.indexOf(">", lt);
      i = end < 0 ? n : end + 1;
      continue;
    }
    const m = /^<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/.exec(html.slice(lt, lt + 4000));
    if (!m) {
      add({ type: "text", text: "<" });
      i = lt + 1;
      continue;
    }
    i = lt + m[0].length;
    const tag = m[2].toLowerCase();
    if (m[1]) {
      if (tag === "br") add({ type: "el", tag: "br", attrs: {}, children: [] });
      else closeTo(tag);
      continue;
    }
    autoClose(tag);
    const node = { type: "el", tag, attrs: parseAttrs(m[3]), children: [] };
    add(node);
    const selfClosing = /\/\s*$/.test(m[3]);
    if (VOID.has(tag) || selfClosing) continue;
    if (RAW.has(tag)) {
      const end = html.toLowerCase().indexOf(`</${tag}`, i);
      const stop = end < 0 ? n : end;
      node.children.push({ type: "text", text: tag === "title" || tag === "textarea" ? decode(html.slice(i, stop)) : html.slice(i, stop), parent: node });
      const gt = end < 0 ? n : html.indexOf(">", end);
      i = gt < 0 ? n : gt + 1;
      continue;
    }
    stack.push(node);
  }
  return root;
}

// ---------------------------------------------------------------- queries

export function* walk(node) {
  for (const c of node.children || []) {
    yield c;
    if (c.type === "el") yield* walk(c);
  }
}

export const hasClass = (node, cls) =>
  node.type === "el" && (" " + (node.attrs.class || "") + " ").replace(/\s+/g, " ").includes(" " + cls + " ");

/** Tiny selector: "tag", ".class", "#id", "tag.class", "tag#id". */
function matcher(sel) {
  if (typeof sel === "function") return sel;
  const m = /^([a-z0-9]*)?(?:#([\w-]+))?(?:\.([\w-]+))?$/i.exec(sel);
  if (!m) throw new Error("Bad selector " + sel);
  const [, tag, id, cls] = m;
  return (n) =>
    n.type === "el" && (!tag || n.tag === tag.toLowerCase()) && (!id || n.attrs.id === id) && (!cls || hasClass(n, cls));
}

export function findAll(node, sel) {
  const f = matcher(sel);
  const out = [];
  for (const n of walk(node)) if (f(n)) out.push(n);
  return out;
}

export function find(node, sel) {
  const f = matcher(sel);
  for (const n of walk(node)) if (f(n)) return n;
  return null;
}

/** Element children only. */
export const kids = (node, tag) => (node.children || []).filter((c) => c.type === "el" && (!tag || c.tag === tag));

/** Plain text content (br → newline), whitespace collapsed per line. */
export function text(node, { keepLines = false } = {}) {
  let out = "";
  const rec = (n) => {
    if (n.type === "text") out += n.text;
    else if (n.type === "el") {
      if (n.tag === "script" || n.tag === "style") return;
      if (n.tag === "br") out += "\n";
      const block = /^(p|div|li|tr|h[1-6]|table|ul|ol)$/.test(n.tag);
      if (block && keepLines) out += "\n";
      for (const c of n.children) rec(c);
      if (block && keepLines) out += "\n";
    }
  };
  if (node.type === "text") return clean(node.text);
  for (const c of node.children || []) rec(c);
  if (keepLines) {
    return out
      .split("\n")
      .map((l) => clean(l))
      .filter((l, i, a) => l || (i > 0 && a[i - 1]))
      .join("\n")
      .trim();
  }
  return clean(out.replace(/\n/g, " "));
}

export const clean = (s) => s.replace(/[ \s]+/g, " ").replace(/​/g, "").trim();

export function ancestors(node) {
  const out = [];
  for (let p = node.parent; p; p = p.parent) out.push(p);
  return out;
}

// ---------------------------------------------------------------- tables

/**
 * Convert a <table> into a grid of cell texts, expanding colspan/rowspan.
 * Returns { rows: string[][], cells: node[][] }.
 */
export function tableGrid(table) {
  const trs = findAll(table, (n) => n.type === "el" && n.tag === "tr").filter(
    (tr) => ancestors(tr).find((a) => a.tag === "table") === table,
  );
  const rows = [];
  const cells = [];
  const pending = []; // rowspan carry: pending[col] = {text, node, left}
  for (const tr of trs) {
    const row = [];
    const rowNodes = [];
    let col = 0;
    const tds = kids(tr).filter((c) => c.tag === "td" || c.tag === "th");
    const place = () => {
      while (pending[col] && pending[col].left > 0) {
        row[col] = pending[col].text;
        rowNodes[col] = pending[col].node;
        pending[col].left--;
        col++;
      }
    };
    for (const td of tds) {
      place();
      const t = text(td, { keepLines: true }).replace(/\n+/g, " / ");
      const cs = Math.max(1, Math.min(50, parseInt(td.attrs.colspan || "1", 10) || 1));
      const rs = Math.max(1, Math.min(100, parseInt(td.attrs.rowspan || "1", 10) || 1));
      for (let k = 0; k < cs; k++) {
        row[col] = k === 0 ? t : "";
        rowNodes[col] = td;
        if (rs > 1) pending[col] = { text: k === 0 ? t : "", node: td, left: rs - 1 };
        col++;
      }
    }
    place();
    for (let k = 0; k < row.length; k++) if (row[k] === undefined) row[k] = "";
    rows.push(row);
    cells.push(rowNodes);
  }
  return { rows, cells };
}

/** Absolute URL helper. */
export function absUrl(href, base) {
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return null;
  }
}
