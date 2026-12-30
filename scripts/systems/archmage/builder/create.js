/**
 * 13th Age 2e character builder: from a finished state to an actor (PLAN §35). The items are copies out of the owner's
 * installed module `13th-age-core-2e`, corrected and filled in for this hero. What Foundry does with them was checked
 * in the owner's world (PLAN §35, "Foundry facts").
 *
 * Runs on the active GM's client (players can't create actors): `executeAsGM("archmageBuilderCreate", {state})`.
 */
import { MODULE_ID, localize } from "../../../core/constants.js";
import { CORE, CLASSES, PATCHES, ICONS } from "./data.js";
import * as R from "./rules.js";

const { I } = R;
const get = (o, p) => p.split(".").reduce((x, k) => x?.[k], o);
const set = (o, p, v) => { const k = p.split("."), last = k.pop(); let x = o; for (const q of k) x = x[q] ??= {}; x[last] = v; };
const L = (k, d) => localize(`LUCD20.Archmage.Builder.${k}`, d);

/* -------------------------------------------- */
/*  The library: the module's entries by id      */
/* -------------------------------------------- */

const found = new Map(); // id → source object
let where = null; // id → pack

export const corePacks = () => [...(game.packs ?? [])].filter(p => p.collection?.startsWith(`${CORE}.`) && p.documentName === "Item");
export const hasCore = () => corePacks().length > 0;
export const uuidOf = id => (where?.get(id) ? `Compendium.${where.get(id).collection}.Item.${id}` : "");

/** Read the packs' entries with these ids once; missing ones are simply absent from the library. */
export async function loadItems(ids) {
  if (!where) {
    const map = new Map();
    await Promise.all(corePacks().map(async p => { for (const e of await p.getIndex()) if (!map.has(e._id)) map.set(e._id, p); }));
    where = map;
  }
  const want = new Map();
  for (const id of new Set(ids)) {
    if (!id || found.has(id) || !where.has(id)) continue;
    const p = where.get(id);
    want.set(p, [...(want.get(p) ?? []), id]);
  }
  await Promise.all([...want].map(async ([p, list]) => {
    for (const d of await p.getDocuments({ _id__in: list })) found.set(d.id ?? d._id, patch(d.toObject()));
  }));
  return found;
}
export const lib = id => found.get(id) ?? null;

/** Correct the packs' known faults on a copy, only where the faulty value is still there. */
export function patch(src) {
  for (const p of PATCHES) {
    if (p.item !== src._id) continue;
    const now = get(src, p.path);
    if (p.find) { if (typeof now === "string" && now.includes(p.find)) set(src, p.path, now.replace(p.find, p.to)); continue; }
    if (p.onlyIf && get(src, p.onlyIf[0]) !== p.onlyIf[1]) continue;
    if (p.when === "*" ? now : p.when === null ? now === null || now === undefined : now === p.when) set(src, p.path, p.to);
  }
  return src;
}

/* -------------------------------------------- */
/*  One item for this hero                       */
/* -------------------------------------------- */

