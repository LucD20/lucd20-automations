import { MODULE_ID, TEMPLATE_PATH, error, localize } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
import { is2e, combatFor } from "./card.js";
import { isMook, mobCount } from "./mooks.js";
import { cog, star, heart, shield } from "./look.js";
import { L as LS, esc, num, signed, sysL, loadSystemHelpers, condense, plainText, attackParts, SVG, isStandIn, baseSheetClass, sheetKit } from "./sheet-base.js";
import { readName, readUse, onlyUse, readAction, ownSaves, onlyLink, tableRows, levelChanges, levelName } from "./npc-text.js";

/**
 * 13th Age: Monster Sheet (PLAN §36.6). Our own AppV2 sheet for `npc` actors in the character sheet's look: on the left
 * the picture and the numbers of the round, in the middle the attacks (always open), abilities and nastier specials.
 * Picked per actor in the sheet configuration; never the default.
 *
 * - Monsters are text in the system: npc-text.js reads the reach, the action and the limited uses out of it.
 * - What the system has no field for is kept in one flag on the actor (`npc`): `on` (nastier specials in use), `uses`
 *   (uses spent, with the battle, round or turn they were spent in: a new one frees them without any write), `rolled`
 *   (the result of a random-ability table). A mob's shared use is on the sidebar actor (`group`), so every mook of the
 *   mob shows it.
 * - Limited permission: picture, name and description; no number, level or ability reaches the page.
 */

const L = (key, data) => localize(`LUCD20.Archmage.NpcSheet.${key}`, data);
const FLAG = "npc";
const gmIds = () => game.users.filter(u => u.isGM).map(u => u.id);
const times = f => f.replace(/\s*\*\s*/g, "×");
const label = (list, key) => (key ? sysL(CONFIG.ARCHMAGE?.[list]?.[key] ?? "") || key : "");
const lower = s => s.charAt(0).toLowerCase() + s.slice(1);
const upper = s => s.charAt(0).toUpperCase() + s.slice(1);

/** Linked compendium texts ("See @UUID[…]"), read once. */
const linked = new Map();
async function linkedDoc(uuid) {
  if (!linked.has(uuid)) {
    const doc = await Promise.resolve(globalThis.fromUuid?.(uuid)).catch(() => null);
    if (!doc) return null; // not kept: its compendium may be switched on later
    linked.set(uuid, { name: doc.name ?? "", html: String(doc.system?.description?.value ?? "") });
  }
  return linked.get(uuid);
}

