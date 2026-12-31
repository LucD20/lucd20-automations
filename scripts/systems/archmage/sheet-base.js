import { MODULE_ID, error, localize } from "../../core/constants.js";

/**
 * 13th Age: what the character sheet (sheet.js) and the monster sheet (npc-sheet.js) share (PLAN §36): the system's
 * helpers, inline rolls shown as numbers, the base class (redraws that wait while someone types, enriched text,
 * conditions, effects, the common buttons) and the registration of a sheet that is picked per actor.
 */

const SYSTEM = "/systems/archmage/module";
export const L = (key, data) => localize(`LUCD20.Archmage.Sheet.${key}`, data);
export const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
export const signed = n => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);
export const sysL = key => (key ? game.i18n.localize(key) : "");

/* -------------------------------------------- */
/*  The system's helpers (imported when present) */
/* -------------------------------------------- */

export const sysMods = { fields: null, helpers: null };
export async function loadSystemHelpers() {
  if (!sysMods.fields) sysMods.fields = await import(`${SYSTEM}/item/power-fields.mjs`).catch(() => ({}));
  if (!sysMods.helpers) sysMods.helpers = await import(`${SYSTEM}/item/_item-sheet-helpers.mjs`).catch(() => ({}));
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

export const ROLL_RE = /\[\[(\/r(?:oll)?\s+)?([^\]]+?)\]\]/g;
export const DMG_RE = /(?:\[\[(?:\/r(?:oll)?\s+)?([^\]]+?)\]\]|(\d+)(?= ongoing))( ongoing)?(?: (acid|cold|fire|force|holy|lightning|negative energy|necrotic|poison|psychic|thunder))? damage/gi;
/** A linked document's name; "" when Foundry can't tell at once (inside a compendium). */
function nameOf(uuid) {
  try {
    return fromUuidSync(uuid)?.name ?? "";
  } catch {
    return "";
  }
}
/** A field as plain words: no GM secrets (unless the viewer owns the actor), entities read, "@UUID[…]{Dazed}" → "Dazed". */
export function plainText(html, secrets) {
  const template = document.createElement("template");
  template.innerHTML = String(html ?? "").replace(/</g, " <"); // rows would run together
  if (!secrets) for (const el of template.content.querySelectorAll("section.secret")) el.remove();
  return (template.content.textContent ?? "")
    .replace(/@(\w+)\[([^\]]*)\](?:\{([^}]*)\})?/g, (_, kind, id, label) => label ?? (kind === "UUID" ? nameOf(id) : ""))
    .replace(/\s+/g, " ").trim();
}