/** Change the formulas ([[…]]) of a text only. */
const inRolls = (text, fn) => String(text).replace(/\[\[([\s\S]*?)\]\]/g, (_, f) => `[[${fn(f)}]]`);
function eachText(system, fn) {
  for (const [k, f] of Object.entries(system)) {
    if (k === "feats") { for (const x of Object.values(f ?? {})) if (typeof x?.description?.value === "string") x.description.value = fn(x.description.value, k); }
    else if (f && typeof f === "object" && typeof f.value === "string" && f.value.includes("[[")) f.value = fn(f.value, k);
  }
}
const BASIC = { bard: "Hz5TMqv3zrgpntNw", ranger: "z3WWTf4k0nY2DAZd", wizard: "SdrZFwVi1VFFVUhz", rogue: "kcE34CqpSCkjVu4X" };
const TWO_WEAPON = "zAGx4wpTLQG4pMwI", RAGING_STRIKE = "meB7hvmfMLUSRsBE", RAGING_THROW = "pyPLstWWUs7ETJou";
const WEAPON_SPELLS = ["BvFWuyGPkpjt1tWU", "ibDM5YveB8SIR67J", "jxGmEiuHN5zLFok1"];
const STEADY_IRON = "TKEoWzh00bhTOAeL", COUNTER_MAGIC = "PDG9rnNs94PlSQ6m", JUSTICE = "GbLdaDsZrJCFomDZ", TRACKER = "ZqUfIem7qHR2QYv9", SOCIAL = "ED9zTG6N7wrSKjQf";
const RIFFS = ["90Bdz8rjyasl0ykn", "qxfxAHi05T6srLUF", "cNMLQwUwmuHu7ifs", "XeOJA2MhmGB7YURE", "J6etSDmglYVgfUMT", "tHVPTPYvF7QqMKMb"];
const isRangedBasic = src => /@wpn\.r\.dice/.test(src.system.hit?.value ?? "") && /Basic Ranged/i.test(src.name ?? "");

/**
 * The hero's copy of an entry: formulas for this hero, feats ticked, uses filled. `entry` is one of R.itemsOf(s);
 * also used to show the entry in the window (then with the same numbers the sheet will give).
 */
