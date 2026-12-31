import { MODULE_ID, TEMPLATE_PATH, error, localize } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
import { is2e, deathShare } from "./card.js";
import { rallyState, rallyActor } from "./rally.js";
import { hasArt, classArt, iconBanner, iconSymbol, cog, star, heart, shield } from "./look.js";

/**
 * 13th Age: Character Sheet (PLAN §33.16 and §36).
 *
 * Our own AppV2 sheet for `character` actors, in the look of the hero builder (look.js, archmage-gold.css): on the
 * left the hero's picture with the numbers needed every round (HP, recoveries, defenses, initiative, abilities,
 * escalation die, conditions), in the middle a page (Combat · Features · Icons & Backgrounds · Gear · Notes), on the
 * right the tabs, icons and advances. Users pick it per actor in the sheet configuration; it is never the default.
 *
 * - It reads the system's data paths (docs/design/13th-age/archmage-data.md §1–2). Derived numbers (defenses,
 *   max HP when automatic, recovery formula, initiative, ability mods) are shown, never written; inputs show
 *   the stored (`_source`) values, so an Active Effect's change is never saved back into the base.
 * - Rolls and actions call the system: `item.roll()`, `item.recharge()`, `actor.rollSave()`,
 *   `rollRecoveryDialog`, `rollDisengage`, `rollAbility`, and the system sheet's own helpers borrowed with
 *   `.call` (rests, initiative, icon rolls, command points, rerolls, create / delete, the power importer).
 *   Methods that read the click's modifier keys are called synchronously inside the click handler.
 * - Power rows are generated from the stored fields (action · attack vs defense · damage dice and type · use
 *   marks); a click on the name opens the full card, every stored field in the system's order
 *   (`power-fields.mjs`) under our generic labels. Text over two lines fades; a click opens or closes it.
 * - Limited permission: picture, name, One Unique Thing and biography only.
 */

const SYSTEM = "/systems/archmage/module";
const L = (key, data) => localize(`LUCD20.Archmage.Sheet.${key}`, data);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const signed = n => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);
const sysL = key => (key ? game.i18n.localize(key) : "");
const FLAG_PIN = "pinned";

/* -------------------------------------------- */
/*  The system's helpers (imported when present) */
/* -------------------------------------------- */

const FALLBACK_FIELDS = [
  ["trigger"], ["sustainOn"], ["target"], ["always"], ["attack"], ["hit"], ["hitEven"], ["hitOdd"], ["crit"], ["miss"],
  ["missEven"], ["missOdd"], ["resources"], ["castBroadEffect"], ["castPower"], ["sustainedEffect"], ["finalVerse"],
  ["special"], ["effect"], ["spellLevel2", 2, true], ["spellLevel3", 3], ["spellLevel4", 4, true], ["spellLevel5", 5],
  ["spellLevel6", 6, true], ["spellLevel7", 7], ["spellLevel8", 8, true], ["spellLevel9", 9], ["spellLevel10", 10, true],
  ["spellLevel11", 11, true], ["spellChain"], ["breathWeapon"], ["recharge"]
];
const sysMods = { fields: null, helpers: null };
async function loadSystemHelpers() {
  if (!sysMods.fields) sysMods.fields = await import(`${SYSTEM}/item/power-fields.mjs`).catch(() => ({}));
  if (!sysMods.helpers) sysMods.helpers = await import(`${SYSTEM}/item/_item-sheet-helpers.mjs`).catch(() => ({}));
}
/** The power's text fields in display order (the system's list when it can be imported). */
function fieldKeys() {
  if (sysMods.fields?.powerFieldKeys) return sysMods.fields.powerFieldKeys();
  return FALLBACK_FIELDS.filter(f => is2e() || !f[2]).map(f => f[0]);
}
const spellLevelOf = key => Number(/^spellLevel(\d+)$/.exec(key)?.[1]) || 0;
/** Whether a field shows (only spell-level rows are ever hidden), as the system's `isPowerFieldVisible`. */
function fieldVisible(item, key, actor) {
  if (sysMods.fields?.isPowerFieldVisible) return sysMods.fields.isPowerFieldVisible(item, key, actor);
  const lvl = spellLevelOf(key);
  if (!lvl) return true;
  const over = actor?.flags?.archmage?.overridePowerLevel ?? false;
  const pl = Number(item.system.powerLevel?.value ?? 1);
  const level = over ? Math.max(Number(actor?.system?.attributes?.level?.value ?? 1), pl) : pl;
  if (item.system[key]?.hide && level !== lvl) {
    if (lvl > level || lvl < level - 1) return false;
    return !item.system[`spellLevel${lvl + 1}`]?.value;
  }
  return level >= lvl;
}

/* -------------------------------------------- */
/*  Formulas: [[inline rolls]] shown as numbers  */
/* -------------------------------------------- */

function safeEval(expr) {
  if (!/^[\d+\-*/().\s]+$/.test(expr)) return null;
  try {
    const v = globalThis.Roll?.safeEval ? Roll.safeEval(expr) : Function(`"use strict";return (${expr});`)();
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}
/** The same for a term with functions or a keep-one pool of numbers: "max(3,2)", "{3,2}kh"; null when it can't be read. */
function evalTerm(term) {
  const plain = safeEval(term);
  if (plain !== null) return plain;
  const expr = term.replace(/\{([^{}]*)\}k(h|l)?1?(?!\d)/g, (_, list, k) => `${k === "l" ? "min" : "max"}(${list})`);
  if (!/^[\d+\-*/().,\s]+$/.test(expr.replace(/\b(?:max|min|floor|ceil|round|abs)\(/g, "("))) return null;
  try {
    const v = Function(`"use strict";const { max, min, floor, ceil, round, abs } = Math;return (${expr});`)();
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}
function replaceData(formula, rollData) {
  try {
    if (globalThis.Roll?.replaceFormulaData) return Roll.replaceFormulaData(formula, rollData ?? {}, { missing: "0" });
  } catch { /* below */ }
  return formula.replace(/@([\w.]+)/g, (_, p) => {
    const v = p.split(".").reduce((o, k) => o?.[k], rollData ?? {});
    return v === undefined || v === null || typeof v === "object" ? "0" : String(v);
  });
}
/** Splits a formula at its top-level + and − signs: [["+", "2d8"], ["-", "1"]]. */
function splitTerms(f) {
  const out = [];
  let depth = 0, cur = "", sign = "+";
  for (const ch of f) {
    if (ch === "(" || ch === "{") depth++;
    if (ch === ")" || ch === "}") depth--;
    if (depth === 0 && (ch === "+" || ch === "-") && cur.trim()) { out.push([sign, cur]); cur = ""; sign = ch; continue; }
    if (depth === 0 && (ch === "+" || ch === "-") && !cur.trim()) { sign = sign === ch ? "+" : "-"; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push([sign, cur]);
  return out;
}
/**
 * A formula with the actor's numbers put in and the constants added up: "@wpn.m.dice+@str.dmg" → "5d10+10".
 * `dropD20` leaves the d20 out: the bonus and any other dice ("+1d4") of an attack line.
 */
export function condense(formula, rollData, { dropD20 = false } = {}) {
  let f = replaceData(String(formula ?? ""), rollData).replace(/\s+/g, "");
  f = f.replace(/\(([\d+\-*/.]+)\)(?=d)/g, (m, x) => String(safeEval(x) ?? m));
  f = f.replace(/d\(([\d+\-*/.]+)\)/g, (m, x) => `d${safeEval(x) ?? x}`);
  if (dropD20) f = f.replace(/\[[^\]]*\]/g, ""); // flavour text
  let sum = 0;
  const dice = [];
  let hadD20 = false;
  for (const [sign, term] of splitTerms(f)) {
    const v = evalTerm(term);
    if (v !== null) { sum += sign === "-" ? -v : v; continue; }
    if (dropD20 && /^\d*d20(?!\d)/i.test(term)) { hadD20 = true; continue; }
    if (/^0d\d+$/i.test(term)) continue;
    dice.push(`${dropD20 || dice.length || sign === "-" ? sign : ""}${term}`);
  }
  if (dropD20) return { bonus: Math.round(sum), hadD20, extra: dice.join("") };
  sum = Math.round(sum * 100) / 100;
  if (!dice.length) return String(sum);
  return dice.join("") + (sum ? (sum > 0 ? `+${sum}` : `${sum}`) : "");
}

const ROLL_RE = /\[\[(\/r(?:oll)?\s+)?([^\]]+?)\]\]/g;
const DMG_RE = /(?:\[\[(?:\/r(?:oll)?\s+)?([^\]]+?)\]\]|(\d+)(?= ongoing))( ongoing)?(?: (acid|cold|fire|force|holy|lightning|negative energy|necrotic|poison|psychic|thunder))? damage/gi;
/** A linked document's name; "" when Foundry can't tell at once (inside a compendium). */
function nameOf(uuid) {
  try {
    return fromUuidSync(uuid)?.name ?? "";
  } catch {
    return "";
  }
}
/** A field as plain words: no GM secrets (unless the viewer owns the actor), entities read, "@UUID[…]{Dazed}" → "Dazed". */
function plainText(html, secrets) {
  const template = document.createElement("template");
  template.innerHTML = String(html ?? "").replace(/</g, " <"); // rows would run together
  if (!secrets) for (const el of template.content.querySelectorAll("section.secret")) el.remove();
  return (template.content.textContent ?? "")
    .replace(/@(\w+)\[([^\]]*)\](?:\{([^}]*)\})?/g, (_, kind, id, label) => label ?? (kind === "UUID" ? nameOf(id) : ""))
    .replace(/\s+/g, " ").trim();
}

/** The attack line of a power: the first d20 roll's bonus (with the actor's attack mod) and the defense. */
function attackParts(text, rollData) {
  const m = /\[\[(?:\/r(?:oll)?\s+)?([^\]]*d20[^\]]*)\]\]/i.exec(text ?? "");
  if (!m) return null;
  const { bonus, extra } = condense(m[1], rollData, { dropD20: true });
  const total = bonus + num(rollData?.atk?.mod);
  const def = /vs\.?\s*(AC|PD|MD)/i.exec(text)?.[1]?.toUpperCase() ?? "";
  return { shown: `${signed(total)}${extra}`, def, match: m[0] };
}

