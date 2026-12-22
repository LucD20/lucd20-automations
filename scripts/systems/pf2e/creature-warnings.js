/**
 * Creature-building warnings: which parts of a creature break the guidelines of "Building Creatures" (GM Core).
 * Plain functions with no Foundry calls: used by tools/convert/check_creature.mjs (not yet by the NPC sheet, Q274).
 *
 * The checks, their thresholds and the "X % of the bestiary" figures come from pF2e See Simple Scale Statistics by
 * itamarcu/shemetz (MIT License, Copyright (c) 2022 itamarcu/shemetz; the full notice is in
 * creature-scale-tables.js). Differences: every Strike is looked at, not only the first; damage with several dice
 * terms is read; the Starfinder-only traits are left out.
 */
import { scaleOf, strikeAverage } from "./creature-scale.js";

const HIGH = new Set(["High", "Extreme"]);
const LOW = new Set(["Low", "Terrible"]);
const list = v => (Array.isArray(v) ? v : Object.keys(v ?? {}));

/** [trait, what is needed, kind, share of the bestiary that also lacks it (%)] */
const NEEDS = [
  ["aeon", "monitor", "trait", 9], ["angel", "celestial", "trait", 0], ["angel", "holy", "trait", 14], ["archon", "celestial", "trait", 0],
  ["archon", "holy", "trait", 0], ["azata", "celestial", "trait", 0], ["azata", "holy", "trait", 0], ["celestial", "holy", "trait", 12],
  ["daemon", "fiend", "trait", 0], ["daemon", "unholy", "trait", 0], ["demon", "fiend", "trait", 0], ["demon", "unholy", "trait", 2],
  ["devil", "fiend", "trait", 0], ["devil", "unholy", "trait", 2], ["fiend", "unholy", "trait", 2], ["protean", "monitor", "trait", 0],
  ["psychopomp", "monitor", "trait", 0], ["undead", "unholy", "trait", 5],
  ["azata", "cold-iron", "weakness", 0], ["celestial", "unholy", "weakness", 0], ["demon", "cold-iron", "weakness", 6], ["devil", "holy", "weakness", 2],
  ["fey", "cold-iron", "weakness", 21], ["fiend", "holy", "weakness", 20],
  ["daemon", "death-effects", "immunity", 0], ["devil", "fire", "immunity", 4], ["psychopomp", "death-effects", "immunity", 0],
  ["psychopomp", "disease", "immunity", 0], ["swarm", "precision", "immunity", 5],
  ["archon", "fear-effects", "immunity or resistance", 9], ["cold", "cold", "immunity or resistance", 4], ["fire", "fire", "immunity or resistance", 2],
  ["protean", "precision", "resistance", 0], ["psychopomp", "poison", "resistance", 0], ["psychopomp", "void", "resistance", 0]
];

/**
 * Rate a creature's statistics for its level.
 * @param {object} c { level, ac, hp, perception, saves: {fortitude, reflex, will}, abilities, skills, strikes: [{name, attack,
 *   traits, damage: [{damage, category}]}], spellcasting: [{name, dc, attack}], traits, weaknesses, resistances, immunities, otherSpeeds }
 * @returns {{ id: string, label: string, value: number, scale: string|null, delta: number }[]}
 */
export function rate(c) {
  const row = (id, label, value, type) => {
    const s = scaleOf(value, c.level, type);
    return { id, label, value, scale: s?.key ?? null, delta: s?.delta ?? 0 };
  };
  const out = [row("ac", "AC", c.ac, "ac"), row("hp", "HP", c.hp, "hp"), row("perception", "Perception", c.perception, "perception")];
  for (const s of ["fortitude", "reflex", "will"]) out.push(row(s, s[0].toUpperCase() + s.slice(1), c.saves?.[s], "save"));
  for (const [k, v] of Object.entries(c.abilities ?? {})) out.push(row(`ability-${k}`, k, v, "ability"));
  for (const [k, v] of Object.entries(c.skills ?? {})) out.push(row(`skill-${k}`, k, v, "skill"));
  (c.strikes ?? []).forEach((s, i) => {
    if (Number.isFinite(s.attack)) out.push(row(`attack-${i}`, `${s.name} attack`, s.attack, "strikeAttack"));
    const avg = strikeAverage(s.damage);
    if (avg > 0) out.push(row(`damage-${i}`, `${s.name} damage`, avg, "strikeDamage"));
  });
  (c.spellcasting ?? []).forEach((e, i) => {
    if (e.dc > 10) out.push(row(`dc-${i}`, `${e.name} DC`, e.dc, "spellDc"));
    if (e.attack > 0) out.push(row(`spell-attack-${i}`, `${e.name} attack`, e.attack, "spellAttack"));
  });
  return out;
}

