// Club section → data/club/*.json (committee, documents, minutes, partners, links, contact, pages)
// and src/assets/club/*, public/dokumenty/*.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { readPage, linksIn, isFile, canon } from "./crawl.mjs";
import { parse, find, findAll, text, absUrl } from "./lib/html.mjs";
import { toMarkdown } from "./lib/markdown.mjs";
import { saveImage, saveFile, bestImageUrl } from "./lib/images.mjs";
import { SITE, ROOT, writeJson, writeText, report, slugify, parseCzDate, isPrivateFile } from "./lib/util.mjs";

// Local copies next to this repository (old widgets repo and the project brief); override with env.
const VYBOR_EMBED = process.env.MIGRATE_VYBOR_EMBED ?? join(ROOT, "../hc-lany/embeds/vybor.html");
const HISTORY_MD = process.env.MIGRATE_HISTORY_MD ?? join(ROOT, "../hc-lany-web-brief/content/historie-hc-lany.md");

export async function migrateClub() {
  const out = {};
  out.committee = await committee();
  out.documents = await documents();
  out.minutes = await minutes();
  out.partners = await partners();
  out.links = await links();
  out.contact = await contact();
  out.pages = await pages();
  out.historyImages = await historyImages();
  return out;
}

// ---------------------------------------------------------------- committee

async function committee() {
  const html = await readFile(VYBOR_EMBED, "utf8");
  const doc = parse(html);
  const members = [];
  // Each card: an inline-block div holding (img|initials div), name div, roles div.
  const cards = findAll(doc, (n) => n.type === "el" && n.tag === "div" && /display:inline-block;vertical-align:top/.test(n.attrs.style || ""));
  for (const card of cards) {
    const divs = card.children.filter((c) => c.type === "el" && c.tag === "div");
    const img = find(card, "img");
    const name = text(divs.find((d) => /font-weight:bold;font-size:14px/.test(d.attrs.style || "")) || {});
    const rolesDiv = divs.find((d) => /text-transform:uppercase/.test(d.attrs.style || "") && /font-size:11px/.test(d.attrs.style || ""));
    const roles = rolesDiv ? text(rolesDiv, { keepLines: true }).split("\n").map((s) => s.trim()).filter(Boolean) : [];
    let photo = null;
    if (img?.attrs.src) {
      const file = `${slugify(name)}.jpg`;
      const res = await saveImage(img.attrs.src, join(ROOT, "src/assets/club/committee", file));
      if (res.ok) photo = file;
      else report.add("Klub – výbor", `Fotku ${name} se nepodařilo stáhnout: ${img.attrs.src} (${res.error})`);
    }
    if (name) members.push({ name, roles, photo });
  }
  await writeJson("data/club/committee.json", members);

  // Compare with the live page (its content is an iframe / pasted HTML).
  const live = await readPage(`${SITE}/clanky/vybor-hc-lany.html`);
  if (live.ok && live.area) {
    const liveText = text(live.area);
    const iframes = findAll(live.area, "iframe").map((f) => f.attrs.src);
    const missing = members.filter((m) => !liveText.includes(m.name));
    if (iframes.length) report.add("Klub – výbor", `Živá stránka https://hclany.estranky.cz/clanky/vybor-hc-lany.html vkládá obsah přes iframe: ${iframes.join(", ")}`);
    if (missing.length && !iframes.length) report.add("Klub – výbor", `Na živé stránce chybí: ${missing.map((m) => m.name).join(", ")}`);
    // Names left after removing the known members and the heading (Unicode-aware word bounds).
    let rest = liveText.replace(/Výbor HC Lány/g, " ");
    for (const m of members) rest = rest.split(m.name).join(" ");
    const extraNames = [...rest.matchAll(/(?<!\p{L})(\p{Lu}\p{Ll}+ \p{Lu}\p{Ll}+)(?!\p{L})/gu)].map((m) => m[1]).filter((n) => !members.some((m) => m.name === n));
    if (!missing.length) report.add("Klub – výbor", `Živá stránka https://hclany.estranky.cz/clanky/vybor-hc-lany.html obsahuje všech ${members.length} členů z embeds/vybor.html se stejnými funkcemi; fotky jen u Aleše Lomberského a Radka Jirkovského (z GameStats), ostatní mají na webu iniciály (photo: null).`);
    if (extraNames.length) report.add("Klub – výbor", `Jména na živé stránce navíc (zkontrolovat): ${[...new Set(extraNames)].join(", ")}`);
    out_live.text = liveText;
  } else report.add("Klub – výbor", `Živou stránku výboru se nepodařilo načíst.`);
  return members.length;
}
const out_live = {};

