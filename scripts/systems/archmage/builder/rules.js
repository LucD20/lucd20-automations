/**
 * 13th Age 2e character builder: the rules of making a level 1 hero (PLAN §35), as pure functions of the builder's
 * state. No Foundry, no text: labels are keys the window looks up. Tested outside Foundry (tools/harness/tests).
 *
 * State (plain JSON, kept in the user's flag): { v, id, step, cls, kin, picks: {groupKey: [option ids]},
 *   ab: {mode, base: {str: n|null…}, pool: [rolled], plus: [2 keys]}, feats: [{item, key}], out, bgs: [{name, pts}],
 *   icons: {id: {t: "p"|"c"|"n", n}}, gear: {class: {armor, shield, melee, dual, ranged}}, name, img, later: [step ids] }
 */
import { CLASSES, KINS, UNIVERSAL, FAMILIAR, ICONS, FEATS, CHILDREN } from "./data.js";

export const STEPS = ["cls", "kin", "ab", "tal", "pow", "feat", "out", "bg", "ico", "gear", "rev"];
export const AB = ["str", "con", "dex", "int", "wis", "cha"];
export const SETS = { array: [17, 15, 14, 13, 12, 10], even: [15, 15, 15, 14, 14, 12] };
export const BUY = { points: 28, cost: { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 6, 15: 8, 16: 10, 17: 13, 18: 16 } };
export const BG = { points: 8, max: 5, min: 2 };
export const ICON_POINTS = 3;
export const ICON_CAPS = { heroic: { p: 3, c: 3, n: 1 }, ambiguous: { p: 3, c: 3, n: 2 }, villainous: { p: 1, c: 2, n: 2 } };

/** Items the rules below name. */
export const I = {
  layOnHands: "9LFbonZEIYyOGSXL", smite: "CDxDWlX82Pv972Yn", lethalHunter: "dW6NifEzHchNSZnX", skirmisher: "3WCZ392Vetto7MqP",
  rush: "OJ4gTsnTRjRlN9C0", sneak: "6AZQTHOfzC6IDgTp", thiefsStrike: "eqDVBkExsbeGzb4t", skulduggery: "cdJvRFSKbQBMKjab",
  twoWeaponsRogue: "bbpp6G3VrikeXq9v", cantrips: "ef4pg2kLcMzonPUJ", cantripMastery: "csX1zWgNKGF2gp2C",
  mmFeat: "V2inefDGd6hF4NUI", mmSpell: "E5IFctAPF2UMtsEj", utility: "NclZyPC6fLHp8Tia", gatherPower: "04fzzpgxjAZSIap2",
  surgeShield: "hgkiZtwWCB70Rl2A", heal: "5Xy1d5AAhiR34ed7", overture: "79qe3YERk7yz7yI7", extraTough: "bbki4qIfBeOSx0RY",
  strongheart: "fQWQRPP3QZ0BhRJC", bastion: "sZh4PjfuY5Mdnaq3", rugged: "e7darddKWLrhUHEX", tumble: "u5DKxuLk6XH4ypEF",
  spellFist: "pliMzKXgQB3bumHr", undead: "7HooJmdTABuMflSl", godTouched: "YCoh12Pln8LNihFc", songVoice: "iJE0c45Z5RsJAqY4",
  exCathedral: "8362MxpbNGSnzI8c", arcaneHeritage: "p6aUpCCZHi8hAdzN", pet: "OD7EOOYihP0JKv5r", sorcFamiliar: "j7eljJ0pFvCnb7Yx",
  wizFamiliar: "sS7qBmGVKjvZYHvC", heritageSword: "Fv6JoySC2Pq6JLGk", grim: "h7T6H15xLBVmGepX",
  neverSayDie: "xGxwB6HgTN11RHgm", twoWeapons: "zAGx4wpTLQG4pMwI", smoothTalk: "ER05FZGKnO0flHrE", social: "ED9zTG6N7wrSKjQf",
  initiative: null, toughness: null, strongRecovery: null, backgrounding: null // by name below
};
// Universal feats, in the order of the packs (the ids are the module's; which is which is checked by the test).
export const UNI = {
  backgrounding: "OMLYFoICReBamPEU", connections: "EDkKZGjiCZmWZ6E4", initiative: "ZG8PbZNqe0MNHBg9", linguist: "ursfDI8fD4gpouEJ",
  preciseShot: "xLrTYr9rZRp1f8wv", rapidReload: "r37n09bu63r48I2j", reachTricks: "31PIY3APmtLMXtgZ", ritualCasting: "YK5qPfJ4wSZ7ccet",
  skillEscalation: "9WjSemJf9hdaYADO", strongRecovery: "m05dxfV2WyKhtHLE", toughness: "gLnIRzLE5W0XRgvM"
};
for (const k of ["initiative", "toughness", "strongRecovery", "backgrounding"]) I[k] = UNI[k];

/** The spell or power an instrument adds with Overture. */
const OVERTURE = {
  brass: "0UT42fhvIjmKAKMy", dance: "Hrpfk2w7LKoI59dr", drums: "2qFhKxOo2wjYP4Wd", flutes: "c6BS1fW84NcR3ZlK",
  strings: "dLx9fZOjyP3NVTIS", voice: "9m1t8yTrpovJmuMB"
};
export const INSTRUMENTS = Object.keys(OVERTURE);
const FIST = ["shields", "ward", "twist", "flares"];
export const COMPANIONS = ["bear", "boar", "eagle", "fox", "panther", "snake", "wolf"];
/** Icons that fit a talent's condition (the GM may allow others). */
export const ICON_NEEDS = {
  "evil-way": ["crusader", "diabolist", "lich-king", "the-three"],
  "cathedrals-light": ["priestess"]
};