export function tune(source, entry, s) {
  const src = structuredClone(source);
  const sys = src.system, id = entry.item, m = R.modsOf(s), pen = s.cls ? R.penalties(s) : null;
  const sub = (from, to) => eachText(sys, t => inRolls(t, f => f.replace(from, to)));
  const cpick = g => s.picks[`${s.cls}.${g}`]?.[0];

  // A borrowed spell: the hero's ability instead of the spell's own
  if (entry.swap) sub(new RegExp(`@(?:${entry.swap.from.join("|")})\\.(mod|dmg)`, "g"), `@${entry.swap.to}.$1`);
  // "Strength or Dexterity", "Strength or Wisdom": the one this hero chose
  const either = (a, b, chosen) => sub(new RegExp(`max\\(\\s*@${a}\\.(mod|dmg)\\s*,\\s*@${b}\\.\\1\\s*\\)`, "g"), `@${chosen}.$1`);
  if ((s.cls === "bard" || s.cls === "ranger") && (id === BASIC[s.cls] || id === TWO_WEAPON) && cpick("melee")) either("str", "dex", cpick("melee"));
  if (WEAPON_SPELLS.includes(id) && s.cls === "cleric" && cpick("way")) either("str", "wis", cpick("way") === "armor" ? "str" : "wis");
  if (WEAPON_SPELLS.includes(id) && entry.swap) either("str", entry.swap.to, entry.swap.to);

  if (s.cls === "wizard" && R.talentsOf(s).includes("mental-phenomenon") && sys.attack?.value) {
    if (id === BASIC.wizard) sys.attack.value = sys.attack.value.replace("@str.mod", "@int.mod");
    else if (isRangedBasic(src)) sys.attack.value = sys.attack.value.replace("@dex.mod", "@int.mod");
  }
  const gear = s.cls ? R.gearOf(s) : null;
  if (gear?.ranged.startsWith("thrown") && R.thrownStr(s) && isRangedBasic(src)) sys.hit.value = sys.hit.value.replace("@dex.dmg", "@str.dmg");
  if (s.cls === "barbarian") {
    if (R.talentsOf(s).includes("heavy-iron") && gear.armor === "heavy" && [RAGING_STRIKE, RAGING_THROW].includes(id) && sys.critMod?.value === "+4") sys.critMod.value = "+2";
    if (R.talentsOf(s).includes("two-hander") && id === RAGING_STRIKE && R.handsOf(gear.melee) === 2) sys.hit.value = sys.hit.value.replace("@wpn.m.dice ", "@wpn.m.diceLrg ");
  }
  // Weapon penalties belong to the attack roll only (armor and shield are in the sheet's own attack modifier)
  if (pen && sys.attack?.value) {
    for (const [k, v] of [["m", pen.melee], ["r", pen.ranged], ["a", pen.spells], ["d", pen.spells]]) {
      if (v) sys.attack.value = inRolls(sys.attack.value, f => f.replace(`@atk.${k}.bonus`, `@atk.${k}.bonus - ${-v}`));
    }
  }
  // Feats
  const has = item => !!item && R.hasFeat(s, item);
  const ticked = new Set([...s.feats, ...R.freeFeats(s)].filter(f => f.item === id).map(f => f.key));
  const parentFeat = entry.parentItem && [...s.feats].some(f => f.item === entry.parentItem) && R.INSTRUMENTS.some(k => CLASSES.bard.talents.find(t => t.id === k).item === entry.parentItem);
  for (const [k, f] of Object.entries(sys.feats ?? {})) {
    const on = ticked.has(k) || (parentFeat && (f.tier?.value ?? "adventurer") === "adventurer");
    if (f.isActive) f.isActive.value = on; else f.isActive = { type: "Boolean", value: on };
  }
  // Feats that change a number the entry's own text tells the player to edit
  const edit = (field, fn) => { const f = sys[field]; if (f && typeof f.value === "string") f.value = fn(f.value); };
  const more = (field, add) => { const f = (sys[field] ??= {}); f.value = f.value ? `${f.value}${add}` : add; };
  if (s.cls === "barbarian" && has(I.grim) && (/Basic (Melee|Ranged) Attack/i.test(src.name) || [RAGING_STRIKE, RAGING_THROW].includes(id))) more("critMod", "+@grimDeterminationBonus");
  if (id === "bZAm5s0BJuCKWDUq" && has(id)) edit("target", v => v.replace("[[1d3]]", "[[1d4 + 1]]")); // Soundburst
  if (id === "UooytFTaQPEnL5DS" && has(id)) edit("target", v => v.replace("[[1d3]]", "[[1d3 + 1]]")); // Mana Storm
  if (id === "M6faYl775ajWCeBP" && has(id)) more("critMod", "+1"); // Force Salvo
  if (id === "jxGmEiuHN5zLFok1" && has(id)) more("critMod", "+2"); // Mark of Enmity
  if (id === "lonsk12J4NseZU1l" && has(id)) { edit("attack", v => v.replace("+ @std", "+ @std + @atk.m.bonus")); edit("hit", v => v.replace("+ @dex.dmg", "+ @dex.dmg + @atk.m.bonus")); } // Flying Blade
  if (id === "LX61ui921EHxNv7s" && has(id)) edit("attack", v => v.replace("+ @std", "+ @std + @atk.m.bonus")); // Shadow Walk
  // God-Touched and Voice of Song with the feat: the weapon is the holy or arcane item
  if (entry.swap && s.cls === "paladin" && has(entry.parentItem)) eachText(sys, t => inRolls(t, f => f.replace(/@atk\.[ad]\.bonus/g, "@atk.m.bonus")));
  // Uses that feats and talents add
  const uses = (n, field = "Quantity") => { (sys[`max${field}`] ??= {}).value = n; };
  const second = (n) => { (sys.powerUsageSecondary ??= {}).value = "daily"; (sys.maxQuantitySecondary ??= {}).value = String(n); (sys.quantitySecondary ??= {}).value = n; };
  if (id === I.lethalHunter && has(id)) second(2);
  if (id === COUNTER_MAGIC && has(id)) second(1);
  // With an instrument's feat all its songs have theirs (parentFeat)
  if (has(id) || parentFeat) {
    const n = { [JUSTICE]: 2, [I.layOnHands]: 2, [STEADY_IRON]: 2, [I.utility]: 2, rSpYhNTdsGQk3e7i: 2, DBbMGjtnnfaSuQXg: 2, tlCzLXFE4mgL7Xv0: 3 }[id]; // … Eminence, Easy Listening, Heavy Drumming
    if (n) uses(n);
    const again = { PHtnVdwLTpW8WUat: 6, Ugmr0RmnHqX2UOLY: 11 }[id]; // Befuddle, Song of Heroes
    if (again) (sys.recharge ??= {}).value = again;
  }
  if (id === "0jFMDNdUaTZUBntc") uses(2); // Mutato: twice per arc in the book, once in the pack
  if ((id === TRACKER || id === SOCIAL) && has(id) && !(id === SOCIAL && s.cls !== "bard")) uses(Number(sys.maxQuantity?.value ?? 3) + 1);
  if (RIFFS.includes(id) && s.cls === "bard" && cpick("melee") === "str") second(1);
  if (id === I.smite && R.talentsOf(s).includes("evil-way")) (sys.maxQuantitySecondary ??= {}).value = "[[@cha.mod + 1]]";
  if (id === I.heal && s.cls === "ranger") uses(1);
  // The companion's special attack: how often depends on the animal
  if (id === "R5EGmuhxfs5wpdHK") {
    const kind = cpick("compKind"), savage = R.hasFeat(s, "GejfQJR12R4D86A8", "3") ? 2 : 0;
    if (kind === "boar") { sys.powerUsage.value = "daily"; uses(String(1 + savage)); }
    else {
      if (kind === "panther") sys.powerUsage.value = "once-per-battle";
      else if (["eagle", "fox", "snake"].includes(kind)) (sys.recharge ??= {}).value = 11;
      if (savage) second(savage);
    }
    if (["boar", "panther"].includes(kind) && sys.recharge) sys.recharge.value = null;
  }
  const data = R.rollDataOf(s);
  for (const [max, now] of [["maxQuantity", "quantity"], ["maxQuantitySecondary", "quantitySecondary"]]) {
    const v = sys[max]?.value;
    if (v === undefined || v === null || v === "" || !sys[now]) continue;
    const n = resolve(v, data);
    if (n !== null) sys[now].value = Math.max(0, n);
  }
  // Damage tables
  if (s.cls === "rogue" && sys.rollTable !== undefined && !R.talentsOf(s).includes("both-styles-now")) {
    const table = { sneak: "Sneak Attack Damage (2e)", rush: "Rush Attack Damage (2e)" }[cpick("style")];
    if (table && /@wpn\.m\.dice/.test(sys.hit?.value ?? "") && /vs\. AC/.test(sys.attack?.value ?? "")) sys.rollTable.value = table;
  }
  if (id === BASIC.ranger && R.talentsOf(s).includes("sword-way") && sys.rollTable) sys.rollTable.value = "Sword Way Damage";
  return src;
}
function resolve(v, data) {
  const f = String(v).replace(/\[\[|\]\]/g, "").replace(/@([\w.]+)/g, (_, p) => { const x = get(data, p); return typeof x === "number" ? `(${x})` : "0"; });
  if (!/^[\d+\-*/().\s]+$/.test(f)) return null;
  try { const n = Function(`"use strict";return (${f});`)(); return Number.isFinite(n) ? Math.floor(n) : null; } catch { return null; }
}

