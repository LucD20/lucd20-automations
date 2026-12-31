import { num, plainText } from "./sheet-base.js";

/**
 * 13th Age: what a monster's items say in words (PLAN §36.6). The system stores a monster's attacks as text only, so
 * the reach, the kind of action, limited uses, recharges, saves and tables are read here; and the numbers of a copy
 * at another level are worked out. No Foundry documents are changed here.
 */

const TAG = /^\s*(?:\[([^\]]*)\]\s*|(nastier special|special trigger)\s*:\s*|(cq|c|r|m)(?:\s+spell)?\s*(\(group ability\)\s*)?:\s*)/i;

/** "[Special trigger] CQ: Tail Lash" → { name: "Tail Lash", range: "close", trigger: true, … }; "--- OR ---" is a divider. */
export function readName(raw) {
  let name = String(raw ?? "").trim();
  const out = { name, range: "", trigger: false, nastier: false, divider: false, group: /\bgroup ability\b/i.test(name) };
  if (/^[-–—\s]{3,}/.test(name)) {
    out.divider = true;
    out.name = name.replace(/^[-–—\s]+|[-–—\s]+$/g, "");
    return out;
  }
  for (let m; (m = TAG.exec(name));) {
    const tag = m[1] ?? m[2];
    if (tag !== undefined) {
      const nastier = /nastier|^ns$/i.test(tag.trim()), trigger = /special trigger/i.test(tag);
      if (!nastier && !trigger) break; // a name that begins with a bracket of its own
      out.nastier ||= nastier;
      out.trigger ||= trigger;
    } else out.range = { c: "close", cq: "close", r: "ranged", m: "melee" }[m[3].toLowerCase()];
    name = name.slice(m[0].length);
  }
  out.name = name.trim() || out.name;
  return out;
}

const TIMES = { once: 1, twice: 2 };
/** "Limited use: 1/battle, but … on a 5+ … recharges" → { n: 1, per: "battle", recharge: 5, group: false }; null without a limit. */
export function readUse(text, group = false) {
  const t = plainText(text);
  const m = /\b(?:(once|twice)|(\d+|two|three) times?)\s+(?:per|each|a|an|every)\s+(battle|round|turn|arc|day|week)\b|\b(\d+)\s*(?:\/|per )\s*(battle|round|turn|arc|day|week)\b/i.exec(t);
  if (!m || /\bif the mob has\b/i.test(t)) return null; // a limit that grows with the mob: the text says it best
  const n = m[1] ? TIMES[m[1].toLowerCase()] : m[2] ? ({ two: 2, three: 3 }[m[2].toLowerCase()] ?? num(m[2])) : num(m[4]);
  if (n < 1 || n > 10) return null;
  const r = /\bon an? (\d+)\+[^.]*?\brecharges?\b/i.exec(t.replace(/\+(?=[a-z])/gi, "+ "));
  return { n, per: (m[3] ?? m[5]).toLowerCase(), recharge: r ? num(r[1]) : 0,
    group: group || /\bgroup ability\b|\b(?:per|entire|whole) mob\b|\bno matter how many\b|\bmembers of the mob\b/i.test(t) };
}
/** Nothing in the text but the limit that the card's header already shows. */
export const onlyUse = text => /^(?:limited use\s*[:-]?\s*)?\d+\s*\/\s*(?:battle|round)\s*,?\s*(?:as an? (?:quick|free|move|standard|interrupt) action\s*)?\.?\s*$/i.test(plainText(text));

/** The actions an attack costs, from its words (its limited use, or "(Quick Action)" in the name); without a word on it, standard. */
export function readAction(text, name = "") {
  const t = plainText(text);
  if (/\bstandard action (?:plus|and) (?:a |its )?move action\b/i.test(t)) return ["standard", "move"];
  const m = /\((standard|quick|move|free|interrupt) action\)/i.exec(name) ?? /\bas an? (standard|quick|move|free|interrupt) action\b/i.exec(t);
  return [m ? m[1].toLowerCase() : "standard"];
}