/** What a new player can take without thinking; the book's own "simplest" advice where it gives one. */
export const SUGGEST = {
  barbarian: { ab: ["str", "con", "dex", "wis", "cha", "int"], plus: ["str", "con"], talents: ["barbaric-cleave", "strongheart", "unstoppable"], gear: { armor: "light", melee: "melee-h2", ranged: "thrown-l" } },
  bard: {
    ab: ["cha", "dex", "con", "wis", "int", "str"], plus: ["cha", "dex"], talents: ["overture", "songmaster", "voice"], powers: ["song-of-heroes", "survivors-song"], gear: { armor: "light", melee: "melee-l1", ranged: "bow-l" },
    alt: { melee: "str", ab: ["cha", "str", "con", "dex", "wis", "int"], plus: ["cha", "str"], gear: { armor: "light", shield: true, melee: "melee-h1", ranged: "thrown-l" } }
  },
  cleric: {
    ab: ["wis", "con", "dex", "cha", "str", "int"], plus: ["wis", "con"], talents: ["healing", "protection-community", "strength"], powers: ["bless", "mighty-healing", "shield-of-faith"], atwill: ["javelin-of-faith"], gear: { armor: "light", shield: true, melee: "melee-l1", ranged: "thrown-l" },
    alt: { way: "armor", ab: ["str", "wis", "con", "dex", "cha", "int"], plus: ["str", "wis"], gear: { armor: "heavy", shield: true, melee: "melee-l1", ranged: "thrown-l" } }
  },
  fighter: { ab: ["str", "con", "dex", "wis", "cha", "int"], plus: ["str", "con"], talents: ["cleave", "heavy-warrior", "tough-as-iron"], powers: ["big-swing", "carve-an-opening", "escalation-strike"], gear: { armor: "heavy", shield: true, melee: "melee-h1", ranged: "thrown-l" } },
  paladin: { ab: ["str", "con", "cha", "wis", "dex", "int"], plus: ["str", "con"], talents: ["bastion", "bold", "undaunted"], gear: { armor: "heavy", shield: true, melee: "melee-h1", ranged: "thrown-l" } },
  ranger: {
    ab: ["dex", "con", "wis", "cha", "str", "int"], plus: ["dex", "con"], talents: ["combat-archery", "first-strike", "rangers-pet"], familiar: ["alert", "scout"], gear: { armor: "light", melee: "melee-h1", dual: true, ranged: "bow-h" },
    alt: { melee: "str", ab: ["str", "con", "dex", "wis", "cha", "int"], plus: ["str", "con"], gear: { armor: "light", shield: true, melee: "melee-h1", ranged: "bow-h" } }
  },
  rogue: { ab: ["dex", "cha", "con", "wis", "int", "str"], plus: ["dex", "con"], talents: ["murderous", "tumble", "shift-wriggle-and-roll"], powers: ["evasive-strike", "deadly-thrust", "roll-with-it"], style: ["sneak"], gear: { armor: "light", melee: "melee-l1", ranged: "thrown-s" } },
  sorcerer: { ab: ["cha", "con", "dex", "wis", "int", "str"], plus: ["cha", "con"], talents: ["fey-heritage", "spell-fist", "chromatic-heritage"], atwill: ["burning-hands", "scorching-ray"], powers: ["breath-of-blue-lightning", "breath-of-white-ice"], fist: ["shields", "ward", "twist"], gear: { armor: "light", melee: "melee-l1", ranged: "thrown-l" } },
  wizard: { ab: ["int", "con", "dex", "wis", "cha", "str"], plus: ["int", "con"], talents: ["abjuration", "evocation", "wizards-familiar"], atwill: ["mana-storm", "ray-of-frost"], powers: ["blur", "shield", "acid-arrow"], familiar: ["alert", "scout"], gear: { armor: "light", melee: "melee-s2", ranged: "crossbow-s" } }
};

/* -------------------------------------------- */

export function newState(id = "") {
  return {
    v: 1, id, step: "cls", cls: "", kin: "", picks: {}, ab: { mode: "array", base: {}, pool: [], plus: [] }, feats: [],
    out: "", bgs: [], icons: {}, gear: {}, name: "", img: "", later: []
  };
}
const text = (x, max) => (typeof x === "string" ? x : x === null || x === undefined ? "" : String(x)).slice(0, max);
const key = x => (typeof x === "string" && /^[\w.-]{1,60}$/.test(x) ? x : "");
const whole = (x, lo, hi) => (Number.isInteger(x) && x >= lo && x <= hi ? x : null);
/**
 * A state with every part in place and of the right kind. It may come from an older version or from another client
 * (a hero's flags, a player's request), so nothing is taken over that the window could not have made.
 */
export function repair(raw) {
  const s = raw && typeof raw === "object" ? raw : {}, o = newState(key(s.id));
  const obj = x => (x && typeof x === "object" && !Array.isArray(x) ? x : {}), arr = x => (Array.isArray(x) ? x : []);
  o.cls = Object.hasOwn(CLASSES, key(s.cls)) ? s.cls : "";
  o.kin = KINS.some(k => k.id === s.kin) ? s.kin : "";
  if (STEPS.includes(s.step)) o.step = s.step;
  o.name = text(s.name, 200); o.img = text(s.img, 500); o.out = text(s.out, 5000);
  if (key(s.owner)) o.owner = s.owner;
  o.later = STEPS.filter(k => arr(s.later).includes(k));
  for (const [k, v] of Object.entries(obj(s.picks))) if (key(k)) o.picks[k] = [...new Set(arr(v).filter(key))];
  for (const f of arr(s.feats)) if (key(f?.item) && key(String(f.key ?? "")) && !o.feats.some(x => x.item === f.item && x.key === String(f.key))) o.feats.push({ item: f.item, key: String(f.key) });
  o.bgs = arr(s.bgs).slice(0, 8).map(b => ({ name: text(b?.name, 200), pts: whole(b?.pts, 1, 20) ?? 1 }));
  for (const i of ICONS) {
    const r = obj(s.icons)[i.id], t = ["p", "c", "n"].includes(r?.t) ? r.t : "p", n = Math.min(whole(r?.n, 1, ICON_POINTS) ?? 0, ICON_CAPS[i.cat][t]);
    if (n) o.icons[i.id] = { t, n };
  }
  for (const [c, g] of Object.entries(obj(s.gear))) {
    const W = Object.hasOwn(CLASSES, c) ? CLASSES[c].weapons : null;
    if (!W) continue;
    const cell = (x, melee) => (Object.hasOwn(W, key(x)) && x.startsWith("melee") === melee ? x : "");
    o.gear[c] = { armor: ["none", "light", "heavy"].includes(g?.armor) ? g.armor : "", shield: g?.shield === true, melee: cell(g?.melee, true), dual: g?.dual === true, ranged: cell(g?.ranged, false) };
    if (o.gear[c].shield || handsOf(o.gear[c].melee) === 2) o.gear[c].dual = false;
  }
  const ab = obj(s.ab);
  o.ab.mode = ["array", "even", "buy", "rolled"].includes(ab.mode) ? ab.mode : "array";
  if (o.ab.mode === "rolled") o.ab.pool = arr(ab.pool).slice(0, 6).map(v => whole(v, 3, 18));
  o.ab.plus = AB.filter(k => arr(ab.plus).includes(k)).slice(0, 2);
  const free = o.ab.mode === "rolled" ? [...o.ab.pool] : [...(SETS[o.ab.mode] ?? [])];
  for (const k of AB) {
    const v = obj(ab.base)[k];
    if (o.ab.mode === "buy") o.ab.base[k] = BUY.cost[whole(v, 8, 18)] !== undefined ? v : 10;
    else { const at = Number.isInteger(v) ? free.indexOf(v) : -1; o.ab.base[k] = at < 0 ? null : v; if (at >= 0) free.splice(at, 1); }
  }
  return o;
}
export const kinOf = s => KINS.find(k => k.id === s.kin) ?? null;
const pick = (s, key) => s.picks[key] ?? [];
const cpick = (s, g) => (s.cls ? pick(s, `${s.cls}.${g}`) : []);
export const mod = n => Math.floor((n - 10) / 2);
const middle = (a, b, c) => [a, b, c].sort((x, y) => x - y)[1];