/* -------------------------------------------- */
/*  Shapes (from the official sheet, drawn by us) */
/* -------------------------------------------- */

const SVG = {
  battle: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="8" cy="8" r="7"/><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>`,
  arc: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.7-4"/><path d="M12.6 1.3v3.2H9.4"/></svg>`,
  d20: `<svg viewBox="0 0 30 30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path class="bk" d="M15 2.5 26 8.700v12.600L15 27.500 4 21.300V8.700Z"/><path d="M15 8 21.500 19h-13ZM15 2.500V8M4 8.700 15 8l11 .7M4 21.300 8.500 19 4 8.700M26 21.300 21.500 19 26 8.700M15 27.500 8.500 19h13Z"/></svg>`,
  pin: `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M10.5 1.5l4 4-2 1-2.5 2.5.5 3.5-1.5 1.5-3-3L2 15l-1-1 4-4-3-3L3.5 5.5 7 6l2.5-2.5z"/></svg>`,
  skull: on => `<svg class="l13a-skull${on ? " on" : ""}" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 1.5C5 1.5 2.5 4.2 2.5 7.6c0 2.1 1 3.6 2.3 4.4V15h8.4v-3c1.3-.8 2.3-2.3 2.3-4.4C15.5 4.2 13 1.5 9 1.5z" fill="${on ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.3"/><circle cx="6.4" cy="8" r="1.6" fill="${on ? "var(--card)" : "currentColor"}"/><circle cx="11.6" cy="8" r="1.6" fill="${on ? "var(--card)" : "currentColor"}"/></svg>`
};

/* -------------------------------------------- */
/*  Usage                                        */
/* -------------------------------------------- */

/** The hero's class among the nine with a painting, from the class name on the sheet; the first one wins. */
const CLASS_IDS = ["barbarian", "bard", "cleric", "fighter", "paladin", "ranger", "rogue", "sorcerer", "wizard"];
const classIdOf = name => CLASS_IDS.map(id => [String(name ?? "").toLowerCase().indexOf(id), id]).filter(([at]) => at >= 0).sort((a, b) => a[0] - b[0])[0]?.[1] ?? "";
/** The icons that the owner's book has a banner for; an icon with another name is shown without a picture. */
const ICON_IDS = new Set(["archmage", "crusader", "diabolist", "dwarf-king", "elf-queen", "emperor", "great-gold-wyrm", "high-druid", "lich-king", "orc-lord", "priestess", "prince-of-shadows", "the-three"]);
function iconIdOf(name) {
  const id = String(name ?? "").trim().toLowerCase().replace(/[^a-z]+/g, "-").replace(/^the-(?!three)|-$/g, "");
  return ICON_IDS.has(id) ? id : id === "three" ? "the-three" : "";
}
/** A picture that says nothing about the hero: Foundry's and the system's stand-ins. */
const isStandIn = img => !img || /(^|\/)(icons\/svg|systems\/archmage)\//.test(img);

const USAGE_CLASS = { "at-will": "atwill", "once-per-battle": "battle", daily: "arc", "daily-desperate": "arc", recharge: "recharge", "recharge-desperate": "recharge", cyclic: "cyclic" };
const usageLabel = u => (u ? sysL(CONFIG.ARCHMAGE?.powerUsages?.[u] ?? "") : "");
const FILTERS = { atwill: ["at-will", "cyclic"], battle: ["once-per-battle", "cyclic"], arc: ["daily", "daily-desperate"], recharge: ["recharge", "recharge-desperate"] };

/** Use marks: a filled pip per use left, a spent mark (what brings it back) per use spent. */
function pipsHTML(left, max, glyph, pool) {
  if (max > 10) return `<span class="l13a-sm"><b>${left}</b>/${max}</span>`;
  let out = "";
  for (let i = 0; i < max; i++) {
    out += i < left
      ? `<button type="button" class="l13a-upip on" data-action="spendUse" data-pool="${pool}" data-tooltip="${esc(L("Spend"))}" aria-label="${esc(L("Spend"))}"></button>`
      : `<button type="button" class="l13a-spentg" data-action="restoreUse" data-pool="${pool}" data-tooltip="${esc(L("Restore"))}" aria-label="${esc(L("Restore"))}"></button>`;
  }
  return out;
}
function marksHTML(item, maxes, ed, canAct) {
  const s = item.system;
  const u = s.powerUsage?.value ?? "";
  const qty = s.quantity?.value;
  const max = Math.max(num(maxes.primary), num(qty));
  let out = "";
  if (u === "cyclic") {
    if (ed > 0 && ed % 2 === 0) out += `<span class="l13a-free">${esc(L("FreeNow"))}</span>`;
    if (qty !== null && qty !== undefined && max) out += pipsHTML(num(qty), max, SVG.battle, "primary").replaceAll("l13a-upip", "l13a-upip cyc");
  } else if (u.startsWith("recharge")) {
    const target = num(s.recharge?.value) || 16;
    if (qty === null || qty === undefined || num(qty) > 0) {
      if (qty !== null && qty !== undefined) out += pipsHTML(num(qty), Math.max(1, max), "", "primary");
    } else out += `<button type="button" class="l13a-roll" data-action="recharge" data-tooltip="${esc(L("RollRecharge"))}">${esc(L("RechargeN", { n: target }))}</button>`;
  } else if (u && u !== "at-will" && qty !== null && qty !== undefined) {
    if (u.endsWith("desperate")) out += `<span class="l13a-sm">${esc(L("Desperate"))}</span>`;
    out += pipsHTML(num(qty), Math.max(1, max), u === "once-per-battle" ? SVG.battle : SVG.arc, "primary");
  }
  const q2 = s.quantitySecondary?.value;
  if (q2 !== null && q2 !== undefined && s.powerUsageSecondary?.value) {
    const u2 = s.powerUsageSecondary.value;
    out += `<span class="l13a-vsep"></span>` + pipsHTML(num(q2), Math.max(1, num(maxes.secondary), num(q2)), u2 === "once-per-battle" ? SVG.battle : SVG.arc, "secondary");
  }
  if (!canAct) out = out.replace(/<button type="button" class="([^"]+)" data-action="[^"]+"/g, '<span class="$1"').replace(/<\/button>/g, "</span>");
  return out ? `<span class="l13a-up2">${out}</span>` : "";
}
function isSpent(item) {
  const s = item.system;
  const u = s.powerUsage?.value ?? "";
  if (!u || u === "at-will" || u === "cyclic") return false;
  const q = s.quantity?.value, q2 = s.quantitySecondary?.value;
  if (q === null || q === undefined) return false;
  return num(q) <= 0 && !(num(q2) > 0);
}

/* -------------------------------------------- */
/*  The sheet class (built when first needed)    */
/* -------------------------------------------- */

let SheetClass = null;
const LOOK_ACTIONS = new Set(["showTab", "toggleCard", "toggleGroup", "toggleFx", "filter"]);
const OPEN_BY_DEFAULT_CLOSED = new Set(["feature"]);