/** The warnings for a creature: [{ id, text, share }], share = % of published creatures that break it too. */
export function warnings(c) {
  const rows = rate(c), by = Object.fromEntries(rows.map(r => [r.id, r])), out = [];
  const warn = (id, share, text) => { if (!out.some(w => w.id === id)) out.push({ id, share, text }); };
  const traits = new Set(c.traits ?? []);
  const like = id => rows.filter(r => r.id.startsWith(id));

  for (const id of ["ac", "perception", "fortitude", "reflex", "will"]) {
    const r = by[id];
    if (r.scale === "Extreme" && r.delta >= 3) warn(`higher-than-extreme-${id}`, 0.2, `${r.label} is far above Extreme.`);
    if (r.scale === "Terrible" && r.delta <= -2 && !(traits.has("ooze") && (id === "ac" || id === "reflex"))) warn(`lower-than-terrible-${id}`, 1.5, `${r.label} is far below Terrible.`);
  }
  for (const r of like("attack-")) {
    if (r.scale === "Extreme" && r.delta >= 2) warn(`higher-than-extreme-${r.id}`, 0.1, `${r.label} is above Extreme.`);
    if (r.scale === "Terrible" && r.delta <= -5) warn(`lower-than-terrible-${r.id}`, 0.1, `${r.label} is far below Terrible.`);
  }

  const has = { trait: x => traits.has(x), weakness: x => list(c.weaknesses).includes(x), immunity: x => list(c.immunities).includes(x),
    resistance: x => list(c.resistances).includes(x) };
  has["immunity or resistance"] = x => has.immunity(x) || has.resistance(x);
  for (const [trait, need, kind, share] of NEEDS) {
    if (traits.has(trait) && !has[kind](need)) warn(`missing-${trait}-${need}`, share, `${trait} creatures usually have the ${need} ${kind}.`);
  }
  if (traits.has("ooze") && by.ac.scale !== "Terrible") warn("ooze-ac-not-terrible", 8, "Oozes usually have a Terrible AC.");
  if (traits.has("swarm") && HIGH.has(by.hp.scale)) warn("swarm-hp-not-low", 8, "Swarms usually have low HP.");
  if (traits.has("wood") && !["fire", "incorporeal", "dragon"].some(t => traits.has(t)) && !["fire", "slashing"].some(has.weakness)) {
    warn("missing-wood-weaknesses", 2, "Wood creatures usually have a fire or slashing weakness.");
  }

  const attacks = like("attack-"), damage = like("damage-");
  const main = [by.ac, by.hp, by.fortitude, by.reflex, by.will, ...attacks, ...damage, ...like("dc-"), ...like("spell-attack-")].filter(r => r.scale);
  const defenses = [by.ac, by.fortitude, by.reflex, by.will];
  const saves = defenses.slice(1);
  const highs = main.filter(r => HIGH.has(r.scale)).length, lows = main.filter(r => LOW.has(r.scale)).length;
  if (!highs && lows) warn("no-high-statistics-at-least-one-low", 3, "Nothing is High or Extreme, but something is Low.");
  if (!lows) warn("no-low-statistics-at-all", 10, "This creature has no Low statistic.");
  if (c.level >= 2 && c.level <= 9 && lows < 2 && main.some(r => r.scale === "Extreme") && !main.some(r => r.scale === "Terrible")) {
    warn("extreme-statistic-without-low", 5, "An Extreme statistic without a Terrible one or two Low ones to pay for it.");
  }
  const highDefenses = defenses.filter(r => HIGH.has(r.scale)).length;
  if (highDefenses === 4) warn("all-high-defenses", 0.3, "AC and all three saves are High or Extreme.");
  if (c.level <= 5 && by.ac.scale === "Extreme") warn("extreme-ac-at-low-level", 3, "Extreme AC at a low level.");
  else if (saves.filter(r => r.scale === "Extreme").length > 1) warn("more-than-one-extreme-save", 0.2, "More than one Extreme save.");
  else if (highDefenses === 3 && !defenses.some(r => LOW.has(r.scale))) warn("three-high-defenses-no-low", 1, "Three High defenses and no Low one.");
  const pair = (a, b) => HIGH.has(a.scale) && HIGH.has(b.scale) && (a.scale === "Extreme" || b.scale === "Extreme");
  if (c.level >= 1 && pair(by.ac, by.hp)) warn("high-ac-and-hp", 1, "AC and HP are both high, one of them Extreme.");
  if (["physical", "all-damage"].some(has.resistance) && HIGH.has(by.hp.scale)) warn("broad-resistance-and-high-hp", 2, "A broad resistance on top of high HP.");
  if (c.level <= 5 && (list(c.otherSpeeds).includes("fly")) && (c.strikes ?? []).some(isRanged)) warn("fly-speed-at-low-level", 20, "Flies and shoots at level 5 or lower.");
  (c.strikes ?? []).forEach((s, i) => {
    const a = by[`attack-${i}`], d = by[`damage-${i}`];
    if (a && d && pair(a, d)) warn(`high-attack-and-damage-${i}`, 1.5, `${s.name}: attack and damage are both high, one of them Extreme.`);
    if (c.level < 2 || d?.scale !== "Extreme") return;
    if ((s.traits ?? []).includes("agile")) warn(`agile-extreme-damage-${i}`, 0.2, `${s.name} is agile and deals Extreme damage.`);
    if (isRanged(s)) warn(`ranged-extreme-damage-${i}`, 0.4, `${s.name} is ranged and deals Extreme damage.`);
  });
  return out;
}

const isRanged = s => Boolean(s.range) || (s.traits ?? []).some(t => /^(range|thrown|volley|reload|propulsive)/.test(t));