/* -------------------------------------------- */
/*  The actor                                    */
/* -------------------------------------------- */

const REL = { p: "Positive", c: "Conflicted", n: "Negative" };
const esc = t => Handlebars.escapeExpression(String(t ?? ""));
export const className = s => L(`Class.${s.cls}.Name`);
export const iconLabel = i => (i.id === "the-three" ? i.name : i.name.replace(/^The /, ""));

/** What goes on the sheet, as { system, flags }. */
export function sheetData(s) {
  const n = R.numbers(s), g = n.gear, c = CLASSES[s.cls], kin = R.kinOf(s), T = R.talentsOf(s);
  const v = x => ({ value: x });
  const attributes = {
    level: v(1),
    ac: { base: n.acBase + n.acShield + n.acDual }, pd: { base: n.pdBase }, md: { base: n.mdBase },
    hp: { base: c.hp, extra: n.hpExtra, value: n.hp },
    recoveries: { base: n.rec, dice: /^\d/.test(n.die) ? "d12" : n.die, // the sheet puts the level before the die, so it can't hold 2d6 (Review says so)
      value: n.rec },
    init: v(n.initExtra), disengageBonus: n.disengage, attackMod: v(n.pen.all),
    weapon: { melee: { dice: n.melee, shield: g.shield, dualwield: g.dual, twohanded: g.twoHanded }, ranged: { dice: n.ranged } }
  };
  attributes.saves = { deathFails: { maxOverride: n.deathFails } };
  const backgrounds = {}, icons = {};
  for (let i = 0; i < 8; i++) { const b = s.bgs[i]; backgrounds[`bg${i + 1}`] = { name: v(b?.name.trim() ?? ""), bonus: v(b?.pts ?? 0), isActive: v(i < 4 || !!b) }; }
  const mine = ICONS.filter(i => s.icons[i.id]?.n);
  for (let i = 0; i < 5; i++) {
    const x = mine[i], r = x && s.icons[x.id];
    icons[`i${i + 1}`] = { name: v(x ? iconLabel(x) : ""), relationship: v(r ? REL[r.t] : ""), bonus: v(r?.n ?? 0), isActive: v(i < 3 || !!x) };
  }
  const frenzy = T.includes("building-frenzy");
  const resources = {
    perCombat: { momentum: { enabled: s.cls === "fighter" }, bravado: { enabled: s.cls === "rogue" } },
    spendable: { custom1: frenzy ? { label: L("Frenzy"), current: 0, max: 12, enabled: true, rest: "quick" } : { label: "", current: 0, max: 0, enabled: false, rest: "none" } }
  };
  const flags = {
    overridePowerLevel: ["bard", "cleric", "paladin", "ranger", "sorcerer", "wizard"].includes(s.cls) && !T.includes("touch-of-chaos"),
    strongRecovery: R.hasFeat(s, I.strongRecovery), initiativeAdv: R.kinPowers(s).some(p => p.id === "quick-to-fight"),
    grimDetermination: s.cls === "barbarian", dexToCha: n.acDex === "cha", dexToInt: s.cls === "wizard" && T.includes("mental-phenomenon"),
    showTriggersTab: s.cls === "bard" || T.includes("flexible-attack"), hideEmptyPowerGroups: true
  };
  return {
    system: {
      abilities: Object.fromEntries(R.AB.map(k => [k, v(R.scoreOf(s, k))])), attributes, backgrounds, icons, resources,
      details: { class: v(className(s)), race: v(kin.name), out: v(s.out.trim() ? `<p>${esc(s.out.trim())}</p>` : "") }
    },
    flags
  };
}