function sheetClass() {
  if (SheetClass) return SheetClass;
  const { HandlebarsApplicationMixin } = foundry.applications.api;
  const { ActorSheetV2 } = foundry.applications.sheets;

  class LucD20ArchmageCharacterSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
    _tab = "combat";
    _edit = false;
    _filter = "all";
    _open = new Set();       // power cards shown expanded
    _openFx = new Set();     // long fields opened ("<itemId>.<field>")
    _shut = new Set();       // cards shut on the Features page, where they are open to begin with
    _closed = null;          // power groups folded (null: the defaults)

    static DEFAULT_OPTIONS = {
      classes: ["lucd20-13a-sheet"],
      position: { width: 1060, height: 820 },
      window: { resizable: true },
      form: { submitOnChange: true },
      actions: {
        showTab: LucD20ArchmageCharacterSheet.#onTab,
        toggleEdit: LucD20ArchmageCharacterSheet.#onToggleEdit,
        editPortrait: LucD20ArchmageCharacterSheet.#onEditPortrait,
        toggleCard: LucD20ArchmageCharacterSheet.#onToggleCard,
        toggleGroup: LucD20ArchmageCharacterSheet.#onToggleGroup,
        filter: LucD20ArchmageCharacterSheet.#onFilter,
        toggleFx: LucD20ArchmageCharacterSheet.#onToggleFx,
        rollItem: LucD20ArchmageCharacterSheet.#onRollItem,
        recharge: LucD20ArchmageCharacterSheet.#onRecharge,
        spendUse: LucD20ArchmageCharacterSheet.#onSpendUse,
        restoreUse: LucD20ArchmageCharacterSheet.#onRestoreUse,
        featUse: LucD20ArchmageCharacterSheet.#onFeatUse,
        rollFeat: LucD20ArchmageCharacterSheet.#onRollFeat,
        toggleFeat: LucD20ArchmageCharacterSheet.#onToggleFeat,
        togglePin: LucD20ArchmageCharacterSheet.#onTogglePin,
        itemEdit: LucD20ArchmageCharacterSheet.#onItemEdit,
        itemDelete: LucD20ArchmageCharacterSheet.#onItemDelete,
        itemCreate: LucD20ArchmageCharacterSheet.#onItemCreate,
        toggleActive: LucD20ArchmageCharacterSheet.#onToggleActive,
        importPowers: LucD20ArchmageCharacterSheet.#onImportPowers,
        recovery: LucD20ArchmageCharacterSheet.#onRecovery,
        recPip: LucD20ArchmageCharacterSheet.#onRecPip,
        rally: LucD20ArchmageCharacterSheet.#onRally,
        save: LucD20ArchmageCharacterSheet.#onSave,
        deathSave: LucD20ArchmageCharacterSheet.#onDeathSave,
        skull: LucD20ArchmageCharacterSheet.#onSkull,
        disengage: LucD20ArchmageCharacterSheet.#onDisengage,
        initiative: LucD20ArchmageCharacterSheet.#onInitiative,
        ability: LucD20ArchmageCharacterSheet.#onAbility,
        background: LucD20ArchmageCharacterSheet.#onBackground,
        iconRoll: LucD20ArchmageCharacterSheet.#onIconRoll,
        iconDie: LucD20ArchmageCharacterSheet.#onIconDie,
        rest: LucD20ArchmageCharacterSheet.#onRest,
        turnAction: LucD20ArchmageCharacterSheet.#onTurnAction,
        resToggle: LucD20ArchmageCharacterSheet.#onResToggle,
        resStep: LucD20ArchmageCharacterSheet.#onResStep,
        command: LucD20ArchmageCharacterSheet.#onCommand,
        reroll: LucD20ArchmageCharacterSheet.#onReroll,
        effect: LucD20ArchmageCharacterSheet.#onEffect
      }
    };

    static PARTS = { sheet: { template: `${TEMPLATE_PATH}/archmage/sheet.hbs`, scrollable: [".l13a-rail", ".l13a-scroll"] } };

    constructor(options = {}) {
      // On a small screen the window starts smaller.
      const position = { width: Math.min(1060, Math.max(640, window.innerWidth - 40)), height: Math.min(820, Math.max(420, window.innerHeight - 40)), ...options.position };
      super({ ...options, position });
    }

    get title() {
      return this.document?.name ?? super.title;
    }

    /* A redraw replaces every field: while one is being typed in, or a text editor is open, it waits.          */
    /* (Taking a half-typed field off the page makes the browser report it as changed, and "3" of "35" is saved.) */
    _typing = null;          // the field with typed text that is not saved yet
    _savedEditor = null;     // the text editor whose text was just saved (its own redraw may go ahead)
    _waiting = null;         // timer of the redraw put off

    /** Our own buttons redraw at once: a click outside a field has already saved it. */
    _redraw() {
      this._typing = null;
      this._now = true;
      return this.render();
    }

    get _busy() {
      if (!this.element) return false;
      if (this._typing?.isConnected && this.element.contains(this._typing)) return true;
      return [...this.element.querySelectorAll('.ProseMirror[contenteditable="true"]')]
        .some(view => (view.closest("prose-mirror") ?? view) !== this._savedEditor);
    }

    async render(...args) {
      const now = this._now;
      this._now = false;
      if (now || !this.rendered || !this._busy) {
        clearTimeout(this._waiting);
        this._waiting = null;
        return super.render(...args);
      }
      const force = args[0] === true || args[0]?.force;
      if (force) this.bringToFront?.();
      this.#wait();
      return this;
    }

    #wait() {
      if (this._waiting) return;
      this._waiting = setTimeout(() => {
        this._waiting = null;
        if (!this.rendered || !this.element) return;
        if (this._busy) this.#wait();
        else this.render();
      }, 200);
    }

    #watchTyping() {
      if (this._watched === this.element) return;
      this._watched = this.element;
      const editorOf = target => target?.closest?.("prose-mirror") ?? null;
      this.element.addEventListener("input", event => {
        if (editorOf(event.target)) this._savedEditor = null;
        else if (event.target.matches?.("input:not([type=checkbox], [type=radio]), textarea")) this._typing = event.target;
      }, true);
      const settled = event => {
        const editor = editorOf(event.target);
        if (editor) {
          if (event.type !== "focusout") this._savedEditor = editor;
        } else if (event.target === this._typing) {
          // Switching to another window also sends focusout, with the field still the active one and nothing saved.
          if (event.type !== "focusout" || document.activeElement !== event.target) this._typing = null;
        }
      };
      // An emptied number field would save "nothing" (no HP reads as dying): it goes back; empty temporary HP is 0.
      this.element.addEventListener("change", event => {
        const field = event.target;
        if (field.matches?.("input[type=number][name]") && field.value === "") field.value = field.name.endsWith(".hp.temp") ? "0" : field.defaultValue;
      }, true);
      for (const type of ["change", "save", "focusout"]) this.element.addEventListener(type, settled, true);
    }

    /** Calls one of the system sheet's own methods on this sheet (they use `this.actor` only). */
    _sys(name, ...args) {
      const fn = game.archmage?.ActorArchmageSheetV2?.prototype?.[name];
      if (typeof fn !== "function") {
        ui.notifications?.warn(L("NoSystemMethod", { name }));
        return undefined;
      }
      return fn.call(this, ...args);
    }

    /** Borrowed by `_onIconRoll` (the system's icon dialog calls it on `this`). */
    rollAndDisplayIconDice(keys) {
      return this._sys("rollAndDisplayIconDice", keys);
    }

    get canAct() {
      return !!this.isEditable && !!this.document?.isOwner;
    }

    /* ---------------------------------------- */
    /*  Context                                  */
    /* ---------------------------------------- */

    async _prepareContext(options) {
      const base = (await super._prepareContext?.(options)) ?? {};
      await loadSystemHelpers();
      const actor = this.actor;
      const sys = actor.system ?? {};
      const src = actor._source?.system ?? sys;
      const editable = !!this.isEditable;
      const edit = editable && this._edit;
      const canAct = this.canAct;
      const limited = !!actor.limited && !actor.testUserPermission?.(game.user, "OBSERVER");
      const ctx = { ...base, actor, editable, edit, canAct, limited, is2e: is2e(), L: this.#labels() };
      const enrich = text => this.#enrich(text, actor);
      const rollData = (() => { try { return actor.getRollData(); } catch { return {}; } })();
      this._rollData = rollData; // before any text is enriched

      ctx.header = {
        name: actor.name,
        img: actor.img,
        kin: sys.details?.race?.value ?? "",
        cls: sys.details?.class?.value ?? "",
        level: sys.attributes?.level?.value ?? 1,
        out: actor.getFlag?.("archmage", "hideOneUniqueThing") ? "" : await enrich(sys.details?.out?.value ?? ""),
        // The fields show what is stored, not what effects make of it: Edit mode saves them all.
        src: {
          name: actor._source?.name ?? actor.name,
          kin: src.details?.race?.value ?? "",
          cls: src.details?.class?.value ?? "",
          level: src.attributes?.level?.value ?? 1
        },
        outSrc: src.details?.out?.value ?? "",
        star: star(sys.attributes?.level?.value ?? 1),
        starEmpty: star(""),
        pin: SVG.pin,
        fig: { img: isStandIn(actor.img) ? "" : actor.img, art: hasArt() ? classArt(classIdOf(sys.details?.class?.value), { ratio: 1.6, cy: .27, zoom: .66 }) : "" }
      };
      const incr = Object.entries(sys.incrementals ?? {}).filter(([, v]) => v === true).length;
      ctx.header.advances = Array.from({ length: Math.max(4, Math.min(incr, 12)) }, (_, i) => ({ on: i < incr }));
      ctx.header.sub = [ctx.header.kin, ctx.header.cls].filter(Boolean).join(" ");
      ctx.bio = await enrich(sys.details?.biography?.value ?? "");
      ctx.bioSrc = src.details?.biography?.value ?? "";
      if (limited) return ctx;

      const ed = num(sys.attributes?.escalation?.value);
      ctx.rail = this.#rail(actor, sys, src, ed, edit, canAct);
      ctx.tabs = ["combat", "features", "iconsBackgrounds", "gear", "notes"].map(id => ({ id, label: L(`Tab.${id}`), active: this._tab === id }));
      ctx.tab = Object.fromEntries(ctx.tabs.map(t => [t.id, t.active]));
      ctx.dark = this._tab === "iconsBackgrounds";

      // Powers
      const powers = actor.items.filter(i => i.type === "power");
      const maxes = new Map();
      for (const item of [...powers, ...actor.items.filter(i => i.type === "equipment")]) {
        maxes.set(item.id, { primary: await this.#maxOf(item, "maxQuantity"), secondary: await this.#maxOf(item, "maxQuantitySecondary") });
      }
      const atkPenalty = this.#effectSum(actor, "system.attributes.attackMod.value");
      const rowFor = async (item, page = "") => this.#powerHTML(item, { rollData, ed, maxes: maxes.get(item.id), atkPenalty, canAct, edit, page });
      const sortBy = actor.flags?.archmage?.sheetDisplay?.powers?.sortBy?.value ?? "custom";
      const sorted = [...powers].sort((a, b) => sortBy === "name" ? a.name.localeCompare(b.name)
        : sortBy === "level" ? num(a.system.powerLevel?.value) - num(b.system.powerLevel?.value) || (a.sort ?? 0) - (b.sort ?? 0)
          : (a.sort ?? 0) - (b.sort ?? 0));
      const pinned = i => {
        const f = i.getFlag?.(MODULE_ID, FLAG_PIN);
        if (f === true || f === false) return f;
        return /basic (melee |ranged )?attack/i.test(i.name) || /basic/i.test(i.system.group?.value ?? "");
      };
      const isFeature = i => ["feature", "talent"].includes(i.system.powerType?.value);
      const usedInCombat = i => !!(i.system.attack?.value || (i.system.powerUsage?.value && i.system.powerUsage.value !== "other" && i.system.powerUsage.value !== "at-will") || i.system.trigger?.value);
      const filt = this._filter;
      const passes = i => filt === "all" || FILTERS[filt]?.includes(i.system.powerUsage?.value);

      // Combat tab
      ctx.combat = { strip: this.#strip(actor, sys, src, canAct), basics: [], groups: [], actions: this.#combatActions(actor, canAct) };
      for (const item of sorted.filter(pinned)) ctx.combat.basics.push(await rowFor(item));
      const groupBy = actor.flags?.archmage?.sheetDisplay?.powers?.groupBy?.value ?? "powerType";
      const groupKey = i => (groupBy === "group" ? (i.system.group?.value || "other") : (i.system[groupBy]?.value || "other"));
      const enumFor = { powerType: "powerTypes", powerUsage: "powerUsages", actionType: "actionTypes", powerSource: "powerSources" }[groupBy];
      // Talents and features after the powers and spells (mockup); other groupings in the system's order.
      const order = groupBy === "powerType" ? ["power", "flexible", "maneuver", "spell", "other", "talent", "feature"]
        : enumFor ? Object.keys(CONFIG.ARCHMAGE?.[enumFor] ?? {}) : [];
      const combatPowers = sorted.filter(i => !pinned(i) && !(i.system.powerType?.value === "feature") && (!isFeature(i) || usedInCombat(i)));
      const keys = [...new Set(combatPowers.map(groupKey))].sort((a, b) => {
        const ia = order.indexOf(a), ib = order.indexOf(b);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || String(a).localeCompare(String(b));
      });
      if (!this._closed) this._closed = new Set(keys.filter(k => groupBy === "powerType" && OPEN_BY_DEFAULT_CLOSED.has(k)));
      let first = true;
      for (const key of keys) {
        const items = combatPowers.filter(i => groupKey(i) === key && passes(i));
        const open = !this._closed.has(key);
        const label = groupBy === "powerType" && game.i18n.has(`LUCD20.Archmage.Sheet.Group.${key}`) ? L(`Group.${key}`)
          : groupBy === "group" ? key : (enumFor && CONFIG.ARCHMAGE?.[enumFor]?.[key] ? sysL(CONFIG.ARCHMAGE[enumFor][key]) : key);
        const rows = open ? await Promise.all(items.map(i => rowFor(i))) : [];
        ctx.combat.groups.push({ key, label, open, rows, filters: first ? this.#filters() : null, count: items.length,
          create: { itemType: "power", groupType: groupBy, powerType: key } });
        first = false;
      }
      ctx.combat.hasPowers = powers.length > 0;
      ctx.combat.showImport = edit && !actor.getFlag?.("archmage", "hideImportPowers");

      // Features tab: class features, talents, kin powers; advances; effects
      if (this._tab === "features") {
        const featGroup = async (key, items) => ({ key, label: L(`Group.${key}`), rows: await Promise.all(items.map(i => rowFor(i, "features"))), create: { itemType: "power", groupType: "powerType", powerType: key === "race" ? "power" : key } });
        ctx.features = {
          groups: [
            await featGroup("feature", sorted.filter(i => i.system.powerType?.value === "feature")),
            await featGroup("talent", sorted.filter(i => i.system.powerType?.value === "talent")),
            await featGroup("race", sorted.filter(i => i.system.powerSource?.value === "race" && !isFeature(i)))
          ],
          advances: this.#advances(sys, src),
          build: edit ? this.#build(actor, src) : null
        };
      }
      if (this._tab === "iconsBackgrounds") ctx.ib = this.#iconsBackgrounds(sys, src, edit, canAct);
      if (this._tab === "gear") ctx.gear = { ...(await this.#gear(actor, sys, src, maxes, ed, edit, canAct)), effects: this.#effects(actor) };
      return ctx;
    }

    #labels() {
      const keys = ["HitPoints", "TempHint", "Recoveries", "Defenses", "Conditions", "Abilities", "Icons", "Escalation", "Level", "Advances",
        "OneUniqueThing", "Temp", "BasicAttacks", "CombatActions", "Edit", "ImportPowers", "Biography", "Backgrounds",
        "Coins", "Equipment", "Loot", "Effects", "IncrementalAdvances", "Build", "DeathSave", "NoPowers", "Create", "NoConditions",
        "Of", "Hp", "TempShort", "PickPortrait", "RollInit", "EscalationDie", "IconRelationships", "IconDie", "SkillCheck", "EditBtn", "EditDone",
        "Name", "Kin", "Class", "Init", "Bonus", "Active", "Relationship", "Roll", "QuickRest", "FullHeal", "None", "Disabled"];
      return Object.fromEntries(keys.map(k => [k, L(k)]));
    }

    async #enrich(text, actor) {
      if (!text) return "";
      let t = String(text);
      try {
        if (sysMods.helpers?.replaceEffectAndConditionReferences) t = sysMods.helpers.replaceEffectAndConditionReferences(t);
      } catch { /* plain text */ }
      t = t.replace(ROLL_RE, (_, r, f) => `<span class="l13a-cr">${esc(condense(f, this._rollData ?? {}))}</span>`);
      try {
        const TE = foundry.applications?.ux?.TextEditor?.implementation;
        if (TE?.enrichHTML) t = await TE.enrichHTML(t, { secrets: actor.isOwner, rollData: this._rollData, relativeTo: actor });
      } catch (err) {
        error("Could not enrich sheet text.", err);
      }
      return t;
    }

    async #maxOf(item, key) {
      const raw = item.system?.[key]?.value;
      if (raw === null || raw === undefined || raw === "") return 0;
      if (/^\s*\d+\s*$/.test(String(raw))) return Number(raw);
      try {
        if (item.resolveMaxQuantity) return num(await item.resolveMaxQuantity(key));
      } catch { /* below */ }
      return num(condense(String(raw).replace(/\[\[|\]\]/g, ""), this._rollData ?? {}));
    }

    /** Sum of the active effects' ADD changes to a path (the ▲ / ▼ marks). */
    #effectSum(actor, path) {
      let total = 0;
      const names = [];
      const effects = actor.appliedEffects ?? actor.effects?.filter?.(e => e.active !== false && !e.disabled) ?? [];
      for (const e of effects) {
        for (const c of e.changes ?? []) {
          if (c.key !== path || (c.type !== "add" && Number(c.mode) !== 2)) continue;
          const v = Number(c.value);
          if (!Number.isFinite(v) || !v) continue;
          total += v;
          names.push(`${e.name} ${signed(v)}`);
        }
      }
      return { total, names };
    }

    /* ---------------------------------------- */
    /*  The rail                                 */
    /* ---------------------------------------- */

    #rail(actor, sys, src, ed, edit, canAct) {
      const at = sys.attributes ?? {};
      const hp = num(at.hp?.value), max = Math.max(1, num(at.hp?.max)), temp = num(at.hp?.temp);
      const half = Math.floor(max / 2);
      const deadAt = Math.floor(max * deathShare(actor));
      const dying = hp <= 0;
      const staggered = !dying && hp <= half;
      const deathFails = at.saves?.deathFails ?? {};
      const fails = num(deathFails.value), failMax = num(deathFails.max) || (is2e() ? 5 : 4);
      const rail = {
        heart: heart(""),
        hp: {
          value: hp, max, temp, half, srcValue: src.attributes?.hp?.value ?? hp, srcTemp: src.attributes?.hp?.temp ?? temp,
          maxEditable: !at.hp?.automatic, srcMax: src.attributes?.hp?.max ?? max,
          fill: dying ? `right:0;left:auto;width:${Math.min(100, deadAt ? 100 * -hp / deadAt : 100)}%` : `width:${Math.max(0, Math.min(100, 100 * hp / max))}%`,
          fillCls: dying ? "dying" : staggered ? "stag" : "",
          tempW: temp ? `width:${Math.min(100, 100 * temp / max)}%` : "",
          stateLabel: dying ? L("Dying") : staggered ? L("Staggered") : "",
          staggeredAt: L("StaggeredAt", { n: half }),
          deadAt: L("DeadAt", { n: `−${deadAt}` }),
          dying, staggered
        },
        skulls: (dying || fails > 0) ? { list: Array.from({ length: failMax }, (_, i) => ({ n: i + 1, svg: SVG.skull(i < fails) })), dying } : null,
        rec: (() => {
          const r = at.recoveries ?? {};
          const v = num(r.value), m = num(r.max);
          return { value: v, max: m, srcValue: src.attributes?.recoveries?.value ?? v, about: r.avg ? L("EachAbout", { n: r.avg }) : "", roll: L("RollDice", { dice: r.formula ?? "" }).trim(),
            pips: m && m <= 16 ? Array.from({ length: m }, (_, i) => ({ on: i < v })) : null };
        })(),
        defs: ["pd", "ac", "md"].map(k => {
          const mk = this.#effectSum(actor, `system.attributes.${k}.value`);
          return { key: k, label: sysL(`ARCHMAGE.${k}.key`) !== `ARCHMAGE.${k}.key` ? sysL(`ARCHMAGE.${k}.key`) : k.toUpperCase(),
            value: at[k]?.value ?? 0, svg: shield(at[k]?.value ?? 0, k === "ac" ? "big" : ""), big: k === "ac",
            tip: esc([this.#defTip(actor, sys, k), ...mk.names].join(" · ")),
            mk: mk.total ? { cls: mk.total > 0 ? "up" : "dn", text: `${mk.total > 0 ? "▲" : "▼"}${Math.abs(mk.total)}`} : null };
        }),
        init: cog(signed(num(at.init?.mod))),
        ed: { value: ed, zero: ed === 0, text: ed === 0 ? L("NotInPlay") : L("EdBonus", { n: ed, parity: ed % 2 ? L("Odd") : L("Even") }) },
        conds: this.#conditions(actor, canAct),
        abil: this.#abilities(sys, src, edit),
        icons: Object.entries(sys.icons ?? {}).filter(([, ic]) => ic?.name?.value && ic?.isActive?.value !== false)
          .map(([key, ic]) => this.#icon(key, ic))
      };
      return rail;
    }

    #icon(key, ic) {
      const rel = String(ic.relationship?.value ?? "").toLowerCase();
      const relCls = rel.startsWith("pos") ? "p" : rel.startsWith("neg") ? "n" : "c";
      const results = Array.isArray(ic.results) ? ic.results : [];
      const n = Math.max(num(ic.bonus?.value), results.length);
      return {
        key, name: ic.name.value, symbol: (hasArt() && iconSymbol(iconIdOf(ic.name.value))) || `<span class="l13a-sym0" aria-hidden="true">${esc(String(ic.name.value).replace(/^the\s+/i, "").charAt(0).toUpperCase())}</span>`,
        rollTip: esc(L("RollIcon", { icon: ic.name.value })), rel: relCls, relSign: { p: "+", c: "±", n: "−" }[relCls], bonus: num(ic.bonus?.value),
        relLabel: ic.relationship?.value ?? "",
        dice: Array.from({ length: n }, (_, i) => ({ i, v: num(results[i]), shown: num(results[i]) || "–", cls: num(results[i]) === 6 || (is2e() && num(results[i]) === 5) ? "six" : num(results[i]) === 5 ? "five" : "" }))
      };
    }

    #conditions(actor, canAct) {
      const SAVES = { EasySaveEnds: ["easy", 6], NormalSaveEnds: ["normal", 11], HardSaveEnds: ["hard", 16] };
      const out = [];
      for (const e of actor.effects ?? []) {
        if (e.disabled || e.active === false) continue;
        const f = e.flags?.archmage ?? {};
        const statuses = e.statuses ? [...e.statuses] : [];
        if (statuses.includes("staggered") && !f.duration) continue;   // shown by the HP bar
        if (!(e.isTemporary || statuses.length || f.ongoingDamage || f.duration)) continue;
        const dmg = num(f.ongoingDamage);
        const name = dmg ? L("Ongoing", { value: dmg, type: f.ongoingDamageType ?? "" }).replace(/\s+/g, " ").trim() : e.name;
        const save = SAVES[f.duration];
        const till = !save && f.duration && CONFIG.ARCHMAGE?.effectDurationTypes?.[f.duration] && !["Unknown", "Infinite"].includes(f.duration)
          ? sysL(CONFIG.ARCHMAGE.effectDurationTypes[f.duration]) : "";
        out.push({ id: e.id, name, save: save ? { kind: save[0], label: L("SaveN", { n: save[1] }), canAct } : null, till });
      }
      return out;
    }

    #abilities(sys, src, edit) {
      const ab = sys.abilities ?? {};
      const one = k => ({
        key: k, label: sysL(`ARCHMAGE.${k}.key`) !== `ARCHMAGE.${k}.key` ? sysL(`ARCHMAGE.${k}.key`) : k.toUpperCase(),
        score: ab[k]?.value ?? 10, srcScore: src.abilities?.[k]?.value ?? ab[k]?.value ?? 10,
        mod: signed(num(ab[k]?.nonKey?.mod ?? ab[k]?.mod)), tip: esc(L("RollAbility"))
      });
      return ["str", "con", "dex", "int", "wis", "cha"].map(one);
    }

    /** What a defense counts: the middle of three abilities (the system's: AC Con/Dex/Wis, PD Str/Con/Dex, MD Int/Wis/Cha). */
    #defTip(actor, sys, k) {
      const own = f => is2e() && !!actor.getFlag?.("archmage", f);
      const of = a => ({ a, mod: num(sys.abilities?.[a]?.nonKey?.mod ?? sys.abilities?.[a]?.mod) });
      // Some talents let another ability stand in for Dexterity: the system counts the better one.
      const dex = ["dex", ...(k !== "md" && own("dexToInt") ? ["int"] : []), ...(k === "ac" && own("dexToCha") ? ["cha"] : [])]
        .map(of).reduce((x, y) => (y.mod > x.mod ? y : x));
      const three = { ac: [of("con"), dex, of("wis")], pd: [of("str"), of("con"), dex], md: [of("int"), of("wis"), of("cha")] }[k];
      const middle = [...three].sort((x, y) => x.mod - y.mod)[1].mod;
      const name = a => (sysL(`ARCHMAGE.${a}.key`) !== `ARCHMAGE.${a}.key` ? sysL(`ARCHMAGE.${a}.key`) : a.toUpperCase());
      return L("DefTip", { def: k.toUpperCase(), three: three.map(x => `${name(x.a)} ${signed(x.mod)}`).join(", "), middle: signed(middle) });
    }

    /* ---------------------------------------- */
    /*  Combat tab                               */
    /* ---------------------------------------- */

    #turnState(actor) {
      const c = game.combat;
      const turnKey = c ? `${c.id}:${c.round}:${c.turn}` : "none";
      const roundKey = c ? `${c.id}:${c.round}` : "none";
      const st = actor.getFlag?.(MODULE_ID, "turn") ?? {};
      return { turnKey, roundKey, used: {
        std: st.turnKey === turnKey && !!st.std, move: st.turnKey === turnKey && !!st.move,
        quick: st.turnKey === turnKey && !!st.quick, int: st.roundKey === roundKey && !!st.int
      } };
    }

    #strip(actor, sys, src, canAct) {
      const t = this.#turnState(actor);
      const acts = ["std", "move", "quick", "int"].map(k => ({ key: k, label: L(`ActFull.${k}`), used: t.used[k], tip: L(`ActTip.${k}`) }));
      const res = [];
      const pc = sys.resources?.perCombat ?? {}, sp = sys.resources?.spendable ?? {};
      const pcs = src.resources?.perCombat ?? pc, sps = src.resources?.spendable ?? sp;
      const sysName = k => (game.i18n.has(`ARCHMAGE.CHARACTER.RESOURCES.${k}`) ? sysL(`ARCHMAGE.CHARACTER.RESOURCES.${k}`) : L(`Res.${k}`));
      if (pc.momentum?.enabled) res.push({ toggle: true, on: !!pcs.momentum?.current, path: "system.resources.perCombat.momentum.current", label: sysName("momentum") });
      if (pc.focus?.enabled) res.push({ toggle: true, on: !!pcs.focus?.current, path: "system.resources.perCombat.focus.current", label: sysName("focus") });
      if (pc.bravado?.enabled && is2e()) res.push({ counter: true, value: num(pcs.bravado?.current), path: "system.resources.perCombat.bravado.current", label: sysName("bravado") });
      if (pc.commandPoints?.enabled) res.push({ counter: true, command: true, value: num(pcs.commandPoints?.current), path: "system.resources.perCombat.commandPoints.current", label: sysName("commandPoints") });
      if (sp.ki?.enabled) res.push(this.#pool(sysName("ki"), "system.resources.spendable.ki", sps.ki));
      if (sp.stoke?.enabled && is2e()) res.push({ counter: true, value: num(sps.stoke?.current), path: "system.resources.spendable.stoke.current", label: sysName("stoke") });
      if (sp.rerolls?.enabled) {
        for (const k of ["AC", "save"]) {
          const r = sp.rerolls[k] ?? {};
          if (num(r.max)) res.push({ reroll: true, kind: k, label: sysName(k === "AC" ? "rerollAc" : "rerollSave"), value: num(r.current), max: num(r.max) });
        }
      }
      for (const [k, v] of Object.entries(sp)) {
        if (!/^custom\d+$/.test(k) || !v?.enabled) continue;
        res.push(this.#pool(v.label || k, `system.resources.spendable.${k}`, sps[k] ?? v));
      }
      for (const r of res) r.canAct = canAct;
      const critMod = num(sys.attributes?.critMod?.atk?.value);
      return { acts, res, crit: L("CritN", { n: critMod > 0 ? `${20 - critMod}+` : "20" }), canAct };
    }

    #pool(label, path, data) {
      const cur = num(data?.current), max = num(data?.max);
      if (max > 0 && max <= 10) return { pool: true, label, path: `${path}.current`, value: cur, max, dots: Array.from({ length: max }, (_, i) => ({ on: i < cur, i })) };
      return { counter: true, label, path: `${path}.current`, value: cur, max: max || null };
    }

    #combatActions(actor, canAct) {
      // One record of rallies: Rally, Combat Assist, Fight in Spirit (rally.js, the combatant's `amRally`).
      // Outside an encounter (or with that feature off) the first rally shows as free.
      const state = rallyState(actor);
      return {
        canAct,
        rally: { label: L("Rally"), act: L("Act.std"), free: state ? state.free : true, save: L("SaveN", { n: 11 }), freeLabel: L("Free"),
          count: state?.count ?? 0, blocked: !!state?.failedThisRound },
        disengage: { label: L("Disengage"), act: L("Act.move"), target: `${num(actor.system.attributes?.disengage) || 11}+` },
        intercept: { label: L("Intercept"), act: L("Act.int") },
        assist: { label: L("Assist"), act: L("Act.std"), bonus: "+2" }
      };
    }

    #filters() {
      return ["all", "atwill", "battle", "arc", "recharge"].map(id => ({
        id, on: this._filter === id,
        label: id === "arc" ? usageLabel("daily") : L(`Filter.${id}`)
      }));
    }

    /** A power: its generated row, or its full card when opened. */
    async #powerHTML(item, o) {
      const s = item.system;
      const u = s.powerUsage?.value ?? "";
      const pinned = item.getFlag?.(MODULE_ID, FLAG_PIN);
      const isBasic = pinned === true || (pinned !== false && (/basic (melee |ranged )?attack/i.test(item.name) || /basic/i.test(s.group?.value ?? "")));
      const ucls = USAGE_CLASS[u] ?? (isBasic ? "basic" : "other");
      const spent = isSpent(item);
      const act = s.actionType?.value ? sysL(CONFIG.ARCHMAGE?.actionTypesShort?.[s.actionType.value] ?? "") : "";
      const marks = marksHTML(item, o.maxes ?? {}, o.ed, o.canAct);
      const roll = o.canAct ? `<button type="button" class="l13a-rbtn" data-action="rollItem" data-tooltip="${esc(L("Roll"))}" aria-label="${esc(L("RollWhat", { what: item.name }))}">${SVG.d20}</button>` : "";
      const tools = o.edit ? `<button type="button" class="l13a-ibtn" data-action="itemEdit" data-tooltip="${esc(L("EditItem"))}"><i class="fa-solid fa-pen"></i></button><button type="button" class="l13a-ibtn" data-action="itemDelete" data-tooltip="${esc(L("DeleteItem"))}"><i class="fa-solid fa-trash"></i></button>` : "";
      const lvl = num(s.powerLevel?.value);
      const draggable = o.canAct ? ` draggable="true"` : "";
      const open = o.page === "features" ? !this._shut.has(item.id) : this._open.has(item.id);
      const badge = `<span class="l13a-at${act ? "" : " none"}">${esc(act)}</span>`;
      const wrap = inner => `<div class="l13a-item${spent ? " spent" : ""}" data-item-id="${item.id}"${draggable}>${inner}</div>`;
      if (!open) {
        const sum = this.#summary(item, o.rollData, o.atkPenalty);
        // The whole row opens the card (its buttons keep their own actions: the innermost data-action wins).
        return wrap(`<div class="l13a-pr l13a-opener u-${ucls}${spent ? " spent" : ""}" data-action="toggleCard">
          ${badge}
          <span class="l13a-mid"><button type="button" class="l13a-n" data-action="toggleCard">${esc(item.name)}</button><span class="l13a-s${sum.ff ? " ff" : ""}">${sum.html}</span></span>
          ${marks || "<span></span>"}<span class="l13a-tools">${tools}${roll}</span></div>`);
      }
      // The card: every stored field with text, in the system's order.
      const lines = [];
      if (s.range?.value) lines.push(`<div class="l13a-rg">${esc(s.range.value)}</div>`);
      if (s.description?.value) lines.push(this.#fx(item.id, "description", "", await this.#enrich(s.description.value, this.actor)));
      for (const key of fieldKeys()) {
        if (key === "recharge") continue;
        const text = s[key]?.value;
        if (!text || !String(text).trim() || !fieldVisible(item, key, this.actor)) continue;
        const lvlN = spellLevelOf(key);
        const label = lvlN ? L("Field.spellLevel", { n: L(`Ordinal.${Math.min(lvlN, 11)}`) }) : (game.i18n.has(`LUCD20.Archmage.Sheet.Field.${key}`) ? L(`Field.${key}`) : key);
        let html;
        if (key === "attack") {
          const a = attackParts(text, o.rollData);
          const pen = o.atkPenalty.total < 0 ? `<span class="l13a-dz" data-tooltip="${esc(o.atkPenalty.names.join(", "))}">▼</span>` : "";
          html = a ? await this.#enrich(String(text).replace(a.match, `§ATK§`), this.actor) : await this.#enrich(text, this.actor);
          if (a) html = html.replace("§ATK§", `<span class="l13a-cr">${esc(a.shown)}</span>${pen}`);
        } else html = await this.#enrich(text, this.actor);
        lines.push(this.#fx(item.id, key, label, html, /^(hit|miss)(Even|Odd)$/.test(key)));
      }
      const feats = [];
      const TIER = { adventurer: "A", champion: "C", epic: "E", iconic: "I" };
      for (const [fk, feat] of Object.entries(s.feats ?? {})) {
        if (!feat?.description?.value) continue;
        const active = !!feat.isActive?.value;
        if (!active && !o.edit) continue;
        const tier = feat.tier?.value ?? "adventurer";
        const letter = TIER[tier] ?? "A";
        const fq = feat.quantity?.value;
        const fuses = active && fq !== null && fq !== undefined && fq !== "" ? `<span class="l13a-up2">${pipsHTML(num(fq), Math.max(num(feat.maxQuantity?.value), num(fq), 1), SVG.battle, "feat").replace(/data-action="spendUse"/g, `data-action="featUse" data-feat="${fk}" data-dir="-1"`).replace(/data-action="restoreUse"/g, `data-action="featUse" data-feat="${fk}" data-dir="1"`)}</span>` : "";
        const tierBtn = o.edit ? `<button type="button" class="l13a-tier" data-action="toggleFeat" data-feat="${fk}" data-tooltip="${esc(sysL(CONFIG.ARCHMAGE?.featTiers?.[tier] ?? tier))}">${letter}</button>`
          : `<span class="l13a-tier" data-tooltip="${esc(sysL(CONFIG.ARCHMAGE?.featTiers?.[tier] ?? tier))}">${letter}</span>`;
        feats.push(`<div class="l13a-feat t-${esc(tier)}${active ? "" : " off"}">${tierBtn}${this.#fx(item.id, `feat${fk}`, "", await this.#enrich(feat.description.value, this.actor))}${fuses}</div>`);
      }
      const usage = [usageLabel(u), u.startsWith("recharge") && num(s.quantity?.value) > 0 ? `${num(s.recharge?.value) || 16}+` : ""].filter(Boolean).join(" ");
      const pinBtn = o.canAct ? `<button type="button" class="l13a-ibtn l13a-pinb${isBasic ? " on" : ""}" data-action="togglePin" data-tooltip="${esc(L(isBasic ? "Unpin" : "Pin"))}">${SVG.pin}</button>` : "";
      return wrap(`<div class="l13a-pcw u-${ucls}${spent ? " spent" : ""}"><div class="l13a-pc">
        <div class="l13a-pc-h l13a-opener" data-action="toggleCard">${badge}<button type="button" class="l13a-t" data-action="toggleCard">${lvl && o.edit ? `[${lvl}] ` : ""}${esc(item.name)}</button>
          <span class="l13a-us">${esc(usage)} ${marks}</span><span class="l13a-tools">${pinBtn}${tools}${roll}</span></div>
        <div class="l13a-pc-b">${lines.join("")}</div>${feats.join("")}</div></div>`);
    }

    /** A field: label and text; over two lines it is cut (the measuring is done after render). */
    #fx(itemId, key, label, html, parity = false) {
      const id = `${itemId}.${key}`;
      const lab = label ? (parity ? `<i class="l13a-lab-i">${esc(label)}:</i> ` : `<b>${esc(label)}:</b> `) : "";
      return `<div class="l13a-fx${parity ? " trg" : ""}${this._openFx.has(id) ? " opened" : ""}" data-fx="${esc(id)}" data-action="toggleFx"><div class="l13a-fxi">${lab}${html}</div></div>`;
    }

    /** The collapsed row's line: action is in its own column; here attack vs defense · damage dice and type. */
    #summary(item, rollData, atkPenalty) {
      const s = item.system;
      const a = s.attack?.value ? attackParts(s.attack.value, rollData) : null;
      if (!a) {
        const keys = fieldKeys().filter(k => k !== "recharge");
        const key = keys.find(k => s[k]?.value && String(s[k].value).trim() && fieldVisible(item, k, this.actor));
        const text = key ? s[key].value : s.description?.value;
        if (!text) return { html: "", ff: true };
        const label = key ? (spellLevelOf(key) ? L("Field.spellLevel", { n: L(`Ordinal.${Math.min(spellLevelOf(key), 11)}`) }) : L(`Field.${key}`)) : "";
        const plain = plainText(String(text).replace(ROLL_RE, (_, r, f) => esc(condense(f, rollData))), this.actor.isOwner);
        return { html: `${label ? `<i class="l13a-tg">${esc(label)}</i> ` : ""}${esc(plain)}`, ff: true };
      }
      const pen = atkPenalty.total < 0 ? `<span class="l13a-dz">▼</span>` : "";
      const atk = `<span class="l13a-cr">${esc(a.shown)}</span>${pen}${a.def ? ` ${esc(L("Vs"))} ${esc(a.def)}` : ""}`;
      const hit = String(s.hit?.value ?? "");
      const types = [...hit.matchAll(DMG_RE)].map(m => m[4] || "");
      const lvlKey = fieldKeys().filter(k => spellLevelOf(k) && s[k]?.value && /\[\[/.test(s[k].value) && fieldVisible(item, k, this.actor)).pop();
      const srcText = lvlKey ? String(s[lvlKey].value) : hit;
      const dmg = [...srcText.matchAll(DMG_RE)].map((m, i) => {
        const dice = m[1] ? condense(m[1], rollData) : m[2];
        const type = m[4] || types[i] || "";
        return `<span class="l13a-cr">${esc(dice)}</span>${m[3] ? esc(m[3]) : ""}${type ? ` ${esc(type)}` : ""}`;
      });
      return { html: [atk, ...(dmg.length ? [dmg.join(", ")] : [])].join(" · "), ff: false };
    }

    /* ---------------------------------------- */
    /*  Other tabs                               */
    /* ---------------------------------------- */

    #advances(sys, src) {
      const keys = is2e()
        ? ["abilityScoreBonus", "classFeature", "feat", "hp", "extraMagicItem", "md", "pd", "powerSpell1", "skillInitiative", "talent", "abilMultiplier"]
        : ["abilityScoreBonus", "skills", "extraMagicItem", "feat", "talent", "hp", "iconRelationshipPoint", "powerSpell1", "powerSpell2", "powerSpell3", "powerSpell4"];
      return keys.map(k => ({ key: k, path: `system.incrementals.${k}`, on: !!(src.incrementals ?? sys.incrementals ?? {})[k],
        label: sysL(`ARCHMAGE.INCREMENTALS.${k}Name`), hint: sysL(`ARCHMAGE.INCREMENTALS.${k === "abilityScoreBonus" && is2e() ? "abilityScoreBonus2e" : k}Hint`) }));
    }

    #effects(actor) {
      return (actor.effects ?? []).map(e => ({ id: e.id, name: e.name, img: e.img, disabled: !!e.disabled,
        source: e.sourceName && e.sourceName !== "None" ? e.sourceName : "",
        till: e.flags?.archmage?.duration && CONFIG.ARCHMAGE?.effectDurationTypes?.[e.flags.archmage.duration] ? sysL(CONFIG.ARCHMAGE.effectDurationTypes[e.flags.archmage.duration]) : "" }));
    }

    #build(actor, src) {
      const at = src.attributes ?? {};
      const n = (path, label, value) => ({ path, label, value: value ?? 0, number: true });
      const b = (path, label, value) => ({ path, label, value: !!value, bool: true });
      const t = (path, label, value) => ({ path, label, value: value ?? "", text: true });
      const fields = [
        n("system.attributes.hp.base", L("BuildF.hpBase"), at.hp?.base), n("system.attributes.hp.extra", L("BuildF.hpExtra"), at.hp?.extra),
        b("system.attributes.hp.automatic", L("BuildF.hpAuto"), at.hp?.automatic),
        n("system.attributes.recoveries.base", L("BuildF.recBase"), at.recoveries?.base), t("system.attributes.recoveries.dice", L("BuildF.recDice"), at.recoveries?.dice),
        b("system.attributes.recoveries.automatic", L("BuildF.recAuto"), at.recoveries?.automatic),
        n("system.attributes.ac.base", L("BuildF.acBase"), at.ac?.base), n("system.attributes.pd.base", L("BuildF.pdBase"), at.pd?.base),
        n("system.attributes.md.base", L("BuildF.mdBase"), at.md?.base), n("system.attributes.init.value", L("BuildF.init"), at.init?.value),
        n("system.attributes.attackMod.value", L("BuildF.attackMod"), at.attackMod?.value),
        n("system.attributes.critMod.atk.value", L("BuildF.critAtk"), at.critMod?.atk?.value),
        t("system.attributes.weapon.melee.dice", L("BuildF.melee"), at.weapon?.melee?.dice), t("system.attributes.weapon.ranged.dice", L("BuildF.ranged"), at.weapon?.ranged?.dice)
      ];
      // The HP maximum (automatic HP off) is in the rail: twice in one form would be saved as two values.
      if (!at.recoveries?.automatic) fields.splice(6, 0, n("system.attributes.recoveries.max", L("BuildF.recMax"), at.recoveries?.max));
      const custom = Object.entries(src.resources?.spendable ?? {}).filter(([k]) => /^custom\d+$/.test(k)).map(([k, v]) => ({
        key: k, enabled: !!v?.enabled, label: v?.label ?? "", max: v?.max ?? 0,
        pEnabled: `system.resources.spendable.${k}.enabled`, pLabel: `system.resources.spendable.${k}.label`, pMax: `system.resources.spendable.${k}.max`
      }));
      return { fields, custom };
    }

    #iconsBackgrounds(sys, src, edit, canAct) {
      const bgs = Object.entries(src.backgrounds ?? sys.backgrounds ?? {}).map(([key, bg]) => ({
        key, name: bg?.name?.value ?? "", bonus: num(bg?.bonus?.value), cog: cog(signed(num(bg?.bonus?.value))), active: !!bg?.isActive?.value,
        pName: `system.backgrounds.${key}.name.value`, pBonus: `system.backgrounds.${key}.bonus.value`, pActive: `system.backgrounds.${key}.isActive.value`
      })).filter(b => edit || (b.active && b.name));
      const rels = ["Positive", "Conflicted", "Negative"];
      const icons = Object.entries(sys.icons ?? {}).map(([key, ic]) => {
        const s = src.icons?.[key] ?? ic;
        const id = iconIdOf(ic?.name?.value), n = num(ic?.bonus?.value);
        return { ...this.#icon(key, { ...ic, name: { value: ic?.name?.value ?? "" } }), name: ic?.name?.value ?? "",
          banner: id && hasArt() ? iconBanner(id) : "", relText: rels.includes(ic?.relationship?.value) ? L(`Rel.${ic.relationship.value}`) : (ic?.relationship?.value ?? ""), pointText: L(n === 1 ? "Point" : "PointsN", { n }), active: ic?.isActive?.value !== false,
          pName: `system.icons.${key}.name.value`, pRel: `system.icons.${key}.relationship.value`, pBonus: `system.icons.${key}.bonus.value`, pActive: `system.icons.${key}.isActive.value`,
          srcBonus: s?.bonus?.value ?? 0,
          rels: rels.map(r => ({ value: r, label: L(`Rel.${r}`), selected: (s?.relationship?.value ?? "") === r })) };
      }).filter(i => edit || (i.active && i.name));
      const total = bgs.reduce((sum, b) => sum + (b.active ? b.bonus : 0), 0);
      return { bgs, icons, canAct, edit, points: total ? L(total === 1 ? "Point" : "PointsN", { n: total }) : "" };
    }

    async #gear(actor, sys, src, maxes, ed, edit, canAct) {
      const coins = ["platinum", "gold", "silver", "copper"].map(k => {
        const c = (src.coins ?? sys.coins ?? {})[k];
        return { key: k, label: L(`Coin.${k}`), value: num(typeof c === "object" ? c?.value : c), path: `system.coins.${k}.value` };
      });
      const BONUS = { "attack.melee": "Melee", "attack.ranged": "Ranged", "attack.divine": "Divine", "attack.arcane": "Arcane", ac: "AC", pd: "PD", md: "MD", hp: "HP",
        recoveries: "Recoveries", save: "Save", disengage: "Disengage", str: "STR", dex: "DEX", con: "CON", int: "INT", wis: "WIS", cha: "CHA" };
      const bonuses = a => Object.entries(BONUS).map(([p, lab]) => {
        const v = num(p.split(".").reduce((o, k) => o?.[k], a ?? {})?.bonus);
        return v ? `${signed(v)} ${L(`BonusOf.${lab}`)}` : "";
      }).filter(Boolean).join(", ");
      const sorted = arr => [...arr].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
      const equipment = [];
      for (const item of sorted(actor.items.filter(i => i.type === "equipment"))) {
        const s = item.system;
        const u = s.powerUsage?.value ?? "";
        equipment.push({ id: item.id, name: item.name, img: item.img, active: !!s.isActive, bonuses: bonuses(s.attributes),
          chakra: s.chackra && CONFIG.ARCHMAGE?.chakraSlots?.[s.chackra] ? sysL(CONFIG.ARCHMAGE.chakraSlots[s.chackra]) : "",
          ucls: USAGE_CLASS[u] ?? "item", marks: marksHTML(item, maxes.get(item.id) ?? {}, ed, canAct), canAct, edit });
      }
      const loot = sorted(actor.items.filter(i => i.type === "loot" || i.type === "tool")).map(item => ({
        id: item.id, name: item.name, img: item.img, qty: item.system.quantity?.value ?? "", price: item.system.price?.value ?? "",
        isTool: item.type === "tool", canAct, edit }));
      return { coins, equipment, loot, canAct, edit, hideCoins: !!actor.getFlag?.("archmage", "hideCurrency") };
    }

    /* ---------------------------------------- */
    /*  Rendering                                */
    /* ---------------------------------------- */

    async _onRender(context, options) {
      await super._onRender?.(context, options);
      const el = this.element;
      if (!el) return;
      el.classList.add("lucd20-13a-sheet");
      this.#watchTyping();
      // Foundry disables every button of a sheet the viewer can't edit; looking around stays possible.
      if (!this.isEditable) for (const b of el.querySelectorAll("button[data-action]")) if (LOOK_ACTIONS.has(b.dataset.action)) b.disabled = false;
      // Long text: over two lines it is cut to two and fades; a click opens it.
      // On the Features page the whole text stands.
      for (const fx of el.querySelectorAll(".l13a-fx")) {
        if (fx.closest(".l13a-features")) continue;
        const inner = fx.firstElementChild;
        const lh = parseFloat(getComputedStyle(inner).lineHeight) || 17;
        if (inner.scrollHeight > 2 * lh + 3) {
          fx.classList.add("long");
          if (!fx.classList.contains("opened")) fx.classList.add("clip");
        }
      }
      // A banner whose picture isn't there (the book's module is missing) goes; the card keeps its text.
      for (const img of el.querySelectorAll(".l13a-icx img")) img.addEventListener("error", () => { img.closest(".l13a-icx").classList.add("plain"); img.remove(); });
      // The same for the hero's own picture: the class painting takes its place.
      const own = el.querySelector("img.l13a-fig");
      own?.addEventListener("error", () => { const fig = document.createElement("div"); fig.className = "l13a-fig"; fig.style.cssText = own.dataset.art; own.replaceWith(fig); });
      for (const s of el.querySelectorAll(".l13a-pr .l13a-s.ff")) if (s.scrollWidth > s.clientWidth + 1) s.classList.add("cut");
      if (this._bound) return;
      this._bound = true;
      // Right-click restores a use or lowers a counter (left click spends / raises).
      el.addEventListener("contextmenu", ev => {
        const t = ev.target.closest("[data-action]");
        if (!t || !this.canAct) return;
        if (t.dataset.action === "spendUse") { ev.preventDefault(); this.#changeUse(t, +1); }
      });
      el.addEventListener("dragstart", ev => {
        const row = ev.target.closest?.("[data-item-id][draggable='true'], [data-effect-id][draggable='true']");
        if (!row || ev.target.closest("input, select, textarea")) return;
        const doc = row.dataset.itemId ? this.actor.items.get(row.dataset.itemId) : this.actor.effects.get(row.dataset.effectId);
        const data = doc?.toDragData?.();
        if (data) ev.dataTransfer.setData("text/plain", JSON.stringify(data));
      });
    }

    /** Re-render after closing, so a re-opened sheet starts on its saved state. */
    async _onClose(options) {
      this._bound = false;
      clearTimeout(this._waiting);
      this._waiting = this._typing = this._savedEditor = null;
      return super._onClose?.(options);
    }

    #itemOf(target) {
      const id = target.closest("[data-item-id]")?.dataset.itemId;
      return id ? this.actor.items.get(id) : null;
    }

    async #changeUse(target, delta) {
      const item = this.#itemOf(target);
      if (!item) return;
      const pool = target.dataset.pool === "secondary" ? "quantitySecondary" : "quantity";
      const cur = item.system[pool]?.value;
      if (cur === null || cur === undefined) return;
      const max = await this.#maxOf(item, pool === "quantity" ? "maxQuantity" : "maxQuantitySecondary") || 99;
      const next = Math.max(0, Math.min(Math.max(max, num(cur)), num(cur) + delta));
      if (next !== num(cur)) await item.update({ [`system.${pool}.value`]: next });
    }

    async #step(target, delta) {
      const path = target.dataset.path;
      if (!path) return;
      const cur = num(foundry.utils.getProperty(this.actor._source ?? this.actor, path) ?? foundry.utils.getProperty(this.actor, path));
      const max = target.dataset.max ? num(target.dataset.max) : Infinity;
      await this.actor.update({ [path]: Math.max(0, Math.min(max, cur + delta)) });
    }

    /* ---------------------------------------- */
    /*  Actions                                  */
    /* ---------------------------------------- */

    static #onTab(event, target) { this._tab = target.dataset.tab; this._redraw(); }
    static #onToggleEdit() { this._edit = !this._edit; this._redraw(); }
    static #onEditPortrait() {
      if (!this._edit || !this.isEditable) return;
      const FP = foundry.applications.apps?.FilePicker?.implementation;
      if (!FP) return;
      new FP({ current: this.actor.img, type: "image", callback: path => this.actor.update({ img: path }) }).browse();
    }
    static #onToggleCard(event, target) {
      const item = this.#itemOf(target);
      if (!item) return;
      const set = target.closest(".l13a-features") ? this._shut : this._open;
      if (set.has(item.id)) set.delete(item.id); else set.add(item.id);
      this._redraw();
    }
    static #onToggleGroup(event, target) {
      const k = target.dataset.group;
      if (this._closed.has(k)) this._closed.delete(k); else this._closed.add(k);
      this._redraw();
    }
    static #onFilter(event, target) { this._filter = target.dataset.filter; this._redraw(); }
    static #onToggleFx(event, target) {
      if (!target.classList.contains("long") || event.target.closest("a, button, input")) return;
      const open = target.classList.toggle("clip") === false;
      if (open) this._openFx.add(target.dataset.fx); else this._openFx.delete(target.dataset.fx);
      target.classList.toggle("opened", open);
    }
    static #onRollItem(event, target) {
      // Synchronous: the system reads the click's Alt / Shift from the global event.
      if (!this.canAct) return;
      this.#itemOf(target)?.roll?.();
    }
    static #onRecharge(event, target) { if (this.canAct) this.#itemOf(target)?.recharge?.({ createMessage: true }); }
    static #onSpendUse(event, target) { if (this.canAct) this.#changeUse(target, -1); }
    static #onRestoreUse(event, target) { if (this.canAct) this.#changeUse(target, +1); }
    static async #onFeatUse(event, target) {
      const item = this.#itemOf(target);
      const fk = target.dataset.feat;
      const feat = item?.system.feats?.[fk];
      if (!feat || !this.canAct) return;
      const cur = num(feat.quantity?.value), max = num(feat.maxQuantity?.value) || 99;
      await item.update({ [`system.feats.${fk}.quantity.value`]: Math.max(0, Math.min(max, cur + num(target.dataset.dir))) });
    }
    static #onRollFeat(event, target) { if (this.canAct) this.#itemOf(target)?.rollFeat?.(target.dataset.feat); }
    static async #onToggleFeat(event, target) {
      const item = this.#itemOf(target);
      const fk = target.dataset.feat;
      if (!item || !this.isEditable) return;
      await item.update({ [`system.feats.${fk}.isActive.value`]: !item.system.feats?.[fk]?.isActive?.value });
    }
    static async #onTogglePin(event, target) {
      const item = this.#itemOf(target);
      if (!item || !this.canAct) return;
      const now = target.classList.contains("on");
      await item.setFlag(MODULE_ID, FLAG_PIN, !now);
    }
    static #onItemEdit(event, target) {
      const id = target.closest("[data-item-id]")?.dataset.itemId;
      this.actor.items.get(id)?.sheet?.render(true);
    }
    static #onItemDelete(event, target) {
      const id = target.closest("[data-item-id]")?.dataset.itemId;
      if (!id || !this.isEditable) return;
      this._sys("_deleteItem", { currentTarget: { dataset: { itemId: id } }, shiftKey: event.shiftKey, preventDefault() {} });
    }
    static #onItemCreate(event, target) {
      if (!this.isEditable) return;
      const d = target.dataset;
      const dataset = { itemType: d.itemType ?? "power" };
      if (d.groupType && d.powerType && d.powerType !== "other") Object.assign(dataset, { groupType: d.groupType, powerType: d.powerType });
      this._sys("_createItem", { currentTarget: { dataset }, preventDefault() {} });
    }
    static async #onToggleActive(event, target) {
      const item = this.#itemOf(target);
      if (item && this.canAct) await item.update({ "system.isActive": !item.system.isActive });
    }
    static #onImportPowers(event) { if (this.isEditable) this._sys("_importPowers", event); }
    static #onRecovery(event) {
      if (this.canAct) this.actor.rollRecoveryDialog?.(event);
    }
    static async #onRecPip(event, target) {
      if (!this.canAct) return;
      const i = num(target.dataset.i);
      const cur = num(this.actor.system.attributes?.recoveries?.value);
      await this.actor.update({ "system.attributes.recoveries.value": i < cur ? i : i + 1 });
    }
    static async #onRally(event) {
      if (!this.canAct) return;
      // In an encounter with Rally on: that feature counts it (free first, 11+ save after) and spends the
      // recovery. Otherwise the system's recovery dialog, as before.
      if (await rallyActor(this.actor)) return;
      this.actor.rollRecoveryDialog?.(event);
    }
    static #onSave(event, target) { if (this.canAct) this.actor.rollSave(target.dataset.kind ?? "normal"); }
    static #onDeathSave() { if (this.canAct) this.actor.rollSave("death"); }
    static async #onSkull(event, target) {
      if (!this.canAct) return;
      let n = num(target.dataset.n);
      if (n === num(this.actor.system.attributes.saves.deathFails.value)) n = Math.max(0, n - 1);
      await this.actor.update({ "system.attributes.saves.deathFails.value": n });
    }
    static #onDisengage() { if (this.canAct) this.actor.rollDisengage(); }
    static #onInitiative() { if (this.canAct) this._sys("_onInitRoll"); }
    static #onAbility(event, target) { if (this.canAct && !event.target.closest?.("input")) this.actor.rollAbility(target.dataset.ability); }
    static #onBackground(event, target) { if (this.canAct) this.actor.rollAbility(null, target.dataset.name); }
    static #onIconRoll(event, target) { if (this.canAct) this._sys("_onIconRoll", target.dataset.key); }
    static async #onIconDie(event, target) {
      if (!this.canAct) return;
      const key = target.dataset.key, i = num(target.dataset.i);
      let v = num(target.dataset.v) + 1;
      if (v > 6) v = 0; else if (v < 5) v = 5;
      let alt = false;
      try { alt = game.settings.get("archmage", "alternateIconRollingMethod"); } catch { /* 1e or old */ }
      if (alt && v === 5) v = 6;
      const results = [...(this.actor.system.icons?.[key]?.results ?? [])];
      while (results.length <= i) results.push(0);
      results[i] = v;
      await this.actor.update({ [`system.icons.${key}.results`]: results });
    }
    static #onRest(event, target) {
      if (!this.canAct) return;
      this._sys("_onRest", { currentTarget: { dataset: { restType: target.dataset.rest } }, shiftKey: event.shiftKey, preventDefault() {} });
    }
    static async #onTurnAction(event, target) {
      if (!this.canAct) return;
      const t = this.#turnState(this.actor);
      const k = target.dataset.key;
      const st = { turnKey: t.turnKey, roundKey: t.roundKey, std: t.used.std, move: t.used.move, quick: t.used.quick, int: t.used.int };
      st[k] = !st[k];
      await this.actor.setFlag(MODULE_ID, "turn", st);
    }
    static async #onResToggle(event, target) {
      if (!this.canAct) return;
      const path = target.dataset.path;
      await this.actor.update({ [path]: !foundry.utils.getProperty(this.actor._source ?? this.actor, path) });
    }
    static #onResStep(event, target) { if (this.canAct) this.#step(target, num(target.dataset.step) || 1); }
    static #onCommand(event, target) { if (this.canAct) this._sys("_onCommandRoll", target.dataset.dice); }
    static #onReroll(event, target) { if (this.canAct) this._sys("_onRerollRoll", target.dataset.kind); }
    static #onEffect(event, target) {
      if (!this.isEditable) return;
      const id = target.closest("[data-effect-id]")?.dataset.effectId;
      this._sys("_onManageEffect", { currentTarget: { dataset: { action: target.dataset.op, itemId: id } }, preventDefault() {} });
    }
  }
  SheetClass = LucD20ArchmageCharacterSheet;
  return SheetClass;
}

