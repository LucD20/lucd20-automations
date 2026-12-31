/**
 * 13th Age 2e character builder: the module's entries as readable text with the hero's numbers in it (PLAN §35).
 * Nothing here is rules text of ours: it is read live from the owner's installed module.
 */
import { localize } from "../../../core/constants.js";
import { condense } from "../sheet-base.js";
import * as R from "./rules.js";
import { lib, tune } from "./create.js";

export const L = (k, d) => localize(`LUCD20.Archmage.Builder.${k}`, d);
export const esc = t => Handlebars.escapeExpression(String(t ?? ""));
export const signed = n => (n >= 0 ? "+" : "\u2212") + Math.abs(n);

const num = t => `<span class="cr">${esc(t).replace(/-/g, "\u2212")}</span>`;
/** "[[d20 + …]]" → the attack bonus, any other roll → its dice and sum. */
function roll(f, data) {
  const formula = f.replace(/^\/r(?:oll)?\s+/, "");
  // The escalation die has no value outside a battle: name it instead of counting it as 0
  if (/@ed\b/.test(formula) && !/\bd20\b/.test(formula)) {
    const at = n => condense(formula, { ...data, ed: n });
    const [a, b] = [at(0), at(1)], k = Number(b) - Number(a);
    if (Number.isFinite(k) && k > 0) return `${Number(a) ? `${num(a)} + ` : ""}${k > 1 ? `${num(String(k))} \u00d7 ` : ""}${esc(L("EscalationDie"))}`;
    if (a !== b) return `${num(a)} + ${esc(L("EscalationDie"))}`;
  }
  if (/\bd20\b/.test(formula) && !/^\s*\/?r?\s*d20\s*$/.test(formula)) {
    const { bonus, extra } = condense(formula, data, { dropD20: true });
    return num(signed(bonus + (data.atk?.mod ?? 0)) + extra);
  }
  return num(condense(formula, data));
}
const words = (t, data) => t
  .replace(/@\w+\[[^\]]*\](?:\{([^}]*)\})?/g, (_, label) => label ?? "")
  .split(/(\[\[[\s\S]*?\]\])/)
  .map(x => (x.startsWith("[[") ? roll(x.slice(2, -2), data) : esc(x).replace(/\*([^*\n]{2,30})\*/g, "<em>$1</em>")))
  .join("");

/** The module's hints on setting up its sheet by hand; the builder does that. */
const SETUP = /sheet's settings|roll ?tables?\b|inline rolls?|embedded effects?|attack roll's formula|roll to the power's|power's attack roll|critical range modifier|critical hit range modifier|shift-click|custom resource|character flag|related flag/i;
const isSetup = n => ["P", "EM", "I"].includes(n.tagName) && /^\s*\([\s\S]*\)?\s*$/.test(n.textContent) && n.textContent.trim().startsWith("(") && SETUP.test(n.textContent.replace(/\u2019/g, "'"));
const KEEP = { P: "p", UL: "ul", OL: "ol", LI: "li", STRONG: "b", B: "b", EM: "em", I: "em", BR: "br", S: "s", TABLE: "table", TBODY: "tbody", TR: "tr", TD: "td", TH: "th", H1: "h4", H2: "h4", H3: "h4", H4: "h4" };
/** The entry's HTML with only plain tags left (no attributes, no images, no links) and its rolls read. */
export function clean(html, data) {
  const t = document.createElement("template");
  t.innerHTML = String(html ?? "");
  const walk = n => {
    if (n.nodeType === 3) return words(n.textContent, data);
    if (n.nodeType !== 1 || n.matches("section.secret, script, style") || isSetup(n)) return "";
    const tag = KEEP[n.tagName];
    if (tag === "br") return "<br>";
    const inner = [...n.childNodes].map(walk).join("");
    return tag ? (inner.trim() ? `<${tag}>${inner}</${tag}>` : "") : inner;
  };
  t.content.normalize();
  // A roll split over tags would not be read: join the text of paragraphs that have an unclosed one.
  for (const p of t.content.querySelectorAll("p, li, td")) {
    if ([...p.childNodes].some(c => c.nodeType === 3 && (c.textContent.match(/\[\[/g)?.length ?? 0) !== (c.textContent.match(/\]\]/g)?.length ?? 0))) p.textContent = p.textContent;
  }
  return [...t.content.childNodes].map(walk).join("").trim();
}
/** One line: paragraphs run together. */
export const inline = html => html.replace(/^<p>|<\/p>$/g, "").replace(/<\/p>\s*<p>/g, "<br>");

