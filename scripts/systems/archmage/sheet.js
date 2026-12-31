import { MODULE_ID, TEMPLATE_PATH } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
import { is2e, deathShare } from "./card.js";
import { rallyState, rallyActor } from "./rally.js";
import { hasArt, classArt, iconBanner, iconSymbol, cog, star, heart, shield } from "./look.js";
import { L, esc, num, signed, sysL, sysMods, loadSystemHelpers, condense, ROLL_RE, DMG_RE, plainText, attackParts, SVG, isStandIn, baseSheetClass, sheetKit } from "./sheet-base.js";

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

const FLAG_PIN = "pinned";

/* -------------------------------------------- */
/*  The power's text fields                      */
/* -------------------------------------------- */

const FALLBACK_FIELDS = [
  ["trigger"], ["sustainOn"], ["target"], ["always"], ["attack"], ["hit"], ["hitEven"], ["hitOdd"], ["crit"], ["miss"],
  ["missEven"], ["missOdd"], ["resources"], ["castBroadEffect"], ["castPower"], ["sustainedEffect"], ["finalVerse"],
  ["special"], ["effect"], ["spellLevel2", 2, true], ["spellLevel3", 3], ["spellLevel4", 4, true], ["spellLevel5", 5],
  ["spellLevel6", 6, true], ["spellLevel7", 7], ["spellLevel8", 8, true], ["spellLevel9", 9], ["spellLevel10", 10, true],
  ["spellLevel11", 11, true], ["spellChain"], ["breathWeapon"], ["recharge"]
];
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

const SKULL = on => `<svg class="l13a-skull${on ? " on" : ""}" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 1.5C5 1.5 2.5 4.2 2.5 7.6c0 2.1 1 3.6 2.3 4.4V15h8.4v-3c1.3-.8 2.3-2.3 2.3-4.4C15.5 4.2 13 1.5 9 1.5z" fill="${on ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.3"/><circle cx="6.4" cy="8" r="1.6" fill="${on ? "var(--card)" : "currentColor"}"/><circle cx="11.6" cy="8" r="1.6" fill="${on ? "var(--card)" : "currentColor"}"/></svg>`;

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
const OPEN_BY_DEFAULT_CLOSED = new Set(["feature"]);