/* -------------------------------------------- */
/*  Registration                                 */
/* -------------------------------------------- */

function sheetConfig() {
  return foundry.applications.apps?.DocumentSheetConfig ?? globalThis.DocumentSheetConfig;
}

function register() {
  if (!foundry.applications?.sheets?.ActorSheetV2 || !sheetConfig() || !globalThis.Actor) {
    console.warn(`${MODULE_ID} | Foundry's sheet API is missing: the 13th Age sheet is not registered.`);
    return false;
  }
  const cls = sheetClass();
  sheetConfig().registerSheet(Actor, MODULE_ID, cls, { types: ["character"], makeDefault: false, label: localize("LUCD20.Archmage.Sheet.Label") });
  // An actor set to this sheet but opened while it was off keeps the system's one until it is forgotten.
  for (const a of cachedActors()) {
    if (a._sheet && !(a._sheet instanceof cls) && !a._sheet.rendered && a.getFlag?.("core", "sheetClass") === `${MODULE_ID}.${cls.name}`) a._sheet = null;
  }
  return true;
}

/** The actors that may hold a sheet: the world's and the canvas tokens'; `scenes`: every token's (Foundry builds those actors when read). */
function cachedActors({ scenes = false } = {}) {
  const docs = [...(game.actors ?? [])];
  for (const t of canvas?.tokens?.placeables ?? []) if (t.actor) docs.push(t.actor);
  if (scenes) for (const scene of game.scenes ?? []) for (const td of scene.tokens ?? []) if (td.actor) docs.push(td.actor);
  return docs;
}