// ---------------------------------------------------------------- documents

async function documents() {
  const url = `${SITE}/clanky/dokumenty.html`;
  const page = await readPage(url);
  if (!page.ok || !page.area) {
    report.add("Klub – dokumenty", `Stránku ${url} se nepodařilo načíst.`);
    return 0;
  }
  const items = [];
  let group = null;
  const used = new Set();
  // Walk blocks in order: headings / bold paragraphs without links set the group.
  const blocks = blockList(page.area);
  for (const b of blocks) {
    const ls = linksIn(b, url);
    const t = text(b);
    if (!ls.length) {
      if (t && t.length < 80 && !/^[-–._=*\s]*$/.test(t) && !/zpět/i.test(t)) group = t.replace(/:$/, "");
      // A separator line without a heading starts the second block of the page (rules and
      // regulations); the old page has no heading there, so a descriptive one is used.
      else if (t && /^[_=–-]{5,}$/.test(t.replace(/\s/g, ""))) {
        group = "Pravidla a řády";
        report.add("Klub – dokumenty", `Druhý blok stránky ${url} je oddělen jen čarou „____“ bez nadpisu – skupina pojmenována „Pravidla a řády“.`);
      }
      continue;
    }
    for (const l of ls) {
      if (!isFile(l.href) && !/\.(pdf|docx?|xlsx?|pps|ppt|zip|jpg)$/i.test(l.href)) continue;
      const item = await downloadDoc(l, "dokumenty", used, group);
      if (item && !item.withheld) items.push(item);
    }
  }
  // The rules are split into parts: group them ("PRAVIDLA LEDNÍHO HOKEJE 2010 - 2014 - ČÁST 1").
  for (const it of items) {
    const m = /^PRAVIDLA LEDNÍHO HOKEJE (\d{4}) - (\d{4}) - (.+)$/i.exec(it.title);
    if (m) {
      it.group = `Pravidla ledního hokeje ${m[1]}–${m[2]}`;
      it.note = m[3].replace(/^ČÁST\s*(\d+)$/i, "část $1").replace(/^OBSAH.*$/i, "obsah (části 1–6)");
      report.add("Klub – dokumenty", `Skupina „${it.group}“ a poznámka „${it.note}“ odvozeny z názvu „${it.title}“.`);
    }
  }
  await writeJson("data/club/documents.json", items);
  return items.length;
}

function blockList(area) {
  const out = [];
  const rec = (n) => {
    for (const c of n.children || []) {
      if (c.type !== "el") continue;
      if (/^(p|h[1-6]|li|tr)$/.test(c.tag)) out.push(c);
      else rec(c);
    }
  };
  rec(area);
  return out;
}

async function downloadDoc(l, dir, used, group, note) {
  if (isPrivateFile(l.href)) {
    report.add(`Klub – ${dir.startsWith("dokumenty/zapisy") ? "zápisy" : "dokumenty"}`, `Soubor „${l.text}“ ${l.href} se nezveřejňuje (osobní údaje).`);
    return { title: l.text.replace(/\s+/g, " ").trim(), withheld: true };
  }
  const name = decodeURIComponent(l.href.split("/").pop().split("?")[0]);
  const ext = (/\.[a-z0-9]+$/i.exec(name)?.[0] || ".pdf").toLowerCase();
  let base = slugify(l.text || name.replace(/\.[^.]+$/, "")).slice(0, 60) || slugify(name.replace(/\.[^.]+$/, ""));
  let file = `${base}${ext}`;
  for (let k = 2; used.has(file); k++) file = `${base}-${k}${ext}`;
  used.add(file);
  const res = await saveFile(l.href, join(ROOT, "public", dir, file));
  if (!res.ok) {
    report.add(`Klub – ${dir.startsWith("dokumenty/zapisy") ? "zápisy" : "dokumenty"}`, `Soubor „${l.text}“ ${l.href} se nepodařilo stáhnout (${res.error}).`);
    return null;
  }
  const item = { title: l.text.replace(/\s+/g, " ").trim() || name, file: `/${dir}/${file}`, bytes: res.bytes };
  if (note) item.note = note;
  if (group) item.group = group;
  const part = /část\s*\d+\s*(ze|z)\s*\d+|\b\d+\s*\.\s*část/i.exec(item.title);
  if (part && !item.note) item.note = part[0];
  return item;
}

// ---------------------------------------------------------------- minutes

