/**
 * Session Chronicle: pure helpers (parse, validate, link names, build the page).
 * No Foundry globals, so Node and the harness can test them.
 *
 * Messages are returned as { key, data } and turned into text by the caller's `t`
 * (LUCD20.SessionChronicle.Error.<key>), so all UI text stays in lang/en.json.
 */

/** Entity types; the folder each is filed under is LUCD20.SessionChronicle.Folder.<type>. */
export const ENTITY_TYPES = ["pc", "npc", "place", "faction", "other"];

export function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function slugify(text) {
  return String(text)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function stripTags(html) {
  return String(html).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

/** HTML is kept; plain text becomes paragraphs split on blank lines. */
export function toHtml(text) {
  const value = String(text ?? "").trim();
  if (!value) return "";
  if (/<\/?[a-z][^>]*>/i.test(value)) return value;
  return value
    .split(/\n\s*\n/)
    .map(p => `<p>${inlineMarkdown(p.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

class ChronicleError extends Error {
  constructor(key, data = {}) {
    super(key);
    this.key = key;
    this.data = data;
  }
}

/** Marker the importer puts before each chosen file's text, so the file name travels with it. */
export const FILE_MARKER = /^<!--\s*file:\s*(.*?)\s*-->\s*$/m;

/**
 * The importer's text → a list of raw session objects. Throws ChronicleError.
 * - JSON (one session, a list, or { sessions: [...] }; ```json fences are fine), or
 * - Markdown session reports, one per file marker (or the whole text when pasted).
 */
export function parseInput(text) {
  const all = String(text ?? "").trim();
  if (!all) throw new ChronicleError("Empty");
  if (isJson(all)) return parseJson(all);
  const parts = splitFiles(all);
  return parts.map(({ name, text: md }) => parseMarkdown(md, name));
}

function isJson(text) {
  return /^(```(json)?\s*)?[[{]/i.test(text);
}

/** Splits text on file markers: [{ name, text }]; text before the first marker has no name. */
export function splitFiles(text) {
  const out = [];
  const re = new RegExp(FILE_MARKER.source, "gm");
  let last = 0;
  let name = null;
  for (const m of text.matchAll(re)) {
    const chunk = text.slice(last, m.index).trim();
    if (chunk) out.push({ name, text: chunk });
    name = m[1];
    last = m.index + m[0].length;
  }
  const rest = text.slice(last).trim();
  if (rest) out.push({ name, text: rest });
  return out;
}

function parseJson(text) {
  let cleaned = text;
  const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) cleaned = fence[1].trim();
  let data;
  try {
    data = JSON.parse(cleaned);
  } catch (err) {
    throw new ChronicleError("BadJson", { message: err.message });
  }
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.sessions)) return data.sessions;
  return [data];
}

function validateSession(raw, index) {
  const errors = [];
  const where = { n: index + 1 };
  const err = (key, data = {}) => errors.push({ key, data: { ...where, ...data } });
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    err("NotSession");
    return { errors, session: null };
  }

  const number = Number(raw.session);
  if (!Number.isInteger(number) || number < 1) err("Number");
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (!title) err("Title");
  const recap = toHtml(raw.recap);
  if (!recap) err("Recap");

  const list = (value, field) => {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) {
      err("List", { field });
      return [];
    }
    return value.map(v => inlineMarkdown(String(v).trim())).filter(Boolean);
  };
  const learned = list(raw.learned, "learned");
  const looseEnds = list(raw.looseEnds, "looseEnds");
  const tableNotes = list(raw.tableNotes, "tableNotes");

  // GM notes ("[check] …") must be resolved before anything reaches the players.
  const checks = [...(raw.checks ?? []), ...findChecks(raw)];
  for (const check of new Set(checks)) err("Check", { text: check });

  const entities = [];
  const keys = new Set();
  const rawEntities = raw.entities ?? [];
  if (!Array.isArray(rawEntities)) {
    err("List", { field: "entities" });
  } else {
    rawEntities.forEach((e, i) => {
      const at = { e: i + 1 };
      const name = typeof e?.name === "string" ? e.name.trim() : "";
      if (!name) return err("EntityName", at);
      const key = slugify(e.key || name);
      if (!key) return err("EntityKey", at);
      if (keys.has(key)) return err("EntityDuplicate", { ...at, key });
      keys.add(key);
      const type = String(e.type ?? "other").toLowerCase();
      if (!ENTITY_TYPES.includes(type)) err("EntityType", { ...at, types: ENTITY_TYPES.join(", ") });
      const aliases = Array.isArray(e.aliases) ? e.aliases.map(a => String(a).trim()).filter(Boolean) : [];
      entities.push({ key, name, type: ENTITY_TYPES.includes(type) ? type : "other", aliases, note: toHtml(e.note) });
    });
  }

  const headings = { learned: raw.headings?.learned ?? null, looseEnds: raw.headings?.looseEnds ?? null };
  const subtitle = typeof raw.subtitle === "string" ? raw.subtitle.trim() : "";
  const brief = typeof raw.brief === "string" ? plainMarkdown(stripTags(raw.brief)) : "";
  const warnings = Array.isArray(raw.warnings) ? raw.warnings : [];
  return {
    errors,
    session: errors.length ? null
      : { number, title, subtitle, brief, recap, learned, looseEnds, tableNotes, entities, headings, warnings, source: raw.source ?? null }
  };
}

/** Every "[check …]" left in a raw session's text, with a little of what comes before it. */
export function findChecks(raw) {
  const found = [];
  const walk = (value, key) => {
    if (key === "checks" || key === "warnings") return;
    if (typeof value === "string") {
      for (const m of value.matchAll(/\[check\b[^\]]*\]/gi)) {
        const from = Math.max(0, m.index - 50);
        let before = plainMarkdown(stripTags(value.slice(from, m.index)));
        if (from > 0) before = before.replace(/^\S*\s/, "");
        found.push(`${before ? `…${before} ` : ""}${m[0]}`);
      }
    } else if (Array.isArray(value)) value.forEach(v => walk(v));
    else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) walk(v, k);
  };
  walk(raw);
  return found;
}

/* -------------------------------------------- */
/*  Markdown session reports                    */
/* -------------------------------------------- */

/** **bold**, *italic* / _italic_ on escaped text. HTML is kept as it is. */
export function inlineMarkdown(text) {
  const value = String(text ?? "");
  if (/<\/?[a-z][^>]*>/i.test(value)) return value;
  return escapeHtml(value)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^\w*])\*(?!\s)(.+?)\*(?!\w)/g, "$1<em>$2</em>")
    .replace(/(^|\W)_(?!\s)(.+?)_(?!\w)/g, "$1<em>$2</em>");
}

/** Plain text of a Markdown snippet (no ** or * or _ markers). */
function plainMarkdown(text) {
  return String(text ?? "").replace(/\*\*(.+?)\*\*/g, "$1").replace(/(^|[^\w*])\*(?!\s)(.+?)\*(?!\w)/g, "$1$2")
    .replace(/\s+/g, " ").trim();
}

/** Which part of a report a heading starts. */
function sectionOf(heading) {
  const h = plainMarkdown(heading).toLowerCase();
  if (/\[check\]|for the gm|gm notes|notes for the gm/.test(h)) return "gm";
  if (/^(in brief|previously on|quick recap|tl;?dr|in short)/.test(h)) return "brief";
  if (/^(recap|summary|the story)/.test(h)) return "recap";
  if (/learn/.test(h)) return "learned";
  if (/cliffhanger|loose end|open question|unanswered/.test(h)) return "looseEnds";
  if (/^returning/.test(h)) return "returning";
  if (/npc|people|who we met|characters|cast/.test(h)) return "people";
  if (/at the table|table talk/.test(h)) return "table";
  return null;
}

/** Lines → blocks: { type: "heading", level, text } | { type: "list", items } | { type: "quote", text } |
 *  { type: "para", text } | { type: "rule" }. */
function blocksOf(markdown) {
  const blocks = [];
  let para = [];
  let list = null;
  let quote = [];
  const flush = () => {
    if (para.length) blocks.push({ type: "para", text: para.join(" ") });
    if (list) blocks.push({ type: "list", items: list });
    if (quote.length) blocks.push({ type: "quote", text: quote.join(" ") });
    para = []; list = null; quote = [];
  };
  for (const raw of String(markdown).replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) { flush(); continue; }
    if ((m = line.match(/^\s{0,3}(#{1,6})\s+(.*)$/))) { flush(); blocks.push({ type: "heading", level: m[1].length, text: m[2].trim() }); continue; }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); blocks.push({ type: "rule" }); continue; }
    if ((m = line.match(/^\s*>\s?(.*)$/))) { if (para.length || list) flush(); quote.push(m[1].trim()); continue; }
    if ((m = line.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/))) {
      if (para.length || quote.length) flush();
      (list ??= []).push(m[1].trim());
      continue;
    }
    if (list && /^\s{2,}\S/.test(raw)) { list[list.length - 1] += ` ${line.trim()}`; continue; }
    if (list || quote.length) flush();
    para.push(line.trim());
  }
  flush();
  return blocks;
}

/** "Session 10", "Session 4 —" … → 10, 4. */
function sessionNumberIn(text) {
  const m = plainMarkdown(text).match(/\bsession\s*#?\s*(\d+)/i);
  return m ? Number(m[1]) : null;
}

/** The last number in a file name ("Triumph_of_the_Tusk_17.md" → 17). */
export function numberFromFileName(name) {
  const m = String(name ?? "").replace(/\.[a-z0-9]+$/i, "").match(/(\d+)(?!.*\d)/);
  return m ? Number(m[1]) : null;
}

const TITLES = /^(?:dr\.?|doctor|sheriff|lord|lady|sir|dame|captain|capt\.?|father|mother|brother|sister|baron|baroness|count|countess|duke|duchess|king|queen|prince|princess|mayor|master|mistress|madam|mister|mr\.?|mrs\.?|ms\.?)\s+/i;

/** Other names a person is likely called in a recap: without a title, and "Title Lastname". */
export function guessAliases(name) {
  const aliases = new Set();
  const title = name.match(TITLES)?.[0];
  if (title) {
    const rest = name.slice(title.length).trim();
    aliases.add(rest);
    const parts = rest.split(/\s+/);
    const t = title.trim();
    const titles = /^(dr\.?|doctor)$/i.test(t) ? ["Dr.", "Doctor"] : [t];
    for (const x of titles) {
      if (parts.length > 1) aliases.add(`${x} ${parts.at(-1)}`);
      if (x !== t) aliases.add(`${x} ${rest}`);
    }
  }
  // Boban “Bob” Popovic → Bob, Boban Popovic
  const nick = name.match(/["“”']([^"“”']+)["“”']/);
  if (nick) {
    aliases.add(nick[1].trim());
    aliases.add(name.replace(nick[0], " ").replace(/\s+/g, " ").trim());
  }
  aliases.delete(name);
  return [...aliases].filter(a => a.length > 2);
}

/** "Mortwell, Hask and Tabe" → three names; "Lyrune-Quah scout" stays one. */
function splitNames(text) {
  const parts = text.split(/\s*,\s*(?:and\s+)?|\s+and\s+/).map(s => s.trim()).filter(Boolean);
  if (parts.length < 2) return [text];
  const looksLikeNames = parts.every(p => /^[A-ZÀ-ɏ]/.test(p) && p.split(/\s+/).length <= 3);
  return looksLikeNames ? parts : [text];
}

/** One "people" list item or paragraph → entities. */
function peopleFrom(text, { returning = false } = {}) {
  const body = text.replace(/^\*\*returning[^*]*\*\*:?\s*|^returning[^:]*:\s*/i, "");
  const out = [];
  const bold = [...body.matchAll(/\*\*(.+?)\*\*/g)];
  const clean = s => String(s).replace(/^[\s:,;—–-]+/, "").replace(/[\s,;]+(and)?\s*$/i, "").trim();
  const push = (rawName, rawNote) => {
    const name = plainMarkdown(rawName).replace(/\s*\([^)]*\)\s*/g, " ").replace(/[:.]\s*$/, "").trim();
    let note = clean(String(rawNote ?? "").replace(/^\s*\([^)]*\)/, ""));
    if (!name) return;
    if (/^(who|which|whose|now)\b/i.test(note)) note = `${name}, ${note}`;
    if (note && !/[.!?…]$/.test(note)) note += ".";
    for (const n of splitNames(name)) out.push({ name: n, type: "npc", note, returning });
  };
  const labelled = bold[0]?.index === 0 && (/:\s*$/.test(bold[0][1]) || /^\s*(\([^)]*\)\s*)?[:—–-]/.test(body.slice(bold[0][0].length)));
  if (bold.length > 1 && !labelled) {
    // "**Sheriff Hemlock**, who …, and **Brodert Quink**, who …"
    bold.forEach((b, i) => push(b[1], body.slice(b.index + b[0].length, bold[i + 1]?.index ?? body.length)));
  } else if (bold.length && bold[0].index === 0) {
    push(bold[0][1], body.slice(bold[0][0].length));
  } else {
    // "Yundarge, leader of the Haskodar hold, who …"
    const m = body.match(/^([^,:—–]+)[,:—–]\s*(.*)$/);
    if (m) push(m[1], m[2]);
    else push(body, "");
  }
  return out;
}

/**
 * A Markdown session report → a raw session (the same shape as the JSON, plus subtitle, tableNotes,
 * headings, warnings, checks). Sections are found by their headings, so the reports' variants work:
 * Recap (or text before the first section), What we learned, Cliffhangers / Loose ends, New NPCs /
 * People we met, Returning, a closing GM section ([check] notes). Blockquotes are table talk.
 */
export function parseMarkdown(markdown, fileName = null) {
  const blocks = blocksOf(markdown);
  const raw = { recap: "", brief: "", learned: [], looseEnds: [], tableNotes: [], entities: [], headings: {}, warnings: [], checks: [], source: fileName };
  const brief = [];
  const recap = [];
  let section = "recap";
  let afterRule = false;
  let titleDone = false;
  let headingNumber = null;

  const addPeople = (text, returning) => {
    for (const e of peopleFrom(text, { returning })) {
      if (!raw.entities.some(x => x.name.toLowerCase() === e.name.toLowerCase())) raw.entities.push(e);
    }
  };

  for (const [i, b] of blocks.entries()) {
    if (b.type === "heading" && !titleDone && b.level === 1) {
      titleDone = true;
      headingNumber = sessionNumberIn(b.text);
      raw.title = plainMarkdown(b.text).replace(/^session\s*#?\s*\d+\s*[:—–-]*\s*/i, "").trim();
      // A subtitle line right under the title: "*Session 10 — the start of Chapter 2*".
      const next = blocks[i + 1];
      if (next?.type === "para" && /^[*_].*[*_]$/.test(next.text) && sessionNumberIn(next.text) !== null) {
        headingNumber ??= sessionNumberIn(next.text);
        raw.subtitle = plainMarkdown(next.text).replace(/^session\s*#?\s*\d+\s*[:—–-]*\s*/i, "").trim();
        next.used = true;
      }
      continue;
    }
    if (b.used) continue;
    if (b.type === "heading") {
      const s = sectionOf(b.text);
      section = s ?? (afterRule ? "gm" : "recap");
      if (s === "learned") raw.headings.learned = plainMarkdown(b.text);
      if (s === "looseEnds") raw.headings.looseEnds = plainMarkdown(b.text);
      if (!s && section === "recap") recap.push(`<h3>${inlineMarkdown(b.text)}</h3>`);
      continue;
    }
    if (b.type === "rule") { afterRule = true; continue; }
    const text = b.type === "list" ? null : b.text;
    // A bold or italic label line acts as a heading ("**Returning NPCs who mattered this session**",
    // "*[check] notes for the GM:*", "**For the GM [check]:**").
    if (b.type === "para" && /^(\*\*|\*|_)[^*_]+\1:?$/.test(text.trim())) {
      const s = sectionOf(text);
      if (s) {
        section = s;
        continue;
      }
    }
    if (afterRule && /\[check\]/i.test(text ?? "")) section = "gm";
    if (b.type === "para" && /^(\*\*)?returning\b/i.test(text) && section === "people") {
      addPeople(text, true);
      continue;
    }
    if (b.type === "quote") {
      if (section === "gm") raw.checks.push(plainMarkdown(text));
      else raw.tableNotes.push(plainMarkdown(text.replace(/^\*+|\*+$/g, "")).replace(/^notes?:\s*/i, ""));
      continue;
    }
    switch (section) {
      case "gm":
        for (const item of b.items ?? [text]) raw.checks.push(plainMarkdown(item));
        break;
      case "brief":
        brief.push(...(b.items ?? [text]).map(t => plainMarkdown(t)));
        break;
      case "learned":
        raw.learned.push(...(b.items ?? [text]));
        break;
      case "looseEnds":
        raw.looseEnds.push(...(b.items ?? [text]));
        break;
      case "people":
      case "returning":
        for (const item of b.items ?? [text]) addPeople(item, section === "returning");
        break;
      case "table":
        raw.tableNotes.push(...(b.items ?? [text]).map(t => plainMarkdown(t)));
        break;
      default:
        if (b.type === "list") recap.push(`<ul>${b.items.map(it => `<li>${inlineMarkdown(it)}</li>`).join("")}</ul>`);
        else recap.push(`<p>${inlineMarkdown(text)}</p>`);
    }
  }

  raw.recap = recap.join("");
  raw.brief = brief.join(" ");
  const fileNumber = numberFromFileName(fileName);
  raw.session = headingNumber ?? fileNumber ?? null;
  if (headingNumber !== null && fileNumber !== null && headingNumber !== fileNumber) {
    raw.warnings.push({ key: "NumberMismatch", data: { heading: headingNumber, file: fileNumber, name: fileName } });
  }
  if (headingNumber === null && fileNumber === null) raw.warnings.push({ key: "NoNumber" });
  for (const e of raw.entities) e.aliases = guessAliases(e.name);
  return raw;
}

/* -------------------------------------------- */
/*  Matching names to existing journals         */
/* -------------------------------------------- */

/** Lowercase, no accents, quotes, titles or punctuation. */
export function normalizeName(name) {
  return String(name ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/["“”'‘’]/g, "")
    .replace(TITLES, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function editDistance(a, b) {
  if (a === b) return 0;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

/**
 * The best existing journal for a name: { index, how: "same" | "similar" } or null.
 * @param {{key: string, name: string, aliases?: string[]}} entity
 * @param {{key: string, names: string[]}[]} existing   each journal's name and aliases
 */
export function matchExisting(entity, existing) {
  const own = [entity.name, ...(entity.aliases ?? [])].map(normalizeName).filter(Boolean);
  let similar = null;
  for (const [index, ex] of existing.entries()) {
    if (ex.key === entity.key) return { index, how: "same" };
    const theirs = ex.names.map(normalizeName).filter(Boolean);
    if (own.some(n => theirs.includes(n))) return { index, how: "same" };
    if (similar) continue;
    for (const a of own) {
      for (const b of theirs) {
        const limit = Math.min(a.length, b.length) >= 8 ? 2 : Math.min(a.length, b.length) >= 4 ? 1 : 0;
        if (limit && editDistance(a, b) <= limit) { similar = { index, how: "similar" }; break; }
        // "dr erin habe" ~ "erin habe", "shmecko" ~ "shmecko the bold"
        const [short, long] = a.length < b.length ? [a, b] : [b, a];
        if (short.length >= 5 && long.split(" ").includes(short)) { similar = { index, how: "similar" }; break; }
      }
      if (similar) break;
    }
  }
  return similar;
}

/** Validates every session, rejects repeated session numbers, sorts oldest first. */
export function validateAll(rawList) {
  const errors = [];
  const sessions = [];
  rawList.forEach((raw, i) => {
    const result = validateSession(raw, i);
    errors.push(...result.errors);
    if (result.session) sessions.push(result.session);
  });
  const numbers = sessions.map(s => s.number);
  const duplicate = numbers.find((n, i) => numbers.indexOf(n) !== i);
  if (duplicate !== undefined) errors.push({ key: "SessionDuplicate", data: { number: duplicate } });
  sessions.sort((a, b) => a.number - b.number);
  return { errors, sessions };
}

/**
 * Links the first mention of each entity (or an alias) in an HTML string. Text already inside a
 * link is skipped; longer names match first ("Boban Popovic" before "Bob").
 * @param {string} html
 * @param {{name: string, aliases?: string[], uuid?: string, key?: string}[]} links
 * @param {DOMParser} parser
 * @param {(link: object, text: string) => string} [format] the link's markup (default: a Foundry @UUID link)
 */
export function linkify(html, links, parser, format = (link, text) => `@UUID[${link.uuid}]{${text}}`) {
  if (!links.length) return html;
  const doc = parser.parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body.firstElementChild;
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);

  const terms = links
    .flatMap((link, index) => [link.name, ...(link.aliases ?? [])].map(term => ({ term, index })))
    .sort((a, b) => b.term.length - a.term.length);
  const linked = new Set();
  const tokens = [];

  for (const { term, index } of terms) {
    if (linked.has(index)) continue;
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(term)}(?![\\p{L}\\p{N}])`, "u");
    for (const node of nodes) {
      if (node.parentElement?.closest("a")) continue;
      const match = pattern.exec(node.nodeValue);
      if (!match) continue;
      // A private-use placeholder keeps later, shorter names from matching inside this link.
      const token = `${tokens.length}`;
      tokens.push(format(links[index], match[0]));
      node.nodeValue = node.nodeValue.slice(0, match.index) + token + node.nodeValue.slice(match.index + match[0].length);
      linked.add(index);
      break;
    }
  }

  return root.innerHTML.replace(/(\d+)/g, (_, i) => tokens[Number(i)]);
}

/**
 * The session's page: subtitle, recap, the report's lists, "At the table", then who appeared.
 * List items are HTML already (validateAll). The report's own headings win over the defaults.
 * @param {object} session
 * @param {{name: string, uuid: string}[]} links
 * @param {{learned: string, looseEnds: string, table: string, appearing: string}} defaults
 */
export function buildSessionHtml(session, links, defaults) {
  const list = items => `<ul>${items.map(item => `<li>${item}</li>`).join("")}</ul>`;
  const heading = key => escapeHtml(session.headings?.[key] || defaults[key]);
  const parts = [];
  if (session.subtitle) parts.push(`<p><em>${escapeHtml(session.subtitle)}</em></p>`);
  if (session.brief) parts.push(`<p class="lucd20-chron-brief"><strong>${escapeHtml(defaults.brief ?? "")}</strong> ${escapeHtml(session.brief)}</p>`);
  parts.push(session.recap);
  if (session.learned.length) parts.push(`<h2>${heading("learned")}</h2>${list(session.learned)}`);
  if (session.looseEnds.length) parts.push(`<h2>${heading("looseEnds")}</h2>${list(session.looseEnds)}`);
  if (session.tableNotes?.length) {
    parts.push(`<h2>${heading("table")}</h2>${session.tableNotes.map(n => `<blockquote class="lucd20-chron-table"><p>${n}</p></blockquote>`).join("")}`);
  }
  if (links.length) {
    const items = links.map(l => `<li>@UUID[${l.uuid}]{${escapeHtml(l.name)}}</li>`).join("");
    parts.push(`<h2>${heading("appearing")}</h2><ul>${items}</ul>`);
  }
  return parts.join("");
}