let SheetClass = null;
function sheetClass() {
  if (SheetClass) return SheetClass;

  class LucD20ArchmageMonsterSheet extends baseSheetClass() {
    _tab = "fight";
    _delta = 1;              // the Level page: how many levels up or down

    static SIZE = { width: 900, height: 780 };
    static LOOK_ACTIONS = new Set([...super.LOOK_ACTIONS, "showPicture", "levelStep", "levelCopy"]);

    static DEFAULT_OPTIONS = {
      actions: {
        showPicture: LucD20ArchmageMonsterSheet.#onPicture,
        rollMonster: LucD20ArchmageMonsterSheet.#onRoll,
        toChat: LucD20ArchmageMonsterSheet.#onToChat,
        rollFormula: LucD20ArchmageMonsterSheet.#onFormula,
        useToggle: LucD20ArchmageMonsterSheet.#onUse,
        rechargeUse: LucD20ArchmageMonsterSheet.#onRecharge,
        nastier: LucD20ArchmageMonsterSheet.#onNastier,
        rollTable: LucD20ArchmageMonsterSheet.#onTable,
        clearTable: LucD20ArchmageMonsterSheet.#onClearTable,
        levelStep: LucD20ArchmageMonsterSheet.#onLevelStep,
        levelCopy: LucD20ArchmageMonsterSheet.#onLevelCopy
      }
    };

    static PARTS = { sheet: { template: `${TEMPLATE_PATH}/archmage/npc-sheet.hbs`, scrollable: [".l13a-rail", ".l13a-scroll"] } };

    /* ---------------------------------------- */
    /*  Context                                  */
    /* ---------------------------------------- */

    async _prepareContext(options) {
      const base = (await super._prepareContext?.(options)) ?? {};
      await loadSystemHelpers();
      const actor = this.actor;
      const sys = actor.system ?? {}, at = sys.attributes ?? {}, d = sys.details ?? {};
      const src = actor._source?.system ?? sys;
      const editable = !!this.isEditable, edit = editable && this._edit, canAct = this.canAct;
      const limited = !!actor.limited && !actor.testUserPermission?.(game.user, "OBSERVER");
      this._rollData = (() => { try { return actor.getRollData(); } catch { return {}; } })();

      const ctx = { ...base, editable, edit, canAct, limited, L: this.#labels(), name: actor.name, srcName: actor._source?.name ?? actor.name, fig: this.#figure(actor) };
      ctx.flavor = await this._enrich(d.flavor?.value ?? "");
      ctx.bio = await this._enrich(d.biography?.value ?? "");
      if (limited) return ctx; // nothing below may reach a viewer with the limited permission

      ctx.level = { star: star(at.level?.value ?? 0), empty: star(""), src: src.attributes?.level?.value ?? 0 };
      ctx.lines = this.#typeLines(d);
      ctx.rail = this.#rail(actor, sys, src, canAct);
      const canCopy = this.#canCopy;
      if (this._tab === "level" && !canCopy) this._tab = "fight";
      ctx.tabs = ["fight", "notes", ...(canCopy ? ["level"] : [])].map(id => ({ id, label: L(`Tab.${id}`), active: this._tab === id }));
      ctx.tab = Object.fromEntries(ctx.tabs.map(t => [t.id, t.active]));
      if (ctx.tab.fight) ctx.fight = await this.#fight(actor, sys, src, edit, canAct);
      if (ctx.tab.notes) Object.assign(ctx, { effects: this._effects(actor), flavorSrc: src.details?.flavor?.value ?? "", bioSrc: src.details?.biography?.value ?? "",
        source: src.publicationSource ?? "" });
      if (ctx.tab.level) ctx.lv = this.#levelPage(actor);
      return ctx;
    }

    get #canCopy() {
      return game.user.isGM || (!!this.document?.isOwner && !!game.user.can?.("ACTOR_CREATE"));
    }

    #labels() {
      const own = ["Resists", "Vulnerable", "Saves", "Description", "Flavor", "Source", "ChangeLevel", "ChangeLevelText", "Now", "New", "NastierSpecials", "SwitchOn",
        "Attacks", "Abilities", "Other", "ShowPicture", "Mob", "Numbers", "NothingYet", "Up", "Down", "Resources"];
      const shared = ["Level", "Name", "PickPortrait", "HitPoints", "Of", "Hp", "TempShort", "TempHint", "Init", "RollInit", "EscalationDie", "Conditions", "Disengage",
        "EditBtn", "EditDone", "Effects", "Create", "Disabled", "None", "EditItem", "DeleteItem"];
      return { ...Object.fromEntries(shared.map(k => [k, LS(k)])), ...Object.fromEntries(own.map(k => [k, L(k)])) };
    }

    /** The picture: the book's monsters are painted on white, so they are multiplied into the parchment behind them. */
    #figure(actor) {
      const img = actor.img ?? "";
      const cls = /(^|\/)modules\/13th-age/.test(img) ? "book" : /(^|\/)systems\/archmage\//.test(img) ? "token" : isStandIn(img) ? "none" : "";
      return { img, cls, show: cls !== "none" };
    }

    #typeLines(d) {
      const str = d.strength?.value && d.strength.value !== "normal" ? label("creatureStrengths", d.strength.value) : "";
      const role = label("creatureRoles", d.role?.value), role2 = label("creatureRoles", d.roleB?.value);
      const one = [str, str ? lower(role) : role].filter(Boolean).join(" ") + (role2 ? `${role || str ? ", " : ""}${role || str ? lower(role2) : role2}` : "");
      const size = d.size?.value && d.size.value !== "normal" ? label("creatureSizes", d.size.value) : "";
      const types = [d.type?.value, d.typeB?.value].filter(Boolean).map(t => label("creatureTypes", t));
      return [one, [size, ...types].filter(Boolean).map((t, i) => (i ? lower(t) : upper(t))).join(" ")].filter(Boolean);
    }

    #rail(actor, sys, src, canAct) {
      const at = sys.attributes ?? {}, s = src.attributes ?? {};
      const hp = num(at.hp?.value), max = Math.max(1, num(at.hp?.max)), temp = num(at.hp?.temp), half = Math.floor(max / 2);
      const mook = isMook(actor), down = hp <= 0;
      // A mook is staggered with its mob (its mark), not by its own hit points.
      const staggered = !down && (mook ? !!actor.statuses?.has?.("staggered") : hp <= half);
      const mob = mook ? mobCount(actor) : { alive: 0, total: 0 };
      const ed = num(at.escalation?.value);
      return {
        heart: heart(""), mook,
        hp: { value: hp, max, temp, srcValue: s.hp?.value ?? hp, srcTemp: s.hp?.temp ?? temp, srcMax: s.hp?.max ?? max,
          fill: `width:${Math.max(0, Math.min(100, 100 * hp / max))}%`, fillCls: staggered ? "stag" : "", tempW: temp ? `width:${Math.min(100, 100 * temp / max)}%` : "",
          state: down ? L("IsDown") : staggered ? LS("Staggered") : "", note: mook ? L("OneMook") : LS("StaggeredAt", { n: half }) },
        mob: mob.total > 1 ? { text: L("MobUp", mob), pips: mob.total <= 12 ? Array.from({ length: mob.total }, (_, i) => ({ up: i < mob.alive })) : null } : null,
        defs: ["pd", "ac", "md"].map(k => {
          const mk = this._effectSum(actor, `system.attributes.${k}.value`);
          return { key: k, label: k.toUpperCase(), svg: shield(at[k]?.value ?? 0, k === "ac" ? "big" : ""), big: k === "ac", tip: mk.names.join(" · "),
            mk: mk.total ? { cls: mk.total > 0 ? "up" : "dn", text: `${mk.total > 0 ? "▲" : "▼"}${Math.abs(mk.total)}` } : null };
        }),
        init: cog(signed(num(at.init?.mod ?? at.init?.value))),
        resist: sys.details?.resistance?.value ?? "", vuln: sys.details?.vulnerability?.value ?? "",
        ed: { value: ed, zero: ed === 0, text: ed === 0 ? LS("NotInPlay") : upper(LS(ed % 2 ? "Odd" : "Even")) },
        conds: this._conditions(actor, canAct),
        saves: [["easy", 6], ["normal", 11], ["hard", 16]].map(([kind, n]) => ({ kind, n: `${n}+` })),
        disengage: `${11 - num(at.disengageBonus) - num(at.saves?.disengageBonus)}+`
      };
    }

    /* ---------------------------------------- */
    /*  Fight                                    */
    /* ---------------------------------------- */

    async #fight(actor, sys, src, edit, canAct) {
      const sorted = [...actor.items].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
      const o = { edit, canAct, atk: this._effectSum(actor, "system.attributes.attackMod.value"), state: this.#state() };
      const owner = !!actor.isOwner; // a player who may look at the monster doesn't see what the GM prepared for it
      const nastier = i => i.type === "nastierSpecial" || (i.type === "action" && readName(i.name).nastier);
      const all = (list, fn) => Promise.all(list.map(i => fn.call(this, i, o)));
      const out = {
        strip: this.#resources(sys, src, canAct),
        attacks: await all(sorted.filter(i => i.type === "action" && !nastier(i)), this.#attackHTML),
        traits: await all(sorted.filter(i => i.type === "trait"), this.#textHTML),
        nastier: !owner ? [] : await all(sorted.filter(nastier), (i, x) => (i.type === "action" && x.state.on[i.id] ? this.#attackHTML(i, x) : this.#textHTML(i, x))),
        other: await all(sorted.filter(i => !["action", "trait", "nastierSpecial"].includes(i.type)), this.#textHTML),
        numbers: edit ? this.#numbers(src) : null
      };
      out.empty = !out.attacks.length && !out.traits.length && !out.nastier.length;
      return out;
    }

    /** Stoke (dragons) and the free counters, when the monster has them switched on. */
    #resources(sys, src, canAct) {
      const sp = sys.resources?.spendable ?? {}, sps = src.resources?.spendable ?? sp, res = [];
      const name = k => (game.i18n.has(`ARCHMAGE.CHARACTER.RESOURCES.${k}`) ? sysL(`ARCHMAGE.CHARACTER.RESOURCES.${k}`) : upper(k));
      if (sp.stoke?.enabled && is2e()) res.push({ counter: true, value: num(sps.stoke?.current), path: "system.resources.spendable.stoke.current", label: name("stoke") });
      for (const [k, v] of Object.entries(sp)) if (/^custom\d+$/.test(k) && v?.enabled) res.push(this._pool(v.label || name(k), `system.resources.spendable.${k}`, sps[k] ?? v));
      for (const r of res) r.canAct = canAct;
      return res;
    }

    /** What we keep about the monster, merged over the mob's shared part. */
    #state() {
      const f = this.actor.getFlag?.(MODULE_ID, FLAG) ?? {};
      return { on: f.on ?? {}, uses: f.uses ?? {}, group: f.group ?? {}, rolled: f.rolled ?? {} };
    }

    /** The battle, round or turn a use belongs to: spent in another one, it is free again. */
    #period(per) {
      if (!["battle", "round", "turn"].includes(per)) return "-";
      const c = combatFor(this.actor);
      return c?.started ? [c.id, ...(per === "battle" ? [] : [c.round]), ...(per === "turn" ? [c.turn] : [])].join(":") : "none";
    }

    /** A limited use written into one of the hit lines. */
    #limitText(item) {
      return [1, 2, 3, 4, 5].map(k => item.system[`hit${k}`]).find(h => /limited use/i.test(h?.name ?? ""))?.value ?? "";
    }

    /** An item's limited use: { n, per, recharge, spent, left } or null. */
    #use(item, state = this.#state()) {
      const text = item.system.description?.value || this.#limitText(item);
      const use = readUse(text, readName(item.name).group);
      if (!use) return null;
      const kept = state[use.group ? "group" : "uses"][item.id];
      const spent = kept?.key === this.#period(use.per) ? Math.min(use.n, num(kept.n)) : 0;
      return { ...use, spent, left: use.n - spent };
    }

    #useHTML(use, canAct) {
      if (!use) return "";
      const what = L(`Per.${use.per}`, { n: use.n });
      let marks = "";
      for (let i = 0; i < use.n; i++) {
        const on = i < use.left, tip = esc(LS(on ? "Spend" : "Restore").replace(/ \(.*\)$/, ""));
        marks += canAct ? `<button type="button" class="${on ? "l13a-upip on" : "l13a-spentg"}" data-action="useToggle" data-dir="${on ? 1 : -1}" data-tooltip="${tip}" aria-label="${tip}"></button>` : `<span class="${on ? "l13a-upip on" : "l13a-spentg"}"></span>`;
      }
      const back = use.recharge && !use.left && canAct ? `<button type="button" class="l13a-roll" data-action="rechargeUse" data-n="${use.recharge}">${esc(LS("RechargeN", { n: use.recharge }))}</button>` : "";
      return `<span class="l13n-use">${esc(what)}</span><span class="l13a-up2">${marks}${back}</span>`;
    }

    #tools(o) {
      return o.edit ? `<button type="button" class="l13a-ibtn" data-action="itemEdit" data-tooltip="${esc(LS("EditItem"))}" aria-label="${esc(LS("EditItem"))}"><i class="fa-solid fa-pen"></i></button><button type="button" class="l13a-ibtn" data-action="itemDelete" data-tooltip="${esc(LS("DeleteItem"))}" aria-label="${esc(LS("DeleteItem"))}"><i class="fa-solid fa-trash"></i></button>` : "";
    }
    #switch(item, on, o) {
      const what = L(on ? "SwitchOffWhat" : "SwitchOnWhat", { what: readName(item.name).name });
      return `<button type="button" class="l13n-sw${on ? " on" : ""}" data-action="nastier" role="switch" aria-checked="${on}" data-tooltip="${esc(what)}" aria-label="${esc(what)}"${o.canAct ? "" : " disabled"}></button>`;
    }

    /** An attack: its card, always open. */
    async #attackHTML(item, o) {
      const s = item.system, n = readName(item.name), desc = s.description?.value ?? "";
      if (n.divider) return `<div class="l13a-item l13n-or" data-item-id="${item.id}"><span>${esc(upper(n.name.toLowerCase()))}</span>${this.#tools(o)}</div>`;
      if (!s.attack?.value && !s.hit?.value) return this.#textHTML(item, o);
      const use = this.#use(item, o.state), spent = !!use && !use.left;
      const cost = n.trigger ? "" : readAction(`${desc} ${this.#limitText(item)}`, item.name).map(a => label("actionTypesShort", a)).join("+");
      const crit = num(s.critMod?.value);
      const info = [n.trigger ? L("SpecialTrigger") : "", n.range ? L(`Range.${n.range}`) : n.trigger ? "" : L("Range.melee"), crit > 0 ? LS("CritN", { n: `${20 - crit}+` }) : ""].filter(Boolean).join(" · ");
      const lines = [], line = (lab, html) => lines.push(`<div class="l13n-ln">${lab ? `<b>${esc(lab)}:</b> ` : ""}${html}</div>`);
      if (desc && !onlyUse(desc)) line("", await this._enrich(desc));
      if (s.attack?.value) {
        const a = attackParts(s.attack.value, this._rollData);
        const low = o.atk.total < 0 ? `<span class="l13a-dz" data-tooltip="${esc(o.atk.names.join(", "))}">▼</span>` : "";
        const html = await this._enrich(a ? s.attack.value.replace(a.match, "§ATK§") : s.attack.value);
        line(LS("Field.attack"), a ? html.replace("§ATK§", `<span class="l13a-cr">${esc(a.shown)}</span>${low}`) : html);
      }
      if (s.hit?.value) line(LS("Field.hit"), await this._enrich(s.hit.value));
      for (const k of ["hit1", "hit2", "hit3", "hit4", "hit5"]) if (s[k]?.value) line(String(s[k].name ?? "").trim() || LS("Field.special"), await this._enrich(s[k].value));
      if (s.miss?.value) line(LS("Field.miss"), await this._enrich(s.miss.value));
      const kind = !use || ["round", "turn"].includes(use.per) ? "atwill" : use.recharge ? "recharge" : use.per === "battle" ? "battle" : "arc";
      const roll = o.canAct ? `<button type="button" class="l13a-rbtn" data-action="rollMonster" data-tooltip="${esc(LS("Roll"))}" aria-label="${esc(LS("RollWhat", { what: n.name }))}">${SVG.d20}</button>` : "";
      const sw = n.nastier ? this.#switch(item, true, o) : "";
      return `<div class="l13a-item l13n-atk" data-item-id="${item.id}"${o.canAct ? ' draggable="true"' : ""}><div class="l13a-pcw u-${kind}${spent ? " spent" : ""}"><div class="l13a-pc">
        <div class="l13a-pc-h">${sw}<span class="l13a-at${cost ? "" : " none"}">${cost}</span><span class="l13a-t">${esc(n.name)}</span><span class="l13a-us">${info ? `<span>${esc(info)}</span>` : ""}${this.#useHTML(use, o.canAct)}</span><span class="l13a-tools">${this.#tools(o)}${roll}</span></div>
        <div class="l13a-pc-b">${lines.join("")}</div></div></div></div>`;
    }

    /** An ability or a nastier special: its name, its words, and buttons for the rolls in them. */
    async #textHTML(item, o) {
      const s = item.system, n = readName(item.name);
      const special = item.type === "nastierSpecial" || n.nastier, on = !special || !!o.state.on[item.id];
      let raw = String(s.description?.value ?? "");
      if (item.type === "action") raw = [s.attack?.value, s.hit?.value, raw].filter(t => String(t ?? "").trim()).join(" ");
      const link = onlyLink(raw), doc = link ? await linkedDoc(link) : null;
      const table = tableRows(doc?.html ?? raw), rolled = table.length && this.actor.isOwner ? o.state.rolled[item.id] : null;
      if (doc && !table.length && plainText(doc.html).length <= 600) raw = doc.html;
      const right = [];
      let html = rolled ? `<b class="l13a-cr">${num(rolled.n)}.</b> ${await this.#rolledHTML(rolled.html)}` : await this._enrich(raw);
      if (!rolled) html = html.replace(/<button [^>]*l13n-dice[^>]*>(.*?)<\/button>/g, '<span class="l13a-cr">$1</span>'); // they are at the end of the row
      const use = on ? this.#use(item, o.state) : null;
      if (on && o.canAct) {
        if (table.length) right.push(`<button type="button" class="l13n-btn" data-action="rollTable" data-tooltip="${esc(L("TableTip"))}">${esc(rolled ? L("RollAgain") : LS("Roll"))}</button>`,
          rolled ? `<button type="button" class="l13a-ibtn" data-action="clearTable" data-tooltip="${esc(L("ClearTable"))}" aria-label="${esc(L("ClearTable"))}"><i class="fa-solid fa-xmark"></i></button>` : "");
        else {
          const dice = new Set([...raw.matchAll(/\[\[(?:\/+r(?:oll)?\s+)?([^\]]+?)\]\]/g)].map(m => condense(m[1], this._rollData)).filter(f => /\d*d\d/.test(f)));
          for (const f of [...dice].slice(0, 3)) right.push(`<button type="button" class="l13n-btn" data-action="rollFormula" data-formula="${esc(f)}">${esc(LS("RollDice", { dice: times(f) }))}</button>`);
          for (const kind of ownSaves(raw)) right.push(`<button type="button" class="l13n-btn" data-action="save" data-kind="${kind}">${esc(upper(LS("SaveN", { n: { easy: 6, normal: 11, hard: 16 }[kind] })))}</button>`);
        }
      }
      if (use) right.push(`<span class="l13a-us">${this.#useHTML(use, o.canAct)}</span>`);
      const name = o.canAct ? `<button type="button" class="l13n-n" data-action="toChat" data-tooltip="${esc(L("ToChat"))}">${esc(n.name)}</button>` : `<span class="l13n-n">${esc(n.name)}</span>`;
      const text = on ? html : this._fx(item.id, "off", "", html);
      return `<div class="l13a-item l13n-ab u-${use && !["round", "turn"].includes(use.per) ? "battle" : "atwill"}${special ? " sp" : ""}${on ? "" : " off"}${use && !use.left ? " spent" : ""}" data-item-id="${item.id}"${o.canAct ? ' draggable="true"' : ""}>${special ? this.#switch(item, on, o) : ""}<div class="l13n-tx">${name} ${text}</div><div class="l13n-r">${right.join("")}${this.#tools(o)}</div></div>`;
    }

    /** A table's result: the abilities it names, with their texts. */
    async #rolledHTML(html) {
      const uuids = [...new Set([...String(html).matchAll(/@UUID\[([^\]]+)\]/g)].map(m => m[1]))];
      const parts = [await this._enrich(html)];
      for (const uuid of uuids) {
        const doc = await linkedDoc(uuid);
        if (doc?.html) parts.push(await this._enrich(doc.html));
      }
      return parts.join(" ");
    }

    /** The book's texts mark conditions with *stars*: italic here. */
    async _enrich(text, actor) {
      // After the system's own step, which makes a link of a condition it knows.
      return (await super._enrich(text, actor)).replace(/(<[^>]*>)|(\*{1,2})([a-z][^*<>[\]]*)\2/gi, (all, skip, stars, word) => skip ?? `<em>${word}</em>`);
    }

    /** Dice inside an attack's text are buttons; a fixed number stays a number. */
    _rollHTML(formula) {
      const f = condense(formula, this._rollData ?? {});
      if (!this.canAct || !/\d*d\d/.test(f)) return `<span class="l13a-cr">${esc(times(f))}</span>`;
      return `<button type="button" class="l13a-cr l13n-dice" data-action="rollFormula" data-formula="${esc(f)}" data-tooltip="${esc(LS("RollDice", { dice: times(f) }))}">${esc(times(f))}</button>`;
    }

    /** Edit mode: every number and choice that the system's sheet can change. */
    #numbers(src) {
      const at = src.attributes ?? {}, d = src.details ?? {}, sp = src.resources?.spendable ?? {};
      const pick = (path, lab, list, value, none) => ({ path, label: L(`F.${lab}`), options: [...(none ? [["", "–"]] : []), ...Object.entries(CONFIG.ARCHMAGE?.[list] ?? {}).map(([k, v]) => [k, sysL(v)]),
        ...(value && !(value in (CONFIG.ARCHMAGE?.[list] ?? {})) ? [[value, value]] : [])].map(([k, v]) => ({ value: k, label: v, on: (value ?? "") === k })) });
      const n = (path, lab, value) => ({ path, label: lab, value: value ?? 0, number: true });
      const t = (path, lab, value) => ({ path, label: L(lab), value: value ?? "", text: true });
      return {
        fields: [
          pick("system.details.role.value", "role", "creatureRoles", d.role?.value, true), pick("system.details.roleB.value", "roleB", "creatureRoles", d.roleB?.value, true),
          pick("system.details.strength.value", "strength", "creatureStrengths", d.strength?.value || "normal"), pick("system.details.size.value", "size", "creatureSizes", d.size?.value || "normal"),
          pick("system.details.type.value", "type", "creatureTypes", d.type?.value, true), pick("system.details.typeB.value", "typeB", "creatureTypes", d.typeB?.value, true),
          n("system.attributes.ac.value", "AC", at.ac?.value), n("system.attributes.pd.value", "PD", at.pd?.value), n("system.attributes.md.value", "MD", at.md?.value),
          n("system.attributes.init.value", LS("BuildF.init"), at.init?.value), n("system.attributes.disengageBonus", L("F.disengage"), at.disengageBonus)
        ],
        texts: [t("system.details.resistance.value", "Resists", d.resistance?.value), t("system.details.vulnerability.value", "Vulnerable", d.vulnerability?.value)],
        stoke: is2e() && sp.stoke ? { path: "system.resources.spendable.stoke.enabled", on: !!sp.stoke.enabled, label: game.i18n.has("ARCHMAGE.CHARACTER.RESOURCES.stoke") ? sysL("ARCHMAGE.CHARACTER.RESOURCES.stoke") : L("Stoke") } : null,
        custom: Object.entries(sp).filter(([k]) => /^custom\d+$/.test(k)).map(([k, v]) => ({ key: k, enabled: !!v?.enabled, label: v?.label ?? "", max: v?.max ?? 0, path: `system.resources.spendable.${k}` }))
      };
    }

    /* ---------------------------------------- */
    /*  Level                                    */
    /* ---------------------------------------- */

    #levelPage(actor) {
      const from = num(actor._source?.system?.attributes?.level?.value ?? actor.system.attributes?.level?.value);
      const ok = d => d !== 0 && from + d >= 0 && from + d <= 15;
      if (!ok(this._delta)) this._delta = ok(1) ? 1 : -1;
      const d = this._delta, ch = levelChanges(actor, d), s = actor._source?.system?.attributes ?? actor.system.attributes;
      const rows = [[LS("Level"), from, ch.system.level], [LS("HitPoints"), num(s.hp?.max), ch.system.hp], ["AC", num(s.ac?.value), ch.system.ac], ["PD", num(s.pd?.value), ch.system.pd],
        ["MD", num(s.md?.value), ch.system.md], [L("Initiative"), signed(num(s.init?.value)), signed(ch.system.init)]];
      const same = new Set(ch.attacks.flatMap(a => a.pairs.map(p => p[0])));
      const both = pairs => [0, 1].map(i => pairs.map(p => signed(p[i])).join(", "));
      if (same.size === 1) rows.push([L(ch.attacks.length > 1 ? "Attacks" : "Attack"), ...both([ch.attacks[0].pairs[0]])]);
      else for (const a of ch.attacks) rows.push([L("RowOf", { name: a.name, what: lower(LS("Field.attack")) }), ...both(a.pairs)]);
      const what = r => (r.key === "description" ? "" : r.key === "hit" || r.key === "miss" ? lower(LS(`Field.${r.key}`)) : lower(String(r.label ?? "").trim() || LS("Field.special")));
      for (const r of ch.rows) rows.push([what(r) ? L("RowOf", { name: r.name, what: what(r) }) : r.name, r.pairs.map(p => p[0]).join(", "), r.pairs.map(p => p[1]).join(", ")]);
      return { title: L("LevelDelta", { level: from + d, delta: signed(d) }), button: L("MakeCopy", { level: from + d }), rows: rows.map(([l, a, b]) => ({ label: l, now: a, neu: b })),
        canUp: from + d < 15, canDown: from + d > 0, far: Math.abs(d) > 6 ? L("Far") : "",
        left: ch.left.length ? L("Left", { list: ch.left.map(x => `${x.name} (${x.formulas.map(f => (/ (?:damage|hp|hit points)/i.test(f) ? f : times(condense(f, {})))).join(", ")})`).join("; ") }) : "" };
    }

    /** The copy: at full hit points, without conditions and without what we noted about this one. */
    async #copy(delta) {
      const actor = this.actor, ch = levelChanges(actor, delta), data = actor.toObject();
      delete data._id;
      if (actor.pack) data.folder = null;
      data.name = levelName(data.name, delta);
      const at = data.system.attributes;
      for (const k of ["level", "ac", "pd", "md", "init"]) foundry.utils.setProperty(at, `${k}.value`, ch.system[k]);
      foundry.utils.setProperty(at, "hp.max", ch.system.hp);
      foundry.utils.setProperty(at, "hp.value", ch.system.hp);
      foundry.utils.setProperty(at, "hp.temp", 0);
      for (const item of data.items ?? []) for (const [k, v] of Object.entries(ch.items.get(item._id) ?? {})) foundry.utils.setProperty(item, k, v);
      data.effects = (data.effects ?? []).filter(e => !e.statuses?.length && !e.flags?.archmage?.ongoingDamage && !e.flags?.archmage?.duration);
      if (data.flags?.[MODULE_ID]) delete data.flags[MODULE_ID][FLAG];
      return actor.constructor.create(data);
    }

    /* ---------------------------------------- */
    /*  Rendering                                */
    /* ---------------------------------------- */

    async _onRender(context, options) {
      await super._onRender(context, options);
      const el = this.element;
      if (!el) return;
      el.querySelector(".l13n-pic img")?.addEventListener("error", ev => ev.target.remove());
      // A special that is switched off shows two lines; a click opens the rest.
      for (const fx of el.querySelectorAll(".l13n-ab.off .l13a-fx")) {
        const inner = fx.firstElementChild, lh = parseFloat(getComputedStyle(inner).lineHeight) || 21;
        if (inner.scrollHeight > 2 * lh + 3) fx.classList.add("long", ...(fx.classList.contains("opened") ? [] : ["clip"]));
      }
    }

    /* ---------------------------------------- */
    /*  Actions                                  */
    /* ---------------------------------------- */

    async #spend(item, dir) {
      const use = this.#use(item);
      if (!use) return;
      const n = Math.max(0, Math.min(use.n, use.spent + dir));
      if (n === use.spent) return;
      // The mob's shared use belongs to the sidebar actor: each of its tokens reads it from there.
      const holder = (use.group && this.actor.isToken && game.actors?.get?.(this.actor.id)) || this.actor;
      await holder.setFlag(MODULE_ID, FLAG, { [use.group ? "group" : "uses"]: { [item.id]: { n, key: this.#period(use.per) } } });
    }

    /** Rolls to the chat as this monster; a hidden one's only to the GMs. */
    async #post(roll, flavor, gmOnly = false) {
      const token = this.actor.token ?? this.actor.getActiveTokens?.(false, true)?.[0];
      const data = { speaker: ChatMessage.getSpeaker({ actor: this.actor, token }), flavor: esc(flavor) };
      const secret = gmOnly || token?.hidden;
      if (secret) data.whisper = gmIds();
      // The mode as well: Foundry otherwise applies the one picked in the chat, and "Public" empties the whisper list.
      return roll.toMessage(data, secret ? { messageMode: "gm" } : {});
    }

    static #onPicture() {
      const Popout = foundry.applications.apps?.ImagePopout;
      if (Popout && this.actor.img) new Popout({ src: this.actor.img, window: { title: this.actor.name } }).render(true);
    }
    static #onRoll(event, target) {
      const item = this._itemOf(target);
      if (!item || !this.canAct) return;
      // Synchronous: the system reads the click's Alt / Shift from the global event.
      const done = item.roll?.();
      Promise.resolve(done).then(message => message && this.#spend(item, 1)).catch(err => error("Could not note the use.", err));
    }
    static #onToChat(event, target) { if (this.canAct) this._itemOf(target)?.roll?.(); }
    static async #onFormula(event, target) {
      if (!this.canAct) return;
      const item = this._itemOf(target);
      await this.#post(await new Roll(target.dataset.formula).evaluate(), item ? readName(item.name).name : this.actor.name);
    }
    static async #onUse(event, target) {
      const item = this._itemOf(target);
      if (item && this.canAct) await this.#spend(item, num(target.dataset.dir));
    }
    static async #onRecharge(event, target) {
      const item = this._itemOf(target), need = num(target.dataset.n);
      if (!item || !this.canAct) return;
      const roll = await new Roll("1d6").evaluate(), ok = roll.total >= need;
      await this.#post(roll, L(ok ? "Recharged" : "NotRecharged", { name: readName(item.name).name, n: need }), true);
      if (ok) await this.#spend(item, -1);
    }
    static async #onNastier(event, target) {
      const item = this._itemOf(target);
      if (item && this.canAct) await this.actor.setFlag(MODULE_ID, FLAG, { on: { [item.id]: !this.#state().on[item.id] } });
    }
    /** The GM's own roll: the table's result is prepared in secret and stays on the sheet. */
    static async #onTable(event, target) {
      const item = this._itemOf(target);
      if (!item || !this.canAct) return;
      const raw = item.system.description?.value ?? "", link = onlyLink(raw);
      const rows = tableRows(link ? (await linkedDoc(link))?.html : raw);
      if (!rows.length) return;
      const roll = await new Roll(`1d${rows.length}`).evaluate();
      await this.#post(roll, L("RolledOn", { name: readName(item.name).name }), true);
      await this.actor.setFlag(MODULE_ID, FLAG, { rolled: { [item.id]: { n: roll.total, html: rows[roll.total - 1] } } });
    }
    static async #onClearTable(event, target) {
      const item = this._itemOf(target);
      if (item && this.canAct) await this.actor.setFlag(MODULE_ID, FLAG, { rolled: { [item.id]: null } });
    }
    static #onLevelStep(event, target) {
      const dir = num(target.dataset.dir), next = this._delta + dir;
      this._delta = next === 0 ? dir : next;
      this._redraw();
    }
    static async #onLevelCopy(event, target) {
      if (!this.#canCopy) return;
      target.disabled = true; // one click, one copy
      try {
        const copy = await this.#copy(this._delta);
        if (copy) {
          ui.notifications?.info(L("Copied", { name: copy.name }));
          copy.sheet?.render(true);
        }
      } finally { target.disabled = false; }
    }
  }
  SheetClass = LucD20ArchmageMonsterSheet;
  return SheetClass;
}

const kit = sheetKit(sheetClass, "npc", "LUCD20.Archmage.Sheet.Label");

defineFeature({
  id: "archmageNpcSheet",
  category: "archmage",
  systems: ["archmage"],
  scope: "world",
  defaultEnabled: true,
  enable(feature) {
    if (!kit.register()) return;
    let timer = null, which = [];
    const soon = (test = () => true) => {
      which.push(test);
      clearTimeout(timer);
      timer = setTimeout(() => { const tests = which; which = []; kit.rerender(a => tests.some(t => t(a))); }, 80);
    };
    for (const hook of ["createCombat", "updateCombat", "deleteCombat"]) feature.on(hook, () => soon());
    // A mob's count changes with the other mooks' tokens; its shared uses with the sidebar actor.
    const mob = doc => { if (isMook(doc.actor)) soon(a => a.id === doc.actorId); };
    for (const hook of ["createToken", "updateToken", "deleteToken"]) feature.on(hook, mob);
    feature.on("updateActor", actor => { if (isMook(actor) || !actor.isToken) soon(a => a !== actor && a.id === actor.id); });
    feature.onCleanup(() => clearTimeout(timer));
    feature.onCleanup(() => kit.unregister());
  }
});