/** The suggestion for the hero's class, with its melee or cleric choice taken into account. */
export function suggestion(s) {
  const base = SUGGEST[s.cls];
  if (!base) return null;
  const alt = base.alt;
  const useAlt = alt && ((alt.melee && cpick(s, "melee")[0] === alt.melee) || (alt.way && cpick(s, "way")[0] === alt.way));
  return useAlt ? { ...base, ...alt } : base;
}
export function gearOf(s) {
  const set = s.gear?.[s.cls] ?? {};
  return { armor: "", shield: false, melee: "", dual: false, ranged: "", ...set };
}
/** The gear the numbers use: what is set, else the usual for the class (`assumed`). */
export function effectiveGear(s) {
  const g = gearOf(s), sug = suggestion(s)?.gear ?? {};
  const shield = g.armor ? g.shield : !!sug.shield;
  return { ...g, armor: g.armor || sug.armor || "none", shield, assumed: !g.armor, twoHanded: handsOf(g.melee) === 2 };
}
export const handsOf = cell => (cell?.startsWith("melee-") ? Number(cell.slice(-1)) : 0);
export const canDual = s => ["barbarian", "fighter", "paladin", "ranger"].includes(s.cls) || (s.cls === "rogue" && hasFeat(s, I.twoWeaponsRogue));

export const talentsOf = s => cpick(s, "talents").filter(id => CLASSES[s.cls]?.talents.some(t => t.id === id));
const hasTalent = (s, id) => talentsOf(s).includes(id);
export const hasFeat = (s, item, key = null) => s.feats.some(f => f.item === item && (key === null || f.key === key));

/** The kin powers the hero has: the picked one, and the one Concordance borrows. */
export function kinPowers(s) {
  const kin = kinOf(s);
  if (!kin) return [];
  const p = kin.powers.find(x => x.id === pick(s, `${kin.id}.kinPower`)[0]);
  if (!p) return [];
  const out = [p];
  if (p.id === "concordance") {
    const b = KINS.flatMap(k => (k.id === kin.id ? [] : k.powers)).find(x => x.id === pick(s, `${kin.id}.concord`)[0]);
    if (b) out.push(b);
  }
  return out;
}
const hasKinPower = (s, id) => kinPowers(s).some(p => p.id === id);

/* -------------------------------------------- */
/*  Groups: every "pick n of these"              */
/* -------------------------------------------- */

const opts = (list, extra) => list.map(p => ({ id: p.id, item: p.item, ...(p.atWill ? { atWill: true } : {}), ...(extra?.(p) ?? {}) }));
/**
 * All pick lists of the hero as they stand: { key, id, step, n, options: [{id, item?, atWill?, cost?, type?, closed?}],
 * optional?, parent? (the talent or power it belongs to), note? }. `closed` = [reason, ...args] (a lang key).
 */
export function groupsOf(s) {
  const out = [];
  const add = (step, id, n, options, more = {}) => {
    const g = { step, id, n, options, key: `${more.kin ? s.kin : s.cls}.${id}`, ...more };
    g.picks = pick(s, g.key).filter(x => options.some(o => o.id === x));
    g.used = g.picks.reduce((a, x) => a + (options.find(o => o.id === x).cost ?? 1), 0);
    out.push(g);
    return g;
  };
  const c = CLASSES[s.cls];
  if (c) {
    if (s.cls === "cleric") add("cls", "way", 1, [{ id: "armor" }, { id: "vestments" }]);
    if (s.cls === "bard" || s.cls === "ranger") add("cls", "melee", 1, [{ id: "dex" }, { id: "str" }]);
  }
  const kin = kinOf(s);
  if (kin) {
    add("kin", "kinPower", 1, opts(kin.powers), { kin: true });
    const have = kinPowers(s).map(p => p.id);
    if (have.includes("concordance") || pick(s, `${kin.id}.kinPower`)[0] === "concordance") {
      add("kin", "concord", 1, KINS.filter(k => k.id !== kin.id).flatMap(k => opts(k.powers, () => ({ from: k.name }))), { kin: true, parent: "concordance" });
    }
    if (have.includes("magicker") && s.cls) {
      add("kin", "magicker", 1, s.cls === "wizard" ? [{ id: "mastery", item: I.cantripMastery }, { id: "missileUp" }]
        : [{ id: "cantrips", item: I.cantrips }, { id: "missile", item: I.mmFeat }], { kin: true, parent: "magicker" });
    }
  }
  if (!c) return out;
  const cls = s.cls;

  // Talents
  const strMelee = cpick(s, "melee")[0] === "str";
  add("tal", "talents", 3, c.talents.map(t => {
    const o = { id: t.id, item: t.item, cost: t.slots ?? 1, ...(t.type ? { type: t.type } : {}) };
    if (t.id === "sword-way" && !strMelee) o.closed = ["NeedsStrMelee"];
    if (t.id === "sword-way" && hasTalent(s, "two-weapon-technique")) o.closed = ["NotWith", "two-weapon-technique"];
    if (t.id === "two-weapon-technique" && hasTalent(s, "sword-way")) o.closed = ["NotWith", "sword-way"];
    if (ICON_NEEDS[t.id]) o.needsIcon = ICON_NEEDS[t.id];
    return o;
  }));
  const famN = { "rangers-pet": 2, "sorcerers-familiar": 1, "wizards-familiar": 2 };
  const famItem = { "rangers-pet": I.pet, "sorcerers-familiar": I.sorcFamiliar, "wizards-familiar": I.wizFamiliar };
  for (const t of talentsOf(s)) {
    const sub = (id, n, options, more = {}) => add("tal", id, n, options, { parent: t, ...more });
    if (famN[t]) {
      const feat = hasFeat(s, famItem[t]);
      // The sorcerer picks one, never Tough: that one comes with the talent's feat
      const sorc = t === "sorcerers-familiar";
      sub("familiar", famN[t] + (feat && !sorc ? 1 : 0), opts(FAMILIAR, a => (a.id === "tough" ? (sorc ? { closed: ["ToughFeat"] } : { cost: 2 }) : {})));
    }
    if (t === "animal-companion") {
      sub("compKind", 1, COMPANIONS.map(id => ({ id })));
      sub("compType", 1, [{ id: "hunter" }, { id: "warrior" }]);
      sub("compDef", 1, [{ id: "pd" }, { id: "md" }]);
    }
    if (t === "spell-fist") sub("fist", 3, FIST.map(id => ({ id })));
    if (t === "fey-queens-enchantments") sub("feySpell", 1, opts(CLASSES.sorcerer.powers.filter(p => !p.atWill)));
    if (t === "ranger-ex-cathedral") sub("cathSpell", 1, opts(CLASSES.cleric.powers.filter(p => !p.atWill)));
    if (t === "god-touched") sub("godSpell", 1, opts(CLASSES.cleric.powers.filter(p => !p.atWill)));
    if (t === "voice-of-song") sub("songSpell", 1, opts(CLASSES.bard.powers.filter(p => !p.atWill)));
    if (t === "divine-domain") sub("domain", 1, opts(CLASSES.cleric.talents.filter(d => d.id !== "cathedrals-light")));
  }

  // Powers
  if (cls === "rogue" && !hasTalent(s, "both-styles-now")) add("pow", "style", 1, [{ id: "sneak", item: I.sneak }, { id: "rush", item: I.rush }]);
  const atWills = c.powers.filter(p => p.atWill), rest = c.powers.filter(p => !p.atWill);
  if (cls === "fighter") {
    const flex = hasTalent(s, "flexible-attack");
    add("pow", "powers", flex ? 2 : 3, opts(c.powers), flex ? { note: "Flexible" } : {});
  }
  if (cls === "rogue") add("pow", "powers", 3, opts(c.powers));
  if (cls === "bard") {
    let n = 2;
    if (hasTalent(s, "voice")) {
      const jack = [["cleric", CLASSES.cleric], ["sorcerer", CLASSES.sorcerer], ["wizard", CLASSES.wizard]]
        .flatMap(([k, x]) => opts(x.powers, () => ({ from: k })));
      const g = add("pow", "jack", 1, jack, { optional: true, parent: "voice" });
      n -= g.picks.length;
    }
    add("pow", "powers", n, opts(c.powers), n < 2 ? { note: "Jack" } : {});
  }
  if (cls === "cleric") {
    if (cpick(s, "way")[0] === "vestments") {
      const a = add("pow", "atwill", 1, opts(atWills));
      add("pow", "powers", 3, opts(c.powers, p => (a.picks.includes(p.id) ? { closed: ["AlreadyPicked"] } : {})));
    } else add("pow", "powers", 3, opts(c.powers));
  }
  if (cls === "sorcerer") {
    let na = 2, no = 2, note = {};
    if (hasTalent(s, "arcane-heritage")) {
      const g = add("pow", "borrow", 1, opts(CLASSES.wizard.powers.filter(p => p.id !== "utility-spell")), { optional: true, parent: "arcane-heritage" });
      const b = g.options.find(o => o.id === g.picks[0]);
      if (b) { if (b.atWill) na--; else no--; note = { note: "Borrow" }; }
    }
    add("pow", "atwill", na, opts(atWills), na < 2 ? note : {});
    add("pow", "powers", no, opts(rest), no < 2 ? note : {});
  }
  if (cls === "wizard") {
    const a = add("pow", "atwill", 2, opts(atWills));
    const list = [...rest, ...(cpick(s, "powers").includes("utility-spell") ? [{ id: "utility-spell-2", item: I.utility }] : []), ...atWills];
    add("pow", "powers", 3, opts(list, p => (a.picks.includes(p.id) ? { closed: ["AlreadyPicked"] } : {})));
  }
  return out;
}
export const groupFor = (s, id) => groupsOf(s).find(g => g.id === id) ?? null;