/** The saves the monster itself rolls ("it rolls an easy save"), not those of its foes. */
export function ownSaves(text) {
  const out = new Set();
  for (const m of plainText(text).matchAll(/\b(it|this [\w-]+|the ([\w-]+(?: [\w-]+)?)) (?:rolls?|makes?|attempts?|can (?:roll|make|attempt|succeed (?:at|with|on))) an? (easy|normal|hard) save\b/gi)) {
    if (m[2] && /\b(?:target|enemy|attacker|creature|hero|character|foe|victim|ally)(?: can)?$/i.test(m[2])) continue;
    out.add(m[3].toLowerCase());
  }
  return [...out];
}

/** "See @UUID[…]." or "Roll a d6 on @UUID[…]. …": the linked document's id. */
export const onlyLink = html => /^(?:<[^>]+>|\s)*See\s+@UUID\[([^\]]+)\](?:\{[^}]*\})?\s*\.?(?:<[^>]+>|\s)*$/i.exec(String(html ?? ""))?.[1]
  ?? /^(?:<[^>]+>|\s)*Roll an? (?:\[\[[^\]]*\]\]|d\d+) on\s+@UUID\[([^\]]+)\]/i.exec(String(html ?? ""))?.[1] ?? "";

/** The rows of a "roll on this table" text (its numbered list); [] when it has none. */
export function tableRows(html) {
  if (!/\[\[\/r(?:oll)?\s+1?d\d+\s*\]\]/i.test(html ?? "")) return [];
  const t = document.createElement("template");
  t.innerHTML = html;
  const rows = [...(t.content.querySelector("ol")?.children ?? [])].filter(li => li.tagName === "LI").map(li => li.innerHTML.trim());
  return rows.length >= 4 ? rows : [];
}

/* -------------------------------------------- */
/*  A copy at another level                      */
/* -------------------------------------------- */

/** How much HP and damage change (the system's table; 25% a level beyond it). */
export const levelFactor = delta => CONFIG.ARCHMAGE?.npcLevelupMultipliers?.[String(delta)] || Math.pow(1.25, delta);

/** "3d6" × 2 → "6d6"; what whole dice can't show becomes a plus ("4d6+3"); under one die, a smaller die. */
export function scaleDice(formula, mul) {
  const [, n, d] = /^(\d*)d(\d+)$/i.exec(formula);
  const avg = (num(d) + 1) / 2, target = (num(n) || 1) * avg * mul;
  if (target < avg) return `1d${Math.max(2, Math.round(2 * target - 1))}`;
  const k = Math.floor(target / avg + 1e-9), rest = Math.round(target - k * avg);
  return `${k}d${d}${rest ? `+${rest}` : ""}`;
}

const HURT = /^[^.[\]]{0,45}?\b(?:damage|ongoing|hit points|hp|temporary)\b|^ points\b/i;
const FIELDS = ["description", "hit", "hit1", "hit2", "hit3", "hit4", "hit5", "miss"];
/**
 * A text's damage and healing times `mul`: { text, pairs: [[old, new]], left: [formula] }. Other numbers ("[[2]]
 * nearby enemies", "roll a [[d6]]") stay; `left` are the damage formulas too involved to change ("1d4*10").
 */
export function scaleText(text, mul) {
  const pairs = [], left = [];
  let prev = false;
  const s = String(text ?? "");
  const out = s.replace(/\[\[\s*([^\]]+?)\s*\]\]/g, (all, f, at) => {
    const strip = t => t.replace(/<[^>]*>|&nbsp;/g, " ").replace(/\s+/g, " ");
    const after = strip(s.slice(at + all.length, at + all.length + 160)), before = strip(s.slice(Math.max(0, at - 60), at));
    const follows = prev && /(?:damage|\]\])\s*,?\s*(?:then|or|and(?: finally)?)\s*$/i.test(before) && !/^ ?\w+ (?:enem|foe|target|all)/i.test(after);
    prev = HURT.test(after) || follows || /\bdamage (?:equal to|instead of) ?$/i.test(before);
    if (!prev) return all;
    const neu = /^\d+$/.test(f) ? String(Math.round(num(f) * mul)) : /^\d*d\d+$/i.test(f) ? scaleDice(f, mul) : null;
    if (neu === null) { left.push(f.replace(/^\/r(?:oll)?\s+/i, "")); return all; }
    pairs.push([f, neu]);
    return `[[${neu}]]`;
  });
  return { text: out, pairs, left };
}