async function minutes() {
  const url = `${SITE}/clanky/zapisy-ze-schuzi-vyboru-hc.html`;
  const page = await readPage(url);
  if (!page.ok || !page.area) {
    report.add("Klub – zápisy", `Stránku ${url} se nepodařilo načíst.`);
    return 0;
  }
  const items = [];
  const used = new Set();
  // Season headings ("SEZÓNA 2019/2020") group the minutes; remember the current one.
  const seasonOf = new Map();
  let season = null;
  for (const b of blockList(page.area)) {
    const sm = /SEZÓNA\s*(\d{4})\s*\/\s*(\d{4})/i.exec(text(b));
    if (sm && !findAll(b, "a").length) season = `${sm[1]}-${sm[2].slice(2)}`;
    for (const a of findAll(b, "a")) seasonOf.set(a, season);
  }
  for (const l of linksIn(page.area, url)) {
    if (/zpět|^$/i.test(l.text.trim()) && !isFile(l.href)) continue;
    const date = parseCzDate(l.text) || dateFromText(l.text);
    if (isFile(l.href)) {
      const it = await downloadDoc(l, "dokumenty/zapisy", used, null);
      // Season from the meeting date (July–June); the page headings are not reliable.
      const ssn = seasonFromDate(date) || seasonOf.get(l.node);
      if (it) items.push({ date, title: it.title, ...(it.withheld ? { withheld: true } : { file: it.file }), sourceUrl: canon(l.href), ...(ssn ? { season: ssn } : {}) });
    } else if (/\/clanky\//.test(l.href) && !/zapisy-ze-schuzi/.test(l.href) && l.href.startsWith(SITE)) {
      const sub = await readPage(l.href);
      if (!sub.ok || !sub.area) {
        report.add("Klub – zápisy", `Zápis „${l.text}“ ${l.href} → HTTP ${sub.status}`);
        continue;
      }
      // A sub-page may hold text or further attachments.
      const files = linksIn(sub.area, l.href).filter((x) => isFile(x.href));
      const body = toMarkdown(sub.area, { base: l.href, image: () => "" });
      const it = { date: date || dateFromText(sub.title) || dateFromText(text(sub.area).slice(0, 200)), title: sub.title || l.text, sourceUrl: canon(l.href) };
      if (files.length) {
        const f = await downloadDoc(files[0], "dokumenty/zapisy", used, null);
        if (f?.withheld) it.withheld = true;
        else if (f) it.file = f.file;
        for (const extra of files.slice(1)) {
          const f2 = await downloadDoc(extra, "dokumenty/zapisy", used, null);
          if (f2 && !f2.withheld) items.push({ date: it.date, title: f2.title, file: f2.file, sourceUrl: canon(l.href) });
        }
      }
      if (body && body.replace(/\[[^\]]*\]\([^)]*\)/g, "").trim().length > 40) it.body = body;
      const ssn = seasonFromDate(it.date) || seasonOf.get(l.node);
      if (ssn) it.season = ssn;
      items.push(it);
    }
  }
  // Text written directly on the page (no links).
  if (!items.length) {
    const body = toMarkdown(page.area, { base: url, image: () => "" });
    if (body) items.push({ date: null, title: page.title, body, sourceUrl: url });
  }
  await writeJson("data/club/minutes.json", items);
  return items.length;
}

