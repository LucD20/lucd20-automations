#!/usr/bin/env node
/**
 * Review a PF2e creature against "Building Creatures": every statistic's scale for its level, then the warnings
 * (scripts/systems/pf2e/creature-warnings.js). Also the save DCs and area damage found in the abilities' text
 * (our own check, not the original module's). Other damage in abilities is not judged.
 *
 *   node tools/convert/check_creature.mjs draft.json              a creature, or a list of them
 *   node tools/convert/check_creature.mjs library.json Name       one creature of a list
 *   node tools/convert/check_creature.mjs --level 5               the tables' row for a level
 *
 * The JSON shape is the one rate() documents.
 */
import fs from "node:fs";
import { rate, warnings } from "../../scripts/systems/pf2e/creature-warnings.js";
import { scaleOf } from "../../scripts/systems/pf2e/creature-scale.js";
import { TABLES } from "../../scripts/systems/pf2e/creature-scale-tables.js";

const [file, arg] = process.argv.slice(2);
if (!file) { console.error("usage: check_creature.mjs <file.json> [name] | --level <n>"); process.exit(1); }

if (file === "--level") {
  scaleOf(1, 1, "ac"); // fills the tables
  for (const [name, rows] of Object.entries(TABLES)) {
    const row = rows[arg];
    if (row) console.log(name.padEnd(20), Object.entries(row).filter(([, v]) => v != null).map(([k, v]) => `${k} ${typeof v === "object" ? JSON.stringify(v) : v}`).join("  "));
  }
  // limited use (1d4 rounds) and unlimited area damage, GM Core
  const n = Number(arg);
  if (n >= 1) console.log("AREA_DAMAGE_LIMITED ".padEnd(20), `${n + 1}d6 (average ${Math.floor((n + 1) * 3.5)})`);
  process.exit(0);
}

const all = [JSON.parse(fs.readFileSync(file, "utf8"))].flat().filter(c => !arg || c.name === arg);
if (!all.length) { console.error(`no creature called ${arg}`); process.exit(1); }
for (const c of all) {
  console.log(`\n${c.name}, level ${c.level}`);
  const group = {};
  for (const r of rate(c)) if (r.scale) (group[r.scale] ??= []).push(`${r.label} ${r.value}`);
  for (const k of ["Extreme", "High", "Moderate", "Low", "Terrible"]) if (group[k]) console.log(`  ${k.padEnd(9)} ${group[k].join(", ")}`);
  const notes = [];
  for (const a of c.actions ?? []) {
    const text = a.text ?? "", parts = [];
    for (const [, dc] of text.matchAll(/@Check\[(?:fortitude|reflex|will)\|dc:(\d+)/g)) {
      const scale = scaleOf(Number(dc), c.level, "spellDc")?.key;
      parts.push(`DC ${dc} ${scale}`);
      if (scale === "Extreme") notes.push(`${a.name}: DC ${dc} is Extreme for the level.`);
    }
    // the first @Damage of an area ability, against (level + 1)d6
    const roll = /@Damage\[(.*?\])(?:,|\]|\|)/.exec(text.replace(/,(?=\(?\d+d)/g, " + "));
    const average = roll ? [...roll[1].matchAll(/(\d+)d(\d+)/g)].reduce((t, [, n, d]) => t + Number(n) * (Number(d) + 1) / 2, 0) : 0;
    if (average && /@Template|emanation|aura/i.test(text) && c.level >= 1) {
      const limit = (c.level + 1) * 3.5, share = Math.round(100 * average / limit);
      parts.push(`area damage ${average} = ${share} % of ${c.level + 1}d6`);
      if (share > 115) notes.push(`${a.name}: ${average} area damage is above ${c.level + 1}d6 (${limit}).`);
      else if (share > 60 && !/recharge|can.t use|once per|destroyed|dies|explode/i.test(text)) notes.push(`${a.name}: this much area damage usually has a recharge.`);
    }
    if (parts.length) console.log(`  ability   ${a.name}: ${[...new Set(parts)].join(", ")}`);
  }
  for (const n of notes) console.log(`  ! ${n}`);
  const w = warnings(c);
  if (!w.length && !notes.length) console.log("  no warnings");
  for (const { text, share } of w) console.log(`  ! ${text} (${share < 10 ? "only " : ""}${share} % of published creatures do this)`);
}