/** Plain numbers outside a formula which go with the level too: "30 hit points or fewer", "5 ongoing poison damage". */
export function plainNumbers(text) {
  const t = plainText(text).replace(/\[\[.*?\]\]/g, "#");
  return [...t.matchAll(/(?<![\w.+/\-–−#])[1-9]\d* (?:or (?:fewer|more|less) |ongoing )?(?:[a-z]+ )?(?:damage|hp|hit points)\b(?: or (?:fewer|less))?/gi)].map(m => m[0]);
}

/** A text's d20 rolls with a bonus (attacks) at another level: { text, pairs: [[old, new]] }. `bare`: also "[[+7]]". */
export function shiftAttack(text, delta, bare = false) {
  const pairs = [];
  const out = String(text ?? "").replace(/(\[\[\s*(?:\/r(?:oll)?\s+)?)(\d?d20(?:k[hl]\d?)?)?(\s*)([+−-])\s*(\d+)/gi, (all, head, die, gap, sign, n) => {
    if (!die && !bare) return all;
    const old = (sign === "+" ? 1 : -1) * num(n), now = old + delta;
    pairs.push([old, now]);
    return `${head}${die ?? ""}${gap}${now < 0 ? "-" : "+"}${/\s\d/.test(all) || gap ? " " : ""}${Math.abs(now)}`;
  });
  return { text: out, pairs };
}

/** The changes a copy at level + delta gets: { system, items: Map(id → changes), rows, attacks, left } (`rows` for the preview). */
export function levelChanges(actor, delta) {
  const at = actor.system.attributes, mul = levelFactor(delta);
  const max = Math.max(1, Math.round(num(at.hp?.max) * mul));
  const stat = k => num(actor._source?.system?.attributes?.[k]?.value ?? at[k]?.value);
  const system = { level: stat("level") + delta, ac: stat("ac") + delta, pd: stat("pd") + delta, md: stat("md") + delta, init: stat("init") + delta, hp: max };
  const items = new Map(), rows = [], attacks = [], left = [];
  const list = [...actor.items].filter(i => ["action", "trait", "nastierSpecial"].includes(i.type)).sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : (a.sort ?? 0) - (b.sort ?? 0)));
  for (const item of list) {
    const ch = {}, name = readName(item.name).name;
    if (item.type === "action") {
      const a = shiftAttack(item.system.attack?.value, delta, true);
      if (a.pairs.length) { ch["system.attack.value"] = a.text; attacks.push({ name, pairs: a.pairs }); }
    }
    for (const key of item.type === "action" ? FIELDS : ["description"]) {
      const text = item.system[key]?.value;
      if (!text) continue;
      const a = shiftAttack(text, delta), r = scaleText(a.text, mul); // a counter-attack in an ability shifts as well
      if (a.pairs.length) attacks.push({ name, pairs: a.pairs });
      if (a.pairs.length || r.pairs.length) ch[`system.${key}.value`] = r.text;
      if (r.pairs.length) { rows.push({ name, key, label: item.system[key].name ?? "", pairs: r.pairs }); }
      const byHand = [...r.left, ...plainNumbers(text)];
      if (byHand.length) left.push({ name, formulas: byHand });
    }
    if (Object.keys(ch).length) items.set(item.id, ch);
  }
  return { system, items, rows, attacks, left };
}

/** "Ogre Mage" at +1 → "Ogre Mage (+1)"; a copy of a copy counts on: "(+1)" at +1 → "(+2)". */
export function levelName(name, delta) {
  const m = /^(.*?)\s*\(([+-]\d+)\)$/.exec(name);
  const total = (m ? Number(m[2]) : 0) + delta;
  return `${m ? m[1] : name}${total ? ` (${total > 0 ? "+" : ""}${total})` : ""}`;
}