/** Tick or untick an option: a list for one swaps, a full list says no ("full"), a closed option says why. */
export function toggle(s, key, optId) {
  const g = groupsOf(s).find(x => x.key === key);
  const o = g?.options.find(x => x.id === optId);
  if (!o) return "none";
  if (g.picks.includes(optId)) {
    if (g.n === 1 && !g.optional) return "same";
    s.picks[key] = g.picks.filter(x => x !== optId);
    if (key === "wizard.powers" && optId === "utility-spell") s.picks[key] = s.picks[key].filter(x => x !== "utility-spell-2");
    return "off";
  }
  if (o.closed) return "closed";
  if (g.n === 1) { s.picks[key] = [optId]; return "on"; }
  if (g.used + (o.cost ?? 1) > g.n) return "full";
  s.picks[key] = [...g.picks, optId];
  return "on";
}

/* -------------------------------------------- */
/*  The items the hero gets                      */
/* -------------------------------------------- */

const CASTER_WIS = "wis", BORROW = {
  // group → how the spell's own ability is read: the list's ability, and what the hero uses instead
  jack: { from: ["int", "wis"], to: () => "cha" },
  borrow: { from: ["int"], to: () => "cha" },
  godSpell: { from: [CASTER_WIS], to: (s, m) => (hasFeat(s, I.godTouched) && m.str > m.cha ? "str" : "cha") },
  songSpell: { from: ["cha"], to: (s, m) => (hasFeat(s, I.songVoice) && m.str > m.cha ? "str" : "cha") },
  feySpell: { from: ["cha"], to: (s, m) => ["cha", "wis", "int"].reduce((a, k) => (m[k] > m[a] ? k : a)) }
};

/**
 * The hero's items: [{ item, parent (index or null), why, feats: true|[keys], swap: {from: [..], to}, n (2nd copy) }].
 * `feats: true` = tick all of its adventurer feats that the parent's feat covers (instrument talents).
 */