const LINES = [
  "trigger", "always", "attack", "hit", "hitEven", "hitOdd", "crit", "miss", "missEven", "missOdd", "castBroadEffect", "castPower",
  "sustainedEffect", "finalVerse", "spellChain", "breathWeapon"
];
const USE = { "at-will": "atwill", "once-per-battle": "battle", daily: "arc", "daily-desperate": "arc", recharge: "recharge", "recharge-desperate": "recharge", cyclic: "cyclic" };

/** The name without the pack's sorting prefix ("Fighter Class: Extra Tough" → "Extra Tough"). */
export function shortName(name) {
  return String(name ?? "")
    .replace(/^(?:Barbarian|Bard|Cleric|Fighter|Paladin|Ranger|Rogue|Sorcerer|Wizard) (?:Class|Feat): /, "")
    .replace(/^Domain: /, "").replace(/ \((?:Kin Power|\w+ Feat|Feat Spell)\)$/, "").replace(/ \([^)]*Overspill Effect\)$/, "")
    .replace(/^\((Cantrip|Utility)\) /, "").replace(/^Familiar: /, "").trim();
}

/**
 * An entry for the window: { name, use, u (its usage class), html (its whole text), feats: [{key, html}] }.
 * `entry` as in R.itemsOf; formulas show this hero's numbers.
 */
export function describe(id, s, entry = {}) {
  const src = lib(id);
  if (!src) return { name: L("Missing"), use: "", u: "", html: "", feats: [], missing: true };
  const data = R.rollDataOf(s);
  const it = tune(src, { item: id, parent: null, ...entry }, s), y = it.system;
  const val = k => y[k]?.value;
  const parts = [];
  for (const k of LINES) {
    const t = val(k);
    if (!t || t === "\u2014") continue;
    parts.push(`<p><b class="f">${esc(L(`Field.${k}`))}</b> ${inline(clean(t, data))}</p>`);
    if (k === "attack" && val("critMod")) parts.push(`<p><b class="f">${esc(L("Field.critMod"))}</b> ${inline(clean(val("critMod"), data))}</p>`);
  }
  if (val("effect")) parts.push(block(clean(val("effect"), data)));
  if (val("special")) parts.push(block(clean(val("special"), data), L("Field.special")));
  if (!parts.length && val("description")) parts.push(block(clean(val("description"), data)));
  const usage = val("powerUsage") ?? "";
  const q = Number(val("quantity"));
  const use = [
    usage && usage !== "other" ? (q > 1 && usage === "once-per-battle" ? L("Use.battleN", { n: q }) : q > 1 && usage === "daily" ? L("Use.arcN", { n: q }) : L(`Use.${USE[usage] ?? "other"}`, { n: val("recharge") || 16 })) : "",
    val("actionType") ? L(`Action.${val("actionType")}`) : ""
  ].filter(Boolean).map(esc).concat([val("range"), val("target")].map(x => inline(clean(x, data))).filter(Boolean)).join(" \u00b7 ");
  const feats = Object.entries(y.feats ?? {})
    .filter(([k, f]) => (R.featKeys(id).includes(k)) && f.description?.value)
    .map(([key, f]) => ({ key, html: inline(clean(f.description.value, data)) }));
  return { name: shortName(it.name), full: it.name, use, u: USE[usage] ?? "", html: parts.join(""), feats };
}
const block = (html, label = "") => {
  const b = label ? `<b class="f">${esc(label)}</b> ` : "";
  return /^<(p|ul|ol|table|h4)/.test(html) ? (b ? html.replace(/^<p>/, `<p>${b}`) : html) : `<p>${b}${html}</p>`;
};

/** The class's basic attack: { attack: "+5", dmg: "1d8+4", miss }, or null when the module isn't there. */
export function basicAttack(s, kind) {
  const c = R.classOf(s);
  const src = c?.always.map(lib).find(x => x && new RegExp(`Basic ${kind} Attack`, "i").test(x.name));
  if (!src) return null;
  const y = tune(src, { item: src._id, parent: null }, s).system, data = R.rollDataOf(s);
  const f = t => /\[\[([\s\S]*?)\]\]/.exec(t ?? "")?.[1];
  const { bonus } = condense(f(y.attack.value), data, { dropD20: true });
  return { bonus: bonus + (data.atk.mod ?? 0), attack: signed(bonus + (data.atk.mod ?? 0)), dmg: condense(f(y.hit.value), data).replace(/-/g, "\u2212"), miss: f(y.miss?.value) ? condense(f(y.miss.value), data) : "" };
}
