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
    .map(p => `<p>${escapeHtml(p.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

class ChronicleError extends Error {
  constructor(key, data = {}) {
    super(key);
    this.key = key;
    this.data = data;
  }
}

/** Strips ```json fences; returns a list of raw session objects. Throws ChronicleError. */
export function parseInput(text) {
  let cleaned = String(text ?? "").trim();
  const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) cleaned = fence[1].trim();
  if (!cleaned) throw new ChronicleError("Empty");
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
    return value.map(v => String(v).trim()).filter(Boolean);
  };
  const learned = list(raw.learned, "learned");
  const looseEnds = list(raw.looseEnds, "looseEnds");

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

  return { errors, session: errors.length ? null : { number, title, recap, learned, looseEnds, entities } };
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
 * @param {{name: string, aliases?: string[], uuid: string}[]} links
 * @param {DOMParser} parser
 */
export function linkify(html, links, parser) {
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
      tokens.push(`@UUID[${links[index].uuid}]{${match[0]}}`);
      node.nodeValue = node.nodeValue.slice(0, match.index) + token + node.nodeValue.slice(match.index + match[0].length);
      linked.add(index);
      break;
    }
  }

  return root.innerHTML.replace(/(\d+)/g, (_, i) => tokens[Number(i)]);
}

/**
 * The session's page: recap, then the lists, then who and what appeared.
 * @param {object} session
 * @param {{name: string, uuid: string}[]} links
 * @param {{learned: string, looseEnds: string, appearing: string}} headings
 */
export function buildSessionHtml(session, links, headings) {
  const list = items => `<ul>${items.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
  const parts = [session.recap];
  if (session.learned.length) parts.push(`<h2>${escapeHtml(headings.learned)}</h2>${list(session.learned)}`);
  if (session.looseEnds.length) parts.push(`<h2>${escapeHtml(headings.looseEnds)}</h2>${list(session.looseEnds)}`);
  if (links.length) {
    const items = links.map(l => `<li>@UUID[${l.uuid}]{${escapeHtml(l.name)}}</li>`).join("");
    parts.push(`<h2>${escapeHtml(headings.appearing)}</h2><ul>${items}</ul>`);
  }
  return parts.join("");
}