/** Closes our open sheets and forgets the cached instances, so each actor falls back to the system's sheet. */
function unregister() {
  if (!SheetClass || !sheetConfig()) return;
  const cls = SheetClass;
  // Unregistered at once, not after the windows have closed: switched on again meanwhile, it must stay registered.
  try {
    sheetConfig().unregisterSheet(Actor, MODULE_ID, cls, { types: ["character"] });
  } catch (err) {
    error("Could not unregister the 13th Age sheet.", err);
  }
  const open = [...(foundry.applications.instances?.values?.() ?? [])].filter(app => app instanceof cls);
  for (const a of cachedActors({ scenes: true })) if (a._sheet instanceof cls) a._sheet = null;
  for (const app of open) Promise.resolve(app.close({ animate: false })).catch(() => {});
}

/** Open sheets of ours, re-drawn when the escalation die or the turn changes. */
function rerenderOpen() {
  if (!SheetClass) return;
  for (const app of foundry.applications.instances?.values?.() ?? []) if (app instanceof SheetClass && app.rendered) app.render();
}

defineFeature({
  id: "archmageSheet",
  category: "archmage",
  systems: ["archmage"],
  scope: "world",
  defaultEnabled: true,
  enable(feature) {
    if (!register()) return;
    let timer = null;
    const soon = () => { clearTimeout(timer); timer = setTimeout(rerenderOpen, 80); };
    feature.on("updateCombat", soon);
    feature.on("deleteCombat", soon);
    feature.on("createCombat", soon);
    feature.onCleanup(() => clearTimeout(timer));
    feature.onCleanup(() => { unregister(); });
  }
});

/** For tests. */
export const _test = { condense, sheetClass: () => SheetClass };