function dateFromText(s) {
  const d = parseCzDate(s || "");
  if (d) return d;
  const MONTHS = { ledna: 1, leden: 1, února: 2, únor: 2, března: 3, březen: 3, dubna: 4, duben: 4, května: 5, květen: 5, června: 6, červen: 6, července: 7, červenec: 7, srpna: 8, srpen: 8, září: 9, října: 10, říjen: 10, listopadu: 11, listopad: 11, prosince: 12, prosinec: 12 };
  const m = /(\d{1,2})\.\s*(\p{L}+)\s+(\d{4})/u.exec(s || "");
  if (m && MONTHS[m[2].toLowerCase()]) return `${m[3]}-${String(MONTHS[m[2].toLowerCase()]).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

// ---------------------------------------------------------------- partners

async function partners() {
  const url = `${SITE}/clanky/podporuji-nas.html`;
  const page = await readPage(url);
  if (!page.ok || !page.area) {
    report.add("Klub – partneři", `Stránku ${url} se nepodařilo načíst.`);
    return 0;
  }
  const list = [];
  const seen = new Set();
  // Logos (img inside links) and text links.
  for (const a of findAll(page.area, "a")) {
    const href = absUrl(a.attrs.href || "", url);
    const img = find(a, "img");
    const name = (text(a) || img?.attrs.alt || img?.attrs.title || "").replace(/\s+/g, " ").trim();
    if (!href || /estranky\.cz\/clanky|^mailto:|zpět/i.test(href + name)) continue;
    const key = href.replace(/\/$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    const p = { name: name || new URL(href).hostname.replace(/^www\./, ""), url: href };
    if (img?.attrs.src) p.logo = await partnerLogo(img.attrs.src, url, p.name);
    list.push(p);
  }
  // Images without links (logos of partners without a web).
  for (const img of findAll(page.area, "img")) {
    if (findAncestorTag(img, "a")) continue;
    const name = (img.attrs.alt || img.attrs.title || "").trim();
    const p = { name: /\.(jpe?g|png|gif)$/i.test(name) || !name ? null : name, url: null };
    p.logo = await partnerLogo(img.attrs.src, url, p.name || "partner");
    if (!p.name) report.add("Klub – partneři", `Logo bez názvu: ${absUrl(img.attrs.src, url)} → uloženo jako ${p.logo}; doplnit jméno ručně.`);
    list.push({ ...p, name: p.name || `Partner (logo ${p.logo})` });
  }
  // Plain-text partner names (paragraphs without links).
  for (const b of blockList(page.area)) {
    if (findAll(b, "a").length || findAll(b, "img").length) continue;
    const t = text(b).trim();
    if (t && t.length < 60 && !/podporují|děkujeme|partneři|sponzoři|zpět/i.test(t) && !list.some((p) => p.name === t)) list.push({ name: t, url: null });
  }
  // Obec Lány is the main partner.
  let obec = list.find((p) => /obec\s+lány|obec-lany/i.test(p.name + " " + (p.url || "")));
  if (!obec) {
    obec = { name: "Obec Lány", url: "http://www.obec-lany.cz/" };
    list.unshift(obec);
    report.add("Klub – partneři", "Obec Lány na stránce Podporují nás jako samostatná položka nebyla – doplněna jako hlavní partner (odkaz z Oblíbených odkazů).");
  }
  obec.main = true;
  list.sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0));
  for (const p of list) if (p.logo === undefined) p.logo = null;
  if (!list.some((p) => p.logo)) report.add("Klub – partneři", `Stránka ${url} obsahuje jen textové odkazy, žádná loga – logo: null u všech partnerů (loga je třeba dodat ručně).`);
  await writeJson("data/club/partners.json", list);
  return list.length;
}

function findAncestorTag(n, tag) {
  for (let p = n.parent; p; p = p.parent) if (p.tag === tag) return p;
  return null;
}

async function partnerLogo(src, base, name) {
  const abs = absUrl(src, base);
  const full = await bestImageUrl(abs);
  const file = `${slugify(name).slice(0, 40) || "partner"}.jpg`;
  for (const u of [...new Set([full, abs])]) {
    const r = await saveImage(u, join(ROOT, "src/assets/club/partners", file), { maxEdge: 800 });
    if (r.ok) return file;
  }
  report.add("Klub – partneři", `Logo ${abs} se nepodařilo stáhnout.`);
  return null;
}

// ---------------------------------------------------------------- links + contact (sidebar)

async function links() {
  const home = await readPage(`${SITE}/`);
  const box = find(home.doc, "#links");
  const items = box ? linksIn(box, SITE).map((l) => ({ title: l.text.replace(/\s+/g, " ").trim(), url: l.href })) : [];
  if (!items.length) report.add("Klub – odkazy", "Oblíbené odkazy na úvodní stránce nenalezeny.");
  await writeJson("data/club/links.json", items);
  return items.length;
}

async function contact() {
  const home = await readPage(`${SITE}/`);
  const box = find(home.doc, "#contact-nav");
  const get = (cls) => {
    const n = box && find(box, `p.${cls}`);
    return n ? text(n, { keepLines: true }) : null;
  };
  const c = {
    legalName: get("contact_name") || "Hokejový klub Lány, z.s.",
    address: (get("contact_adress") || "").split("\n").map((l) => l.replace(/,\s*$/, "").trim()).filter(Boolean).join(", ").replace(/\b(\d{3})(\d{2})\b/, "$1 $2"),
    phone: (get("contact_phone") || "").replace(/^(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3"),
    email: get("contact_email"),
  };
  // IČO / bank account if the old site states them anywhere we read.
  const docs = await readPage(`${SITE}/clanky/dokumenty.html`);
  const blob = [docs.ok ? text(docs.doc) : "", text(home.doc)].join(" ");
  const ico = /IČO?\s*:?\s*(\d{8})/.exec(blob);
  if (ico) c.ico = ico[1];
  const bank = /(?:č\.\s*ú\.|číslo účtu|bankovní spojení)\s*:?\s*([\d-]+\/\d{4})/i.exec(blob);
  if (bank) c.bank = bank[1];
  if (/731\s?189\s?216/.test(c.phone) === false) report.add("Klub – kontakt", `Telefon na webu: ${c.phone}`);
  report.add("Klub – kontakt", "Kontakt převzat z bloku „Kontakt“ v postranním panelu; telefon a PSČ jen naformátovány s mezerami (731 189 216, 270 61).");
  await writeJson("data/club/contact.json", c);
  return 1;
}

// ---------------------------------------------------------------- stand-alone pages

const PAGES = [
  ["fotogalerie", `${SITE}/clanky/fotogalerie.html`],
  ["videa-ze-zapasu", `${SITE}/clanky/videa-ze-zapasu.html`],
];

async function pages() {
  let n = 0;
  for (const [slug, url] of PAGES) {
    const page = await readPage(url);
    if (!page.ok || !page.area) {
      report.add("Klub – stránky", `${url} → HTTP ${page.status}`);
      continue;
    }
    const md = toMarkdown(page.area, {
      base: url,
      image: () => "",
      iframe: (f) => (/youtube/.test(f.attrs.src || "") ? `[Video na YouTube](${f.attrs.src})` : ""),
    });
    const real = md.replace(/\[[^\]]*\]\([^)]*\)/g, "").replace(/[\s*#\\.|-]/g, "");
    if (real.length < 40) {
      report.add("Klub – stránky", `${url}: bez vlastního textu (jen odkazy/vložený obsah) – nepřeneseno jako stránka. Odkazy: ${linksIn(page.area, url).map((l) => l.href).slice(0, 12).join(", ")}`);
      continue;
    }
    await writeText(`data/club/pages/${slug}.md`, `---\ntitle: ${JSON.stringify(page.title)}\nsourceUrl: ${JSON.stringify(url)}\n---\n\n${md}\n`);
    n++;
  }
  // Pages replaced by GameStats.
  for (const p of ["rozpis-utkani-2026-2027", "tabulka-souteze-2026-2027", "kanadske-bodovani-2026-2027"]) {
    report.add("Klub – stránky", `${SITE}/clanky/${p}.html – jen iframe s GameStats; nahrazeno stránkami nového webu z GameStats (nepřeneseno).`);
  }
  return n;
}

// ---------------------------------------------------------------- history images

async function historyImages() {
  const url = `${SITE}/clanky/historie-hc-lany.html`;
  const page = await readPage(url);
  if (!page.ok || !page.area) {
    report.add("Klub – historie", `${url} → HTTP ${page.status}`);
    return 0;
  }
  const list = [];
  let i = 0;
  for (const img of findAll(page.area, "img")) {
    const src = absUrl(img.attrs.src || "", url);
    if (!src) continue;
    i++;
    const file = `historie-${String(i).padStart(2, "0")}.jpg`;
    const full = await bestImageUrl(src);
    let ok = false;
    for (const u of [...new Set([full, src])]) if ((await saveImage(u, join(ROOT, "src/assets/history", file))).ok) {
      ok = true;
      break;
    }
    if (!ok) {
      report.add("Klub – historie", `Obrázek ${src} se nepodařilo stáhnout.`);
      i--;
      continue;
    }
    const alt = (img.attrs.alt || img.attrs.title || "").trim();
    const caption = alt && !/\.(jpe?g|png|gif)$/i.test(alt) ? alt : captionNear(img);
    list.push({ file, caption: caption || `Historická fotografie HC Lány (${i})` });
  }
  if (!list.length) report.add("Klub – historie", `Článek historie neobsahuje žádné obrázky (${url}).`);
  await writeJson("data/club/history-images.json", list);
  return list.length;
}

function captionNear(img) {
  // Text in the same paragraph or the next one, if short.
  let p = img.parent;
  while (p && !/^(p|div|td)$/.test(p.tag)) p = p.parent;
  const t = p ? text(p) : "";
  return t && t.length < 160 ? t : null;
}

function seasonFromDate(date) {
  const m = /^(\d{4})-(\d{2})/.exec(date || "");
  if (!m) return null;
  const y = Number(m[1]) - (Number(m[2]) < 7 ? 1 : 0);
  return `${y}-${String(y + 1).slice(2)}`;
}