function sheetClass() {
  if (SheetClass) return SheetClass;
  class LucD20ArchmageCharacterSheet extends baseSheetClass() {
    _tab = "combat";
    _filter = "all";
    _open = new Set();       // power cards shown expanded
    _shut = new Set();       // cards shut on the Features page, where they are open to begin with
    _closed = null;          // power groups folded (null: the defaults)

    static DEFAULT_OPTIONS = {
      actions: {
        toggleCard: LucD20ArchmageCharacterSheet.#onToggleCard,
        toggleGroup: LucD20ArchmageCharacterSheet.#onToggleGroup,
        filter: LucD20ArchmageCharacterSheet.#onFilter,
        rollItem: LucD20ArchmageCharacterSheet.#onRollItem,
        recharge: LucD20ArchmageCharacterSheet.#onRecharge,
        spendUse: LucD20ArchmageCharacterSheet.#onSpendUse,
        restoreUse: LucD20ArchmageCharacterSheet.#onRestoreUse,
        featUse: LucD20ArchmageCharacterSheet.#onFeatUse,
        rollFeat: LucD20ArchmageCharacterSheet.#onRollFeat,
        toggleFeat: LucD20ArchmageCharacterSheet.#onToggleFeat,
        togglePin: LucD20ArchmageCharacterSheet.#onTogglePin,
        toggleActive: LucD20ArchmageCharacterSheet.#onToggleActive,
        importPowers: LucD20ArchmageCharacterSheet.#onImportPowers,
        recovery: LucD20ArchmageCharacterSheet.#onRecovery,
        recPip: LucD20ArchmageCharacterSheet.#onRecPip,
        rally: LucD20ArchmageCharacterSheet.#onRally,
        deathSave: LucD20ArchmageCharacterSheet.#onDeathSave,
        skull: LucD20ArchmageCharacterSheet.#onSkull,
        ability: LucD20ArchmageCharacterSheet.#onAbility,
        background: LucD20ArchmageCharacterSheet.#onBackground,
        iconRoll: LucD20ArchmageCharacterSheet.#onIconRoll,
        iconDie: LucD20ArchmageCharacterSheet.#onIconDie,
        rest: LucD20ArchmageCharacterSheet.#onRest,
        turnAction: LucD20ArchmageCharacterSheet.#onTurnAction,
        command: LucD20ArchmageCharacterSheet.#onCommand,
        reroll: LucD20ArchmageCharacterSheet.#onReroll
      }
    };

    static PARTS = { sheet: { template: `${TEMPLATE_PATH}/archmage/sheet.hbs`, scrollable: [".l13a-rail", ".l13a-scroll"] } };

    static SIZE = { width: 1060, height: 820 };
    static LOOK_ACTIONS = new Set([...super.LOOK_ACTIONS, "toggleCard", "toggleGroup", "filter"]);

    /** Borrowed by `_onIconRoll` (the system's icon dialog calls it on `this`). */
    rollAndDisplayIconDice(keys) {
      return this._sys("rollAndDisplayIconDice", keys);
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
      const enrich = text => this._enrich(text, actor);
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
      const atkPenalty = this._effectSum(actor, "system.attributes.attackMod.value");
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
      if (this._tab === "gear") ctx.gear = { ...(await this.#gear(actor, sys, src, maxes, ed, edit, canAct)), effects: this._effects(actor) };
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

    async #maxOf(item, key) {
      const raw = item.system?.[key]?.value;
      if (raw === null || raw === undefined || raw === "") return 0;
      if (/^\s*\d+\s*$/.test(String(raw))) return Number(raw);
      try {
        if (item.resolveMaxQuantity) return num(await item.resolveMaxQuantity(key));
      } catch { /* below */ }
      return num(condense(String(raw).replace(/\[\[|\]\]/g, ""), this._rollData ?? {}));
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
        skulls: (dying || fails > 0) ? { list: Array.from({ length: failMax }, (_, i) => ({ n: i + 1, svg: SKULL(i < fails) })), dying } : null,
        rec: (() => {
          const r = at.recoveries ?? {};
          const v = num(r.value), m = num(r.max);
          return { value: v, max: m, srcValue: src.attributes?.recoveries?.value ?? v, about: r.avg ? L("EachAbout", { n: r.avg }) : "", roll: L("RollDice", { dice: r.formula ?? "" }).trim(),
            pips: m && m <= 16 ? Array.from({ length: m }, (_, i) => ({ on: i < v })) : null };
        })(),
        defs: ["pd", "ac", "md"].map(k => {
          const mk = this._effectSum(actor, `system.attributes.${k}.value`);
          return { key: k, label: sysL(`ARCHMAGE.${k}.key`) !== `ARCHMAGE.${k}.key` ? sysL(`ARCHMAGE.${k}.key`) : k.toUpperCase(),
            value: at[k]?.value ?? 0, svg: shield(at[k]?.value ?? 0, k === "ac" ? "big" : ""), big: k === "ac",
            tip: esc([this.#defTip(actor, sys, k), ...mk.names].join(" · ")),
            mk: mk.total ? { cls: mk.total > 0 ? "up" : "dn", text: `${mk.total > 0 ? "▲" : "▼"}${Math.abs(mk.total)}`} : null };
        }),
        init: cog(signed(num(at.init?.mod))),
        ed: { value: ed, zero: ed === 0, text: ed === 0 ? L("NotInPlay") : L("EdBonus", { n: ed, parity: ed % 2 ? L("Odd") : L("Even") }) },
        conds: this._conditions(actor, canAct),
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
      if (sp.ki?.enabled) res.push(this._pool(sysName("ki"), "system.resources.spendable.ki", sps.ki));
      if (sp.stoke?.enabled && is2e()) res.push({ counter: true, value: num(sps.stoke?.current), path: "system.resources.spendable.stoke.current", label: sysName("stoke") });
      if (sp.rerolls?.enabled) {
        for (const k of ["AC", "save"]) {
          const r = sp.rerolls[k] ?? {};
          if (num(r.max)) res.push({ reroll: true, kind: k, label: sysName(k === "AC" ? "rerollAc" : "rerollSave"), value: num(r.current), max: num(r.max) });
        }
      }
      for (const [k, v] of Object.entries(sp)) {
        if (!/^custom\d+$/.test(k) || !v?.enabled) continue;
        res.push(this._pool(v.label || k, `system.resources.spendable.${k}`, sps[k] ?? v));
      }
      for (const r of res) r.canAct = canAct;
      const critMod = num(sys.attributes?.critMod?.atk?.value);
      return { acts, res, crit: L("CritN", { n: critMod > 0 ? `${20 - critMod}+` : "20" }), canAct };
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
      if (s.description?.value) lines.push(this._fx(item.id, "description", "", await this._enrich(s.description.value, this.actor)));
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
          html = a ? await this._enrich(String(text).replace(a.match, `§ATK§`), this.actor) : await this._enrich(text, this.actor);
          if (a) html = html.replace("§ATK§", `<span class="l13a-cr">${esc(a.shown)}</span>${pen}`);
        } else html = await this._enrich(text, this.actor);
        lines.push(this._fx(item.id, key, label, html, /^(hit|miss)(Even|Odd)$/.test(key)));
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
        feats.push(`<div class="l13a-feat t-${esc(tier)}${active ? "" : " off"}">${tierBtn}${this._fx(item.id, `feat${fk}`, "", await this._enrich(feat.description.value, this.actor))}${fuses}</div>`);
      }
      const usage = [usageLabel(u), u.startsWith("recharge") && num(s.quantity?.value) > 0 ? `${num(s.recharge?.value) || 16}+` : ""].filter(Boolean).join(" ");
      const pinBtn = o.canAct ? `<button type="button" class="l13a-ibtn l13a-pinb${isBasic ? " on" : ""}" data-action="togglePin" data-tooltip="${esc(L(isBasic ? "Unpin" : "Pin"))}">${SVG.pin}</button>` : "";
      return wrap(`<div class="l13a-pcw u-${ucls}${spent ? " spent" : ""}"><div class="l13a-pc">
        <div class="l13a-pc-h l13a-opener" data-action="toggleCard">${badge}<button type="button" class="l13a-t" data-action="toggleCard">${lvl && o.edit ? `[${lvl}] ` : ""}${esc(item.name)}</button>
          <span class="l13a-us">${esc(usage)} ${marks}</span><span class="l13a-tools">${pinBtn}${tools}${roll}</span></div>
        <div class="l13a-pc-b">${lines.join("")}</div>${feats.join("")}</div></div>`);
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
    }

    _bindOnce(el) {
      super._bindOnce(el);
      // Right-click restores a use or lowers a counter (left click spends / raises).
      el.addEventListener("contextmenu", ev => {
        const t = ev.target.closest("[data-action]");
        if (!t || !this.canAct) return;
        if (t.dataset.action === "spendUse") { ev.preventDefault(); this._changeUse(t, +1); }
      });
    }

    async _changeUse(target, delta) {
      const item = this._itemOf(target);
      if (!item) return;
      const pool = target.dataset.pool === "secondary" ? "quantitySecondary" : "quantity";
      const cur = item.system[pool]?.value;
      if (cur === null || cur === undefined) return;
      const max = await this.#maxOf(item, pool === "quantity" ? "maxQuantity" : "maxQuantitySecondary") || 99;
      const next = Math.max(0, Math.min(Math.max(max, num(cur)), num(cur) + delta));
      if (next !== num(cur)) await item.update({ [`system.${pool}.value`]: next });
    }

    /* ---------------------------------------- */
    /*  Actions                                  */
    /* ---------------------------------------- */

    static #onToggleCard(event, target) {
      const item = this._itemOf(target);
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
    static #onRollItem(event, target) {
      // Synchronous: the system reads the click's Alt / Shift from the global event.
      if (!this.canAct) return;
      this._itemOf(target)?.roll?.();
    }
    static #onRecharge(event, target) { if (this.canAct) this._itemOf(target)?.recharge?.({ createMessage: true }); }
    static #onSpendUse(event, target) { if (this.canAct) this._changeUse(target, -1); }
    static #onRestoreUse(event, target) { if (this.canAct) this._changeUse(target, +1); }
    static async #onFeatUse(event, target) {
      const item = this._itemOf(target);
      const fk = target.dataset.feat;
      const feat = item?.system.feats?.[fk];
      if (!feat || !this.canAct) return;
      const cur = num(feat.quantity?.value), max = num(feat.maxQuantity?.value) || 99;
      await item.update({ [`system.feats.${fk}.quantity.value`]: Math.max(0, Math.min(max, cur + num(target.dataset.dir))) });
    }
    static #onRollFeat(event, target) { if (this.canAct) this._itemOf(target)?.rollFeat?.(target.dataset.feat); }
    static async #onToggleFeat(event, target) {
      const item = this._itemOf(target);
      const fk = target.dataset.feat;
      if (!item || !this.isEditable) return;
      await item.update({ [`system.feats.${fk}.isActive.value`]: !item.system.feats?.[fk]?.isActive?.value });
    }
    static async #onTogglePin(event, target) {
      const item = this._itemOf(target);
      if (!item || !this.canAct) return;
      const now = target.classList.contains("on");
      await item.setFlag(MODULE_ID, FLAG_PIN, !now);
    }
    static async #onToggleActive(event, target) {
      const item = this._itemOf(target);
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
    static #onDeathSave() { if (this.canAct) this.actor.rollSave("death"); }
    static async #onSkull(event, target) {
      if (!this.canAct) return;
      let n = num(target.dataset.n);
      if (n === num(this.actor.system.attributes.saves.deathFails.value)) n = Math.max(0, n - 1);
      await this.actor.update({ "system.attributes.saves.deathFails.value": n });
    }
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
    static #onCommand(event, target) { if (this.canAct) this._sys("_onCommandRoll", target.dataset.dice); }
    static #onReroll(event, target) { if (this.canAct) this._sys("_onRerollRoll", target.dataset.kind); }
  }
  SheetClass = LucD20ArchmageCharacterSheet;
  return SheetClass;
}

const kit = sheetKit(sheetClass, "character", "LUCD20.Archmage.Sheet.Label");

defineFeature({
  id: "archmageSheet",
  category: "archmage",
  systems: ["archmage"],
  scope: "world",
  defaultEnabled: true,
  enable(feature) {
    if (!kit.register()) return;
    let timer = null;
    const soon = () => { clearTimeout(timer); timer = setTimeout(() => kit.rerender(), 80); };
    feature.on("updateCombat", soon);
    feature.on("deleteCombat", soon);
    feature.on("createCombat", soon);
    feature.onCleanup(() => clearTimeout(timer));
    feature.onCleanup(() => kit.unregister());
  }
});

/** For tests. */
export const _test = { condense, sheetClass: () => SheetClass };