export function itemsOf(s) {
  const out = [];
  const m = modsOf(s);
  const add = (item, why, more = {}) => {
    if (!item) return -1;
    if (!more.again) {
      const at = out.findIndex(x => x.item === item);
      if (at >= 0) return at;
    }
    const at = out.push({ item, parent: null, why, ...more }) - 1;
    for (const child of CHILDREN[item] ?? []) {
      if (item === I.overture) continue; // by instrument, below
      if (item === I.gatherPower && !hasFeat(s, I.gatherPower)) continue;
      if (item === I.mmFeat && !hasMagicMissile(s)) continue;
      if (more.again) { out.push({ item: child, parent: at, why, again: true }); continue; }
      const k = add(child, why, more.swap ? { swap: more.swap } : {});
      if (out[k].parent === null && k !== at) out[k].parent = at;
    }
    return at;
  };
  const c = CLASSES[s.cls];
  const talents = talentsOf(s);
  if (c) for (const id of c.always) if (!(id === I.layOnHands && talents.includes("evil-way"))) add(id, "class");
  for (const p of kinPowers(s)) add(p.item, "kin");
  if (!c) return out;
  const magicker = groupFor(s, "magicker")?.picks[0];
  if (magicker === "cantrips") add(I.cantrips, "kin");
  if (magicker === "missile") add(I.mmFeat, "kin");

  const compType = groupFor(s, "compType")?.picks[0];
  const types = talents.map(t => (t === "animal-companion" ? compType : c.talents.find(x => x.id === t).type));
  if (types.includes("hunter")) add(I.lethalHunter, "class");
  if (types.includes("warrior")) add(I.skirmisher, "class");
  const groups = groupsOf(s);
  const subsOf = t => groups.filter(g => g.step === "tal" && g.parent === t);
  for (const t of talents) {
    const at = add(c.talents.find(x => x.id === t).item, "talent");
    if (t === "overture") {
      for (const i of INSTRUMENTS) if (talents.includes(i)) { const k = add(OVERTURE[i], "talent"); if (out[k].parent === null) out[k].parent = at; }
    }
    for (const g of subsOf(t)) {
      for (const p of g.picks) {
        const o = g.options.find(x => x.id === p);
        if (!o.item) continue;
        const swap = BORROW[g.id] ? { from: BORROW[g.id].from, to: BORROW[g.id].to(s, m) } : undefined;
        const k = add(o.item, "talent", swap ? { swap } : {});
        if (g.id === "familiar" && out[k].parent === null) out[k].parent = at;
      }
    }
  }
  if (s.cls === "rogue") {
    if (talents.includes("both-styles-now")) { add(I.sneak, "class"); add(I.rush, "class"); }
    else add(groupFor(s, "style")?.options.find(o => o.id === cpick(s, "style")[0])?.item, "class");
  }
  for (const g of groups.filter(x => x.step === "pow" && x.id !== "style")) {
    for (const p of g.picks) {
      const swap = BORROW[g.id] ? { from: BORROW[g.id].from, to: BORROW[g.id].to(s, m) } : undefined;
      add(g.options.find(o => o.id === p).item, "power", { ...(swap ? { swap } : {}), ...(p === "utility-spell-2" ? { again: true } : {}) });
    }
  }
  // Feats that bring something along, and feats whose own item the hero lacks (universal, kin)
  if (hasFeat(s, I.smoothTalk) && s.cls === "rogue") add(I.social, "feat");
  if (hasFeat(s, I.sorcFamiliar) && talents.includes("sorcerers-familiar")) { const at = out.findIndex(x => x.item === I.sorcFamiliar), k = add(FAMILIAR.find(a => a.id === "tough").item, "feat"); if (out[k].parent === null) out[k].parent = at; }
  if (hasFeat(s, I.skulduggery) && s.cls === "rogue") add(I.thiefsStrike, "feat");
  if (hasFeat(s, I.exCathedral) && talents.includes("ranger-ex-cathedral")) add(I.heal, "feat");
  if (hasFeat(s, I.arcaneHeritage) && talents.includes("arcane-heritage")) { add(I.cantrips, "feat"); add(I.utility, "feat"); }
  for (const f of s.feats) if (standalone(s).includes(f.item)) add(f.item, "feat");
  return out;
}
const hasMagicMissile = s => hasFeat(s, I.mmFeat) || (kinPowers(s).some(p => p.id === "magicker") && pick(s, `${s.kin}.magicker`)[0] === "missile" && s.cls !== "wizard");
const standalone = s => [...UNIVERSAL, ...(kinOf(s)?.feats ?? [])];

/** Feats the hero has without spending a pick: [{item, key}]. */
export function freeFeats(s) {
  const p = s.cls && kinPowers(s).some(x => x.id === "magicker") ? pick(s, `${s.kin}.magicker`)[0] : null;
  if (p === "missile" && s.cls !== "wizard") return [{ item: I.mmFeat, key: "0" }];
  if (p === "mastery" && s.cls === "wizard") return [{ item: I.cantripMastery, key: "0" }];
  return [];
}

/* -------------------------------------------- */
/*  Feats                                        */
/* -------------------------------------------- */

/** How many feats: { general, wizard (Prodigious Learner: wizard class feats only), total }. */
export function featSlots(s) {
  const general = 1 + (hasKinPower(s, "resourceful") ? 1 : 0);
  const wizard = s.cls === "wizard" && hasTalent(s, "prodigious-learner") ? 3 : 0;
  return { general, wizard, total: general + wizard };
}
/** Sorcerer feats that count for certain spells only: their level 1 spells (Wild Breath, Surging). */
const FEAT_SPELLS = { AYfA3UggCXbN1erM: ["fWZQPoXPTr1MyLIN", "IJFrPpFASxdEy6dd"], KKDEKh6d6b5tWFqn: ["y7Gpz1Pz8cdd67NK"] };
/** What each feat hangs on: { open: [{item, keys, why}], closed: [{item, keys, needs}] }. */
export function featList(s) {
  const c = CLASSES[s.cls];
  if (!c) return { open: [], closed: [] };
  const free = freeFeats(s);
  const have = itemsOf({ ...s, feats: s.feats.filter(f => !standalone(s).includes(f.item)) });
  const open = [], seen = new Set();
  const push = (item, why) => {
    const keys = (FEATS[item] ?? []).filter(k => !free.some(f => f.item === item && f.key === k));
    if (!keys.length || seen.has(item)) return;
    if (item === I.mmFeat && s.cls !== "wizard") return;
    if (item === I.cantripMastery && s.cls !== "wizard") return;
    if (item === I.social && s.cls !== "bard") return;
    if (FEAT_SPELLS[item] && !have.some(x => FEAT_SPELLS[item].includes(x.item))) return;
    seen.add(item);
    open.push({ item, keys, why });
  };
  for (const x of have) push(x.item, x.why);
  for (const id of kinOf(s)?.feats ?? []) push(id, "kin");
  for (const id of UNIVERSAL) push(id, "any");
  const closed = Object.entries(FEAT_SPELLS).filter(([item]) => c.always.includes(item) && !seen.has(item)).map(([item, spells]) => ({ item, keys: FEATS[item], needs: "spell", spells }));
  for (const x of [...c.talents.map(t => ({ ...t, kind: "talent" })), ...c.powers.map(p => ({ ...p, kind: "power" }))]) {
    if (FEATS[x.item] && !seen.has(x.item) && !closed.some(k => k.item === x.item)) closed.push({ item: x.item, keys: FEATS[x.item], needs: x.kind });
  }
  return { open, closed };
}
/** A wizard feat (a class feature, talent or spell of the wizard) may fill a Prodigious Learner slot. */
const wizardFeat = item => {
  const w = CLASSES.wizard;
  return w.always.includes(item) || [...w.talents, ...w.powers].some(x => x.item === item) || item === "PDG9rnNs94PlSQ6m";
};
/** { picks, lost (picks that no longer fit), left, over } */
export function featState(s) {
  const list = featList(s).open, slots = featSlots(s);
  const picks = s.feats.filter(f => list.some(o => o.item === f.item && o.keys.includes(f.key)));
  const lost = s.feats.filter(f => !picks.includes(f));
  const other = picks.filter(f => !wizardFeat(f.item)).length;
  const left = slots.total - picks.length;
  return { picks, lost, slots, left, over: left < 0 || other > slots.general, otherLeft: slots.general - other };
}
export function toggleFeat(s, item, key) {
  if (hasFeat(s, item, key)) { s.feats = s.feats.filter(f => !(f.item === item && f.key === key)); return "off"; }
  const st = featState(s);
  if (st.slots.total === 1) { s.feats = [{ item, key }]; return "on"; }
  if (st.left <= 0) return "full";
  if (!wizardFeat(item) && st.otherLeft <= 0) return "wizardOnly";
  s.feats = [...s.feats, { item, key }];
  return "on";
}

/* -------------------------------------------- */
/*  Abilities                                    */
/* -------------------------------------------- */