/** The items to create, in order, each with `flags.<module>.builder.{n, parent}` for linking them afterwards. */
export async function itemData(s) {
  const list = R.itemsOf(s);
  await loadItems(list.map(x => x.item));
  const missing = [], out = [];
  list.forEach((entry, n) => {
    const src = lib(entry.item);
    if (!src) { missing.push(entry.item); return; }
    const parentItem = entry.parent === null ? null : list[entry.parent].item;
    const d = tune(src, { ...entry, parentItem }, s);
    delete d._id; delete d.folder; delete d.ownership;
    d.sort = (n + 1) * 1000;
    d.system.children = [];
    d._stats = { ...(d._stats ?? {}), compendiumSource: uuidOf(entry.item) };
    (d.flags ??= {})[MODULE_ID] = { builder: { n, parent: entry.parent } };
    out.push(d);
  });
  const gear = R.gearOf(s), sort = i => (list.length + 1 + i) * 1000;
  const names = [L(`Armor.${gear.armor}`), gear.shield ? L("Gear.Shield") : "", weaponName(s, gear.melee), gear.dual ? L("Gear.SecondWeapon") : "", weaponName(s, gear.ranged)];
  if (gear.armor === "none") names[0] = "";
  const potion = (await loadItems([POTION])).get(POTION);
  const extras = names.filter(Boolean).map(name => ({ name, type: "loot", system: { description: { value: "" }, quantity: { value: 1 } } }));
  if (potion) { const p = structuredClone(potion); delete p._id; delete p.folder; delete p.ownership; p._stats = { ...(p._stats ?? {}), compendiumSource: uuidOf(POTION) }; extras.push(p); }
  extras.forEach((d, i) => { d.sort = sort(i); (d.flags ??= {})[MODULE_ID] = { builder: { n: -1, parent: null } }; out.push(d); });
  return { items: out, missing };
}
/** "Longsword, battleaxe, …" for a weapon cell; the wizard's and sorcerer's staff counts as small. */
export function weaponName(s, cell) {
  if (!cell) return "";
  const caster = (s.cls === "wizard" || s.cls === "sorcerer") && /^melee-[sl]2$/.test(cell);
  return L(`Weapon.${cell}${caster ? "-caster" : ""}`);
}