/** The attack line of a power: the first d20 roll's bonus (with the actor's attack mod) and the defense. */
export function attackParts(text, rollData) {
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

export const SVG = {
  battle: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="8" cy="8" r="7"/><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>`,
  arc: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.7-4"/><path d="M12.6 1.3v3.2H9.4"/></svg>`,
  d20: `<svg viewBox="0 0 30 30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path class="bk" d="M15 2.5 26 8.700v12.600L15 27.500 4 21.300V8.700Z"/><path d="M15 8 21.500 19h-13ZM15 2.500V8M4 8.700 15 8l11 .7M4 21.300 8.500 19 4 8.700M26 21.300 21.500 19 26 8.700M15 27.500 8.500 19h13Z"/></svg>`,
  pin: `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M10.5 1.5l4 4-2 1-2.5 2.5.5 3.5-1.5 1.5-3-3L2 15l-1-1 4-4-3-3L3.5 5.5 7 6l2.5-2.5z"/></svg>`
};

/** A picture that says nothing about the hero: Foundry's and the system's stand-ins. */
export const isStandIn = img => !img || /(^|\/)(icons\/svg|systems\/archmage)\//.test(img);

/* -------------------------------------------- */
/*  The base class (built when first needed)     */
/* -------------------------------------------- */

let BaseClass = null;
export function baseSheetClass() {
  if (BaseClass) return BaseClass;
  const { HandlebarsApplicationMixin } = foundry.applications.api;
  const { ActorSheetV2 } = foundry.applications.sheets;

  class LucD20ArchmageSheetBase extends HandlebarsApplicationMixin(ActorSheetV2) {
    _edit = false;
    _openFx = new Set();     // long fields opened ("<itemId>.<field>")

    /** Actions that only change the view: they work for viewers too. */
    static LOOK_ACTIONS = new Set(["showTab", "toggleFx"]);

    static DEFAULT_OPTIONS = {
      classes: ["lucd20-13a-sheet"],
      window: { resizable: true },
      form: { submitOnChange: true },
      actions: {
        showTab: LucD20ArchmageSheetBase.#onTab,
        toggleEdit: LucD20ArchmageSheetBase.#onToggleEdit,
        editPortrait: LucD20ArchmageSheetBase.#onEditPortrait,
        toggleFx: LucD20ArchmageSheetBase.#onToggleFx,
        itemEdit: LucD20ArchmageSheetBase.#onItemEdit,
        itemDelete: LucD20ArchmageSheetBase.#onItemDelete,
        itemCreate: LucD20ArchmageSheetBase.#onItemCreate,
        save: LucD20ArchmageSheetBase.#onSave,
        disengage: LucD20ArchmageSheetBase.#onDisengage,
        initiative: LucD20ArchmageSheetBase.#onInitiative,
        resToggle: LucD20ArchmageSheetBase.#onResToggle,
        resStep: LucD20ArchmageSheetBase.#onResStep,
        effect: LucD20ArchmageSheetBase.#onEffect
      }
    };

    constructor(options = {}) {
      // On a small screen the window starts smaller.
      const { width, height } = new.target.SIZE;
      const position = { width: Math.min(width, Math.max(640, window.innerWidth - 40)), height: Math.min(height, Math.max(420, window.innerHeight - 40)), ...options.position };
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

    get canAct() {
      return !!this.isEditable && !!this.document?.isOwner;
    }

    /* ---------------------------------------- */
    /*  Pieces of the context                    */
    /* ---------------------------------------- */

    /** An inline roll in a text: its formula with the actor's numbers put in. */
    _rollHTML(formula) {
      return `<span class="l13a-cr">${esc(condense(formula, this._rollData ?? {}))}</span>`;
    }

    async _enrich(text, actor = this.actor) {
      if (!text) return "";
      let t = String(text);
      try {
        if (sysMods.helpers?.replaceEffectAndConditionReferences) t = sysMods.helpers.replaceEffectAndConditionReferences(t);
      } catch { /* plain text */ }
      t = t.replace(ROLL_RE, (_, r, f) => this._rollHTML(f));
      try {
        const TE = foundry.applications?.ux?.TextEditor?.implementation;
        if (TE?.enrichHTML) t = await TE.enrichHTML(t, { secrets: actor.isOwner, rollData: this._rollData, relativeTo: actor });
      } catch (err) {
        error("Could not enrich sheet text.", err);
      }
      return t;
    }

    /** Sum of the active effects' ADD changes to a path (the ▲ / ▼ marks). */
    _effectSum(actor, path) {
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

    _conditions(actor, canAct) {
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

    _effects(actor) {
      return (actor.effects ?? []).map(e => ({ id: e.id, name: e.name, img: e.img, disabled: !!e.disabled,
        source: e.sourceName && e.sourceName !== "None" ? e.sourceName : "",
        till: e.flags?.archmage?.duration && CONFIG.ARCHMAGE?.effectDurationTypes?.[e.flags.archmage.duration] ? sysL(CONFIG.ARCHMAGE.effectDurationTypes[e.flags.archmage.duration]) : "" }));
    }

    _pool(label, path, data) {
      const cur = num(data?.current), max = num(data?.max);
      if (max > 0 && max <= 10) return { pool: true, label, path: `${path}.current`, value: cur, max, dots: Array.from({ length: max }, (_, i) => ({ on: i < cur, i })) };
      return { counter: true, label, path: `${path}.current`, value: cur, max: max || null };
    }

    /** A field: label and text; over two lines it is cut (the measuring is done after render). */
    _fx(itemId, key, label, html, parity = false) {
      const id = `${itemId}.${key}`;
      const lab = label ? (parity ? `<i class="l13a-lab-i">${esc(label)}:</i> ` : `<b>${esc(label)}:</b> `) : "";
      return `<div class="l13a-fx${parity ? " trg" : ""}${this._openFx.has(id) ? " opened" : ""}" data-fx="${esc(id)}" data-action="toggleFx"><div class="l13a-fxi">${lab}${html}</div></div>`;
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
      if (!this.isEditable) for (const b of el.querySelectorAll("button[data-action]")) if (this.constructor.LOOK_ACTIONS.has(b.dataset.action)) b.disabled = false;
      if (this._bound) return;
      this._bound = true;
      this._bindOnce(el);
    }

    /** Listeners on the window itself, which redraws keep. */
    _bindOnce(el) {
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

    _itemOf(target) {
      const id = target.closest("[data-item-id]")?.dataset.itemId;
      return id ? this.actor.items.get(id) : null;
    }

    async _step(target, delta) {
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
    static #onToggleFx(event, target) {
      if (!target.classList.contains("long") || event.target.closest("a, button, input")) return;
      const open = target.classList.toggle("clip") === false;
      if (open) this._openFx.add(target.dataset.fx); else this._openFx.delete(target.dataset.fx);
      target.classList.toggle("opened", open);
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
    static #onSave(event, target) { if (this.canAct) this.actor.rollSave(target.dataset.kind ?? "normal"); }
    static #onDisengage() { if (this.canAct) this.actor.rollDisengage(); }
    static #onInitiative() { if (this.canAct) this._sys("_onInitRoll"); }
    static async #onResToggle(event, target) {
      if (!this.canAct) return;
      const path = target.dataset.path;
      await this.actor.update({ [path]: !foundry.utils.getProperty(this.actor._source ?? this.actor, path) });
    }
    static #onResStep(event, target) { if (this.canAct) this._step(target, num(target.dataset.step) || 1); }
    static #onEffect(event, target) {
      if (!this.isEditable) return;
      const id = target.closest("[data-effect-id]")?.dataset.effectId;
      this._sys("_onManageEffect", { currentTarget: { dataset: { action: target.dataset.op, itemId: id } }, preventDefault() {} });
    }
  }
  BaseClass = LucD20ArchmageSheetBase;
  return BaseClass;
}

/* -------------------------------------------- */
/*  Registration                                 */
/* -------------------------------------------- */

const sheetConfig = () => foundry.applications.apps?.DocumentSheetConfig ?? globalThis.DocumentSheetConfig;

/** The actors that may hold a sheet: the world's and the canvas tokens'; `scenes`: every token's (Foundry builds those actors when read). */
function cachedActors({ scenes = false } = {}) {
  const docs = [...(game.actors ?? [])];
  for (const t of canvas?.tokens?.placeables ?? []) if (t.actor) docs.push(t.actor);
  if (scenes) for (const scene of game.scenes ?? []) for (const td of scene.tokens ?? []) if (td.actor) docs.push(td.actor);
  return docs;
}

/** Registers a sheet for one actor type (never the default) while its feature is on. `make` returns the class. */
export function sheetKit(make, type, label) {
  let made = null;
  return {
    get cls() { return made; },
    register() {
      if (!foundry.applications?.sheets?.ActorSheetV2 || !sheetConfig() || !globalThis.Actor) {
        console.warn(`${MODULE_ID} | Foundry's sheet API is missing: the 13th Age sheet is not registered.`);
        return false;
      }
      const cls = made = make();
      sheetConfig().registerSheet(Actor, MODULE_ID, cls, { types: [type], makeDefault: false, label: localize(label) });
      // An actor set to this sheet but opened while it was off keeps the system's one until it is forgotten.
      for (const a of cachedActors()) {
        if (a._sheet && !(a._sheet instanceof cls) && !a._sheet.rendered && a.getFlag?.("core", "sheetClass") === `${MODULE_ID}.${cls.name}`) a._sheet = null;
      }
      return true;
    },
    /** Closes our open sheets and forgets the cached instances, so each actor falls back to the system's sheet. */
    unregister() {
      if (!made || !sheetConfig()) return;
      const cls = made;
      // Unregistered at once, not after the windows have closed: switched on again meanwhile, it must stay registered.
      try {
        sheetConfig().unregisterSheet(Actor, MODULE_ID, cls, { types: [type] });
      } catch (err) {
        error("Could not unregister the 13th Age sheet.", err);
      }
      const open = [...(foundry.applications.instances?.values?.() ?? [])].filter(app => app instanceof cls);
      for (const a of cachedActors({ scenes: true })) if (a._sheet instanceof cls) a._sheet = null;
      for (const app of open) Promise.resolve(app.close({ animate: false })).catch(() => {});
    },
    /** Open sheets of ours, re-drawn; `which`: only for some actors. */
    rerender(which = null) {
      if (!made) return;
      for (const app of foundry.applications.instances?.values?.() ?? []) if (app instanceof made && app.rendered && (!which || which(app.actor))) app.render();
    }
  };
}