export function poolOf(s) {
  if (s.ab.mode === "rolled") return [...s.ab.pool].sort((a, b) => b - a);
  return SETS[s.ab.mode] ?? null; // point buy has none
}
export const scoresSet = s => AB.every(k => Number.isFinite(s.ab.base[k]));
export const scoreOf = (s, k) => (Number.isFinite(s.ab.base[k]) ? s.ab.base[k] + (s.ab.plus.includes(k) ? 2 : 0) : null);
export const modsOf = s => Object.fromEntries(AB.map(k => [k, scoreOf(s, k) === null ? 0 : mod(scoreOf(s, k))]));
export const buySpent = s => AB.reduce((a, k) => a + (BUY.cost[s.ab.base[k]] ?? 0), 0);
/** Give a score of the set to an ability; whoever held the last copy of it gets this ability's old one. */
export function assign(s, k, value) {
  const pool = poolOf(s);
  if (!pool?.includes(value)) return;
  const base = s.ab.base, old = Number.isFinite(base[k]) ? base[k] : null;
  if (old === value) { base[k] = null; return; }
  const holders = AB.filter(a => a !== k && base[a] === value);
  const copies = pool.filter(v => v === value).length;
  base[k] = value;
  if (holders.length >= copies) base[holders[holders.length - 1]] = old;
}
export function setMode(s, mode, pool = []) {
  s.ab.mode = mode;
  s.ab.pool = pool;
  s.ab.base = mode === "buy" ? Object.fromEntries(AB.map(k => [k, 10])) : {};
}
export function togglePlus(s, k) {
  if (s.ab.plus.includes(k)) s.ab.plus = s.ab.plus.filter(x => x !== k);
  else if (s.ab.plus.length < 2) s.ab.plus = [...s.ab.plus, k];
  else return "full";
  return "ok";
}

/* -------------------------------------------- */
/*  The numbers                                  */
/* -------------------------------------------- */

const DIE_UP = { d4: "d6", d6: "d8", d8: "d10", d10: "d12", d12: "2d6" };

/** A Strength melee ranger gets the extra recovery, the d10 and the free shield from Strength 17 (owner; the module's text). */
const rangerStr = s => cpick(s, "melee")[0] === "str" && (!scoresSet(s) || scoreOf(s, "str") >= 17);

/** Attack penalties of armor, shield and weapons: { armor, shield, melee, ranged, spells }. */
export function penalties(s) {
  const c = CLASSES[s.cls], g = effectiveGear(s), m = modsOf(s), str = scoreOf(s, "str") ?? 10;
  const strMelee = cpick(s, "melee")[0] === "str";
  let armor = c.armor[g.armor]?.[1] ?? 0, shield = g.shield ? c.armor.shield[1] : 0;
  if (s.cls === "barbarian" && g.armor === "heavy" && hasTalent(s, "heavy-iron")) armor = 0;
  if (s.cls === "cleric" && g.armor === "heavy" && cpick(s, "way")[0] === "armor" && (str >= 15 || !scoresSet(s))) armor = 0;
  if (s.cls === "bard" && strMelee) shield = 0;
  if (s.cls === "ranger" && rangerStr(s)) shield = 0;
  const weapon = cell => {
    if (!cell || !c.weapons[cell]) return 0;
    if (s.cls === "cleric" && hasTalent(s, "strength") && cell.includes("-h")) return 0;
    if (s.cls === "sorcerer" && hasTalent(s, "spell-fist") && hasFeat(s, I.spellFist) && cell.startsWith("melee") && c.weapons[cell][0] === "d8") return 0;
    return c.weapons[cell][1];
  };
  const melee = weapon(g.melee), ranged = weapon(g.ranged);
  const spells = (s.cls === "wizard" || s.cls === "sorcerer") && handsOf(g.melee) === 2 ? melee : 0;
  return { armor, shield, all: armor + shield, melee, ranged, spells, m };
}

/** Every number the sheet gets, with where each part comes from ("why" lists: [lang key, value, args]). */
export function numbers(s) {
  const c = CLASSES[s.cls];
  if (!c) return null;
  const ready = scoresSet(s), m = modsOf(s), g = effectiveGear(s);
  const strMelee = cpick(s, "melee")[0] === "str";
  const paladin = s.cls === "paladin", mental = s.cls === "wizard" && hasTalent(s, "mental-phenomenon");
  const pen = penalties(s);
  // Armor Class
  let acBase = c.armor[g.armor][0];
  if (s.cls === "barbarian" && g.armor === "heavy" && hasTalent(s, "heavy-iron")) acBase = 14;
  const acShield = g.shield ? c.armor.shield[0] : 0;
  const acDual = g.dual && hasTalent(s, "two-weapon-technique") && hasFeat(s, I.twoWeapons) ? 1 : 0;
  // The paladin may use Charisma for Dexterity: when it isn't lower. The sheet's flag follows this.
  const acDex = paladin && m.cha >= m.dex ? "cha" : mental ? "int" : "dex";
  const acMid = middle(m.con, m[acDex], m.wis);
  const pdDex = mental ? "int" : "dex";
  const pdMid = middle(m.str, m.con, m[pdDex]), mdMid = middle(m.int, m.wis, m.cha);
  let mdBase = c.md;
  const mdWhy = [];
  const casters = s.cls === "ranger" && talentsOf(s).some(t => c.talents.find(x => x.id === t).type === "caster");
  if (casters) { mdBase += 2; mdWhy.push(["CasterTalent", 2]); }
  if (hasDomain(s, "friendship-love")) { mdBase += 2; mdWhy.push(["Friendship", 2]); }
  // Hit points and recoveries
  const tough = hasFeat(s, I.toughness) ? c.hp : 0;
  const hp = (c.hp + m.con) * 3 + tough;
  let rec = c.rec, die = c.die;
  const recWhy = [];
  const more = (key, n = 1) => { rec += n; recWhy.push([key, n]); };
  if ((s.cls === "bard" && strMelee) || (s.cls === "ranger" && rangerStr(s))) {
    more("StrMelee"); die = s.cls === "bard" ? "d8" : "d10";
  }
  if (s.cls === "cleric" && cpick(s, "way")[0] === "armor") die = "d10";
  for (const [item, key] of [[I.extraTough, "ExtraTough"], [I.strongheart, "Strongheart"], [I.bastion, "Bastion"], [I.rugged, "Rugged"]]) {
    if (hasFeat(s, item) && itemPresent(s, item)) more(`Feat${key}`);
  }
  if (hasKinPower(s, "rugged")) die = DIE_UP[die];
  // Initiative, disengaging
  const boar = hasTalent(s, "animal-companion") && cpick(s, "compKind")[0] === "boar";
  const fox = hasTalent(s, "animal-companion") && cpick(s, "compKind")[0] === "fox";
  const initExtra = (hasFeat(s, I.initiative) ? 4 : 0) + (boar ? 2 : 0);
  const disengage = (hasTalent(s, "tumble") ? 3 : 0) + (fox ? 2 : 0);
  const init = m[pdDex] + 1 + initExtra;
  const strongRec = hasFeat(s, I.strongRecovery) ? 3 : 0;
  const w = c.weapons;
  const md = mdBase + mdMid + 1;
  return {
    ready, mods: m, gear: g, pen,
    ac: acBase + acShield + acDual + acMid + 1, acBase, acShield, acDual, acMid, acDex,
    pd: c.pd + pdMid + 1, pdBase: c.pd, pdMid, pdDex, md, mdBase, mdMid, mdWhy, mdStart: c.md,
    hp, hpBase: c.hp, hpExtra: tough + (m.con < 0 ? m.con * 3 : 0), tough, staggered: Math.floor(hp / 2),
    rec, recStart: c.rec, recWhy, die, dieShown: /^\d/.test(die) ? die : `1${die}`, recBonus: m.con + strongRec,
    init, initExtra, disengage,
    melee: g.melee ? w[g.melee][0] : null, ranged: g.ranged ? w[g.ranged][0] : null,
    deathFails: s.cls === "sorcerer" && hasTalent(s, "undead-remnant-heritage") && hasFeat(s, I.undead) ? 7 : hasKinPower(s, "never-say-die") && hasFeat(s, I.neverSayDie) ? 6 : 0
  };
}
const hasDomain = (s, id) => (s.cls === "cleric" && hasTalent(s, id)) || (s.cls === "paladin" && hasTalent(s, "divine-domain") && cpick(s, "domain")[0] === id);
function itemPresent(s, item) {
  if (item === I.extraTough) return s.cls === "fighter";
  if (item === I.strongheart) return s.cls === "barbarian" && hasTalent(s, "strongheart");
  if (item === I.bastion) return s.cls === "paladin" && hasTalent(s, "bastion");
  if (item === I.rugged) return hasKinPower(s, "rugged");
  return true;
}