const flat = (o, prefix) => Object.entries(o).reduce((a, [k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? { ...a, ...flat(v, `${prefix}.${k}`) } : { ...a, [`${prefix}.${k}`]: v }), {});

/**
 * Make the hero (GM's client only), or bring an existing one in line with its changed state (its owner's client).
 * Returns { uuid, name, missing: number of entries the module didn't have }.
 */
export async function createHero(raw, { ownerId = null, actor = null } = {}) {
  const s = R.repair(raw);
  const blocked = R.blockers(s);
  if (blocked.length) throw new Error(L("Error.NotReady"));
  if (!hasCore()) throw new Error(L("NoCore"));
  const { items, missing } = await itemData(s);
  // A finished hero keeps what it has when the module can't give everything
  if (actor && missing.length) throw new Error(L("Error.Entries", { n: missing.length }));
  const { system, flags } = sheetData(s);
  // As text: Foundry merges objects in flags, so a point taken off an icon would come back.
  const keep = JSON.stringify(s);
  const name = s.name.trim(), img = s.img || "";
  let hero = actor;
  if (hero) {
    const potion = uuidOf(POTION);
    const old = hero.items.filter(i => i.flags?.[MODULE_ID]?.builder && i._stats?.compendiumSource !== potion).map(i => i.id);
    const token = hero.prototypeToken ?? {}, custom = hero.system?.resources?.spendable?.custom1;
    // A resource the player set up themselves stays, unless the hero's own Frenzy needs the place
    if (!system.resources.spendable.custom1.enabled && custom?.label !== L("Frenzy")) delete system.resources.spendable.custom1;
    // The potion was handed out when the hero was made
    const fresh = items.filter(i => i._stats?.compendiumSource !== potion);
    // New entries first: if that fails, the hero still has the old ones
    await hero.createEmbeddedDocuments("Item", fresh);
    if (old.length) await hero.deleteEmbeddedDocuments("Item", old);
    await hero.update({
      name, ...(img ? { img } : {}), "system.details.class.value": system.details.class.value,
      ...(token.name === hero.name ? { "prototypeToken.name": name } : {}), ...(img && token.texture?.src === hero.img ? { "prototypeToken.texture.src": img } : {})
    });
  } else {
    const ownership = { default: 0, ...(ownerId ? { [ownerId]: 3 } : {}) };
    hero = await Actor.create({
      name, type: "character", ...(img ? { img } : {}), system, items, ownership,
      flags: { archmage: flags, [MODULE_ID]: { builder: keep } },
      prototypeToken: { name, actorLink: true, disposition: 1, ...(img ? { texture: { src: img } } : {}) }
    });
    if (!hero) throw new Error(L("Error.NotMade"));
  }
  // The system may fill its own class numbers when the class is set: ours go in after it.
  try {
    await hero.update({ ...flat(system, "system"), ...Object.fromEntries(Object.entries(flags).map(([k, v]) => [`flags.archmage.${k}`, v])), [`flags.${MODULE_ID}.builder`]: keep });
    await linkItems(hero);
  } catch (err) {
    // No half-made hero stays behind, or a second try would leave two
    if (!actor) await hero.delete().catch(() => {});
    throw err;
  }
  if (!actor) await addCompanion(hero).catch(e => { console.error(e); missing.push("companion"); });
  return { uuid: hero.uuid, name, missing: missing.length };
}

/** Items that belong together (a talent and its powers) point at each other's copies on this hero. */
async function linkItems(hero) {
  const byN = new Map(), kids = new Map();
  for (const i of hero.items) {
    const b = i.flags?.[MODULE_ID]?.builder;
    if (!b || b.n < 0) continue;
    byN.set(b.n, i);
    if (b.parent !== null && b.parent !== undefined) kids.set(b.parent, [...(kids.get(b.parent) ?? []), i.uuid]);
  }
  const updates = [...kids].filter(([n]) => byN.has(n)).map(([n, children]) => ({ _id: byN.get(n).id, "system.children": children }));
  if (updates.length) await hero.updateEmbeddedDocuments("Item", updates);
}

/* -------------------------------------------- */
/*  The ranger's animal companion                */
/* -------------------------------------------- */

const COMPANION = "06g70t4X3ybk3TqJ"; // level 1
const POTION = "Chq1ubaQsp0MTXue";
const companionKind = hero => { try { const s = R.repair(JSON.parse(hero.flags[MODULE_ID].builder)); return R.talentsOf(s).includes("animal-companion") ? s.picks["ranger.compKind"]?.[0] ?? null : null; } catch { return null; } };
/** Whether the hero's animal still has to be made. */
export const needsCompanion = hero => { const kind = companionKind(hero); return !!kind && ![...(game.actors ?? [])].some(a => a.flags?.[MODULE_ID]?.companionOf === hero.uuid && a.flags[MODULE_ID].kind === kind); };
/** Make it, for the hero's owners. All it needs is read from the hero. GM's client only. */
export async function addCompanion(hero) {
  if (!needsCompanion(hero)) return;
  await makeCompanion(R.repair(JSON.parse(hero.flags[MODULE_ID].builder)), hero);
}
async function makeCompanion(s, hero) {
  const pack = [...game.packs].find(p => p.collection?.startsWith(`${CORE}.`) && p.documentName === "Actor" && p.index?.has?.(COMPANION))
    ?? game.packs.get(`${CORE}.companions-2e`);
  const doc = await pack?.getDocument(COMPANION);
  if (!doc) throw new Error("The level 1 animal companion is not in the module.");
  const d = doc.toObject();
  const kind = s.picks["ranger.compKind"][0], def = s.picks["ranger.compDef"][0];
  const mine = new RegExp(kind, "i");
  const kinds = new RegExp(R.COMPANIONS.join("|"), "i");
  // Of the list "pick one", only this animal's advantage and special attack stay. ("Wolf" ≠ "Wolverine" in the bear's name.)
  d.items = d.items.filter(i => {
    if (/^Pick one/i.test(i.name)) return false;
    const which = /^\[?([^\]('’]*)/.exec(i.name)?.[1] ?? "";
    return !kinds.test(which) || mine.test(which);
  });
  d.items.forEach(i => delete i._id);
  delete d._id; delete d.folder;
  const label = L(`Companion.${kind}`);
  d.name = L("CompanionName", { hero: hero.name, animal: label });
  const a = d.system.attributes;
  if (def === "md") { const x = a.pd.value; a.pd.value = a.md.value; a.md.value = x; }
  const tough = R.hasFeat(s, "GejfQJR12R4D86A8", "4") ? 1 : 0;
  const hp = { 0: 6, 1: 8, 2: 10, 3: 12 }[1 + tough + (kind === "bear" ? 1 : kind === "eagle" ? -1 : 0)];
  a.hp.value = a.hp.max = hp;
  d.ownership = { ...(hero.ownership ?? {}), default: 0 };
  d.prototypeToken = { ...(d.prototypeToken ?? {}), name: d.name, disposition: 1 };
  (d.flags ??= {})[MODULE_ID] = { companionOf: hero.uuid, kind };
  await Actor.create(d);
}