/** The roll data the packs' formulas need, for showing them with the hero's numbers before the hero exists. */
export function rollDataOf(s) {
  const n = numbers(s);
  const m = modsOf(s);
  const ab = Object.fromEntries(AB.map(k => [k, { value: scoreOf(s, k) ?? 10, mod: m[k], dmg: m[k], nonKey: { mod: m[k] } }]));
  const up = d => DIE_UP[d] ?? d, down = d => Object.keys(DIE_UP).find(k => DIE_UP[k] === d) ?? "d3", dice = d => (/^\d/.test(d) ? d : `1${d}`);
  const wpn = d => ({ dice: dice(d), die: d, diceLrg: dice(up(d)), diceSml: dice(down(d)) });
  return {
    ...ab, lvl: 1, std: 1, ed: 0, tier: 1, tierMult: 1, level: 1, lvldice: 1,
    atk: { mod: n?.pen.all ?? 0, m: { bonus: 0 }, r: { bonus: 0 }, a: { bonus: 0 }, d: { bonus: 0 } },
    wpn: { m: wpn(n?.melee ?? "d6"), r: wpn(n?.ranged ?? "d6"), j: wpn("d6"), p: wpn("d8"), k: wpn("d10") },
    hp: { max: n?.hp ?? 0, value: n?.hp ?? 0 }, rsc: {},
    attributes: { hp: { value: n?.hp ?? 0, max: n?.hp ?? 0 }, recoveries: { value: n?.rec ?? 8, max: n?.rec ?? 8, formula: `${n?.dieShown ?? "1d8"}+${n?.recBonus ?? 0}` } }
  };
}

/* -------------------------------------------- */
/*  Backgrounds, icons                           */
/* -------------------------------------------- */

export function bgBudget(s) {
  const extra = hasFeat(s, I.backgrounding) ? 2 : 0, lore = hasDomain(s, "knowledge-lore") ? 4 : 0;
  const spent = s.bgs.reduce((a, b) => a + (Number(b.pts) || 0), 0);
  const total = BG.points + extra + lore;
  return { total, spent, left: total - spent, max: BG.max + (extra ? 1 : 0), extra, lore, room: 8 - s.bgs.length };
}
/** Further Backgrounding raises the most a background may have by 1. */
export const bgMax = s => bgBudget(s).max;
export const iconSpent = s => ICONS.reduce((a, i) => a + (s.icons[i.id]?.n ?? 0), 0);
export const iconCap = (id, t) => ICON_CAPS[ICONS.find(i => i.id === id).cat][t];
export function setIcon(s, id, n, t = null) {
  const cur = s.icons[id] ?? { t: t ?? "p", n: 0 };
  if (t) cur.t = t;
  const others = iconSpent(s) - (s.icons[id]?.n ?? 0);
  const want = Math.min(n, iconCap(id, cur.t));
  const got = Math.max(0, Math.min(want, ICON_POINTS - others));
  if (got) s.icons[id] = { t: cur.t, n: got }; else delete s.icons[id];
  return got < n ? (want < n ? "cap" : "full") : "ok";
}
/** Whether the icon a talent asks for is there (positive or conflicted). */
export const iconMet = (s, talent) => (ICON_NEEDS[talent] ?? []).some(id => s.icons[id]?.n > 0 && s.icons[id].t !== "n");

/* -------------------------------------------- */
/*  What is done, what is open                   */
/* -------------------------------------------- */

/**
 * Per step: { state: "done"|"open"|"wait"|"again", issues: [{key, args, block}] }. "wait" = left for later, does not
 * block Create; "again" = something picked before no longer fits.
 */
export function status(s) {
  const st = Object.fromEntries(STEPS.map(k => [k, { state: "done", issues: [] }]));
  const issue = (step, key, args = {}, { again = false, wait = false } = {}) => {
    st[step].issues.push({ key, args, block: !wait, again });
    const rank = { done: 0, wait: 1, open: 2, again: 3 }, now = again ? "again" : wait ? "wait" : "open";
    if (rank[now] > rank[st[step].state]) st[step].state = now;
  };
  if (!s.cls) issue("cls", "PickClass");
  if (!s.kin) issue("kin", "PickKin");
  for (const g of groupsOf(s)) {
    if (g.used > g.n) issue(g.step, "TooMany", { group: g.id, n: g.n, have: g.used }, { again: true });
    else if (g.used < g.n && !g.optional) issue(g.step, "PickMore", { group: g.id, n: g.n - g.used });
    for (const p of g.picks) {
      const o = g.options.find(x => x.id === p);
      if (o.closed) issue(g.step, "NoLongerFits", { group: g.id, item: o.item ?? null }, { again: true });
    }
  }
  if (!s.cls) { issue("tal", "AfterClass"); issue("pow", "AfterClass"); issue("feat", "AfterClass"); issue("gear", "AfterClass"); }
  if (!scoresSet(s)) issue("ab", "PlaceScores", { n: AB.filter(k => !Number.isFinite(s.ab.base[k])).length });
  if (s.ab.mode === "buy" && buySpent(s) > BUY.points) issue("ab", "BuyOver", { n: buySpent(s) - BUY.points }, { again: true });
  if (s.ab.plus.length < 2) issue("ab", "PlacePlus", { n: 2 - s.ab.plus.length });
  if (s.cls === "cleric" && cpick(s, "way")[0] === "armor" && scoresSet(s) && scoreOf(s, "str") < 15) issue("ab", "ArmorNeedsStr", {}, { wait: true });
  if (s.cls === "ranger" && cpick(s, "melee")[0] === "str" && !rangerStr(s)) issue("ab", "RangerNeedsStr", {}, { wait: true });
  for (const t of talentsOf(s)) if (ICON_NEEDS[t] && !iconMet(s, t)) issue("ico", iconSpent(s) >= ICON_POINTS ? "IconNeededNow" : "IconNeeded", { talent: t }, { wait: true });
  if (s.cls) {
    const f = featState(s);
    if (f.lost.length) issue("feat", "FeatLost", { n: f.lost.length }, { again: true });
    if (f.over) issue("feat", "TooManyFeats", {}, { again: true });
    if (f.left > 0) issue("feat", "PickFeat", { n: f.left }, { wait: s.later.includes("feat") });
  }
  if (!s.out.trim()) issue("out", "WriteOut", {}, { wait: s.later.includes("out") });
  const b = bgBudget(s);
  if (b.left > 0) issue("bg", "BgLeft", { n: b.left }, { wait: s.later.includes("bg") });
  if (b.left < 0) issue("bg", "BgOver", { n: -b.left }, { again: true });
  if (s.bgs.some((x, i) => x.pts > bgMax(s, i))) issue("bg", "BgMax", { n: b.max }, { again: true });
  if (s.bgs.some(x => !x.name.trim())) issue("bg", "BgName");
  if (b.left <= 0 && s.bgs.length < BG.min) issue("bg", "BgTwo");
  const left = ICON_POINTS - iconSpent(s);
  if (left > 0) issue("ico", "IconLeft", { n: left }, { wait: s.later.includes("ico") });
  if (left < 0) issue("ico", "IconOver", { n: -left }, { again: true });
  if (s.cls) {
    const g = gearOf(s);
    if (!g.armor) issue("gear", "PickArmor");
    if (!g.melee) issue("gear", "PickMelee");
    if (!g.ranged) issue("gear", "PickRanged");
    if (g.shield && handsOf(g.melee) === 2) issue("gear", "ShieldTwoHands", {}, { again: true });
    if (g.dual && !canDual(s)) issue("gear", "DualLost", {}, { again: true });
  }
  if (!s.name.trim()) issue("rev", "NeedsName");
  return st;
}
export const blockers = s => Object.entries(status(s)).flatMap(([step, x]) => x.issues.filter(i => i.block).map(i => ({ step, ...i })));
export const waiting = s => Object.entries(status(s)).flatMap(([step, x]) => x.issues.filter(i => !i.block).map(i => ({ step, ...i })));

/** Gear: one place for the rules between shield, second weapon and hands. */
export function setGear(s, change) {
  const g = { ...gearOf(s), ...change };
  if (change.shield) { g.dual = false; if (handsOf(g.melee) === 2) g.melee = ""; }
  if (change.dual) { g.shield = false; if (handsOf(g.melee) === 2) g.melee = ""; }
  if (change.melee && handsOf(change.melee) === 2) { g.shield = false; g.dual = false; }
  s.gear[s.cls] = g;
}

/** Fill a step (or all of a class) with the suggestion. */
export function applySuggestion(s, step) {
  const sug = suggestion(s);
  if (!sug) return;
  const set = (id, list) => {
    const g = groupFor(s, id);
    if (!g || !list) return;
    s.picks[g.key] = list.filter(x => g.options.some(o => o.id === x && !o.closed)).slice(0, g.n);
  };
  if (step === "ab") {
    if (s.ab.mode === "buy") setMode(s, "array");
    const pool = poolOf(s);
    if (pool?.length === 6) s.ab.base = Object.fromEntries(sug.ab.map((k, i) => [k, pool[i]]));
    s.ab.plus = [...sug.plus];
  }
  if (step === "tal") { set("talents", sug.talents); set("familiar", sug.familiar); set("fist", sug.fist); }
  if (step === "pow") { set("style", sug.style); set("atwill", sug.atwill); set("powers", sug.powers); }
  if (step === "gear") s.gear[s.cls] = { armor: "", shield: false, melee: "", dual: false, ranged: "", ...sug.gear };
}

export const classOf = s => CLASSES[s.cls] ?? null;
/** The keys of an entry's feats a level 1 hero may take. */
export const featKeys = item => FEATS[item] ?? [];

/** What the hero would have after a change: [{key, from, to}] of the numbers and budgets it moves. */
export function changes(s, change) {
  const t = structuredClone(s);
  change(t);
  const a = digest(s), b = digest(t);
  return Object.keys(b).filter(k => a[k] !== undefined && a[k] !== b[k]).map(k => ({ key: k, from: a[k], to: b[k] }));
}
function digest(s) {
  const n = numbers(s);
  if (!n) return {};
  const out = {};
  if (n.ready) Object.assign(out, { ac: n.ac, pd: n.pd, md: n.md, hp: n.hp, init: n.init, recBonus: `${n.dieShown}${n.recBonus >= 0 ? "+" : ""}${n.recBonus}` });
  else out.die = n.dieShown;
  Object.assign(out, { rec: n.rec, disengage: n.disengage, penalty: n.pen.all, bg: bgBudget(s).total, feats: featSlots(s).total });
  for (const g of groupsOf(s)) if (g.step === "pow" && ["powers", "atwill"].includes(g.id)) out[`n_${g.id}`] = g.n;
  return out;
}

/* -------------------------------------------- */
/*  Small answers for the window                 */
/* -------------------------------------------- */

export const OVERTURE_ITEMS = Object.values(OVERTURE);
/** A builder closed right after opening leaves nothing behind. */
export const worthKeeping = s => !!(s.cls || s.kin || s.name.trim() || s.out.trim() || s.bgs.length || iconSpent(s) || AB.some(k => Number.isFinite(s.ab.base[k])));
/** Which ability the basic melee attack uses to hit and for damage. */
export function meleeAbility(s) {
  let k = "str";
  if (s.cls === "rogue") k = "dex";
  if (s.cls === "bard" || s.cls === "ranger") k = cpick(s, "melee")[0] ?? "dex";
  return { hit: s.cls === "wizard" && hasTalent(s, "mental-phenomenon") ? "int" : k, dmg: k };
}
/** Barbarian, fighter and paladin add Strength to the damage of thrown weapons, the others Dexterity. */
export const thrownStr = s => ["barbarian", "fighter", "paladin"].includes(s.cls);
export const rangedAbility = s => (s.cls === "wizard" && hasTalent(s, "mental-phenomenon") ? "int" : "dex");
/** The ability of the class's own spells; none for the classes without a spell list. */
export const spellAbility = s => ({ bard: "cha", cleric: "wis", sorcerer: "cha", wizard: "int" }[s.cls] ?? null);
/** How a borrowed spell of this list is read ("Intelligence" → the hero's ability); null when it is cast as printed. */
export const borrowSwap = (s, group) => (BORROW[group] ? { from: BORROW[group].from, to: BORROW[group].to(s, modsOf(s)) } : null);
