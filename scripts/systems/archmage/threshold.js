import { MODULE_ID, error, localize } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
import { levelOf, rowLabel, textWithNames, mountNames } from "./card.js";

/**
 * 13th Age: HP-Threshold Targeting (PLAN §33.3 item 12, §33.14). Many control spells only work on a target
 * with N hit points or fewer (the card's target line, at the spell's level: "Target with 64 hp or fewer"),
 * with fewer hit points than the caster, or under the bard's control threshold (a table by level, entered
 * by the GM in this feature's settings; the book's numbers are not shipped). The book says the GM tells
 * the player whether a target qualifies. When such a card appears, the active GM's client whispers the
 * caster's player and the GMs one line per target: valid or not. Never the target's HP. A card with a
 * hidden target goes to the GMs only. Apply Attack Results then leaves an ineligible target untouched.
 */

const L = (key, data) => localize(`LUCD20.Archmage.Threshold.${key}`, data);
const esc = v => Handlebars.escapeExpression(String(v ?? ""));
const hp = actor => Number(actor?.system?.attributes?.hp?.value) || 0;
const FLAG = "amThreshold";
let active = null;

const sysLabel = (key, fallback) => (game.i18n.has(key) ? game.i18n.localize(key) : fallback).toLowerCase();

/**
 * The card's text that says who can be targeted: { target: the Target row, rest: the other rows that may say it
 * (a trigger, a monster's attack line, a spell-level row), all: the whole card }. Hit, Miss and natural-roll rows
 * are left out of `rest`: "10 hp or fewer after the damage" there is a rider on the hit, not a limit on the targets.
 */
function cardText(message) {
  const div = document.createElement("div");
  div.innerHTML = String(message?.content ?? "").replace(/</g, " <"); // rows would run together
  const text = row => (row.textContent ?? "").replace(/\s+/g, " ").trim();
  const target = sysLabel("ARCHMAGE.CHAT.target", "Target");
  const outcomes = ["hit", "miss"].map(k => sysLabel(`ARCHMAGE.CHAT.${k}`, k));
  const rows = [...div.querySelectorAll(".card-prop")];
  return {
    target: rows.filter(r => rowLabel(r) === target).map(text).join(" "),
    rest: rows.filter(r => {
      const label = rowLabel(r);
      return label !== target && !outcomes.some(o => ` ${label} `.includes(` ${o} `)) && !/natural|\beven\b|\bodd\b|crit|escalation/.test(label);
    }).map(text).join(" "),
    all: text(div)
  };
}

/** The bard's control threshold for a level, from the setting ("10, 20, 30, ..."; level 1 first). */
export function tableThreshold(level) {
  const list = String(active?.get("table") ?? "").split(/[,;\s]+/).map(Number).filter(n => Number.isFinite(n) && n > 0);
  if (!list.length) return null;
  return list[Math.max(0, Math.min(list.length - 1, (Number(level) || 1) - 1))];
}

/** What the card's attack needs of its targets: { kind: "number", max } | { kind: "self", max } | null. */
export function thresholdFor(message) {
  if (!active || !message?.flags?.archmage?.targets?.length) return null;
  const { target, rest, all } = cardText(message);
  const text = `${target} ${rest}`;
  const attacker = message.flags.archmage.actor ? fromUuidSync(message.flags.archmage.actor) : null;
  const casterLevel = levelOf(attacker);
  const n = target.match(/\b(\d+)(\*?)\s*(?:hp|hit points)\s+or\s+(?:fewer|less)\b/i)
    ?? rest.match(/\b(?:targets?|enemy|enemies|creatures?|foes?) with (\d+)(\*?)\s*(?:hp|hit points)\s+or\s+(?:fewer|less)\b/i);
  // "34* hp": the star stands for the bard's table at the caster's level; the number is the first level's.
  if (n?.[2]) {
    const max = tableThreshold(casterLevel) ?? (casterLevel <= 1 ? Number(n[1]) : 0);
    return max ? { kind: "table", max } : null;
  }
  if (n && Number(n[1]) > 0) return { kind: "number", max: Number(n[1]) };
  if (/\b(?:fewer|less) (?:hp|hit points) than (?:you|the caster|your)\b/i.test(text) && attacker) {
    return { kind: "self", max: hp(attacker) - 1 };
  }
  // A feat may name "the spell's hit point threshold"; one that names the threshold of an effect is about a rider.
  if (/\b(?:control|hp|hit point) thresholds?\b/i.test(text) || /\bspell['’]s (?:control|hp|hit point) threshold\b/i.test(all)) {
    const max = tableThreshold(casterLevel);
    if (max) return { kind: "table", max };
  }
  return null;
}

/** Is this target under the card's threshold? true / false, or null when the card has none. */
export function eligible(message, actor) {
  const t = thresholdFor(message);
  if (!t || !actor) return null;
  return hp(actor) <= t.max;
}

async function announce(message, { again = false } = {}) {
  if (!game.user.isActiveGM || !active || (!again && message.getFlag?.(MODULE_ID, FLAG))) return;
  const t = thresholdFor(message);
  if (!t) return;
  const seen = new Set();
  const lines = [];
  let hidden = false;
  for (const uuid of message.flags.archmage.targets) {
    if (seen.has(uuid)) continue;
    seen.add(uuid);
    const token = fromUuidSync(uuid);
    const actor = token?.actor;
    if (!actor) continue;
    if (token.hidden) hidden = true;
    const ok = hp(actor) <= t.max;
    lines.push(`<li class="${ok ? "lucd20-am-ok" : "lucd20-am-fail"}">${textWithNames(marks => L(ok ? "Valid" : "Invalid", marks), { name: token })}</li>`);
  }
  if (!lines.length) return;
  if (!again) await message.setFlag?.(MODULE_ID, FLAG, true);
  const rule = t.kind === "self" ? L("RuleSelf") : L("RuleNumber", { max: t.max });
  const gms = game.users.filter(u => u.isGM).map(u => u.id);
  const author = message.author?.id ?? message.user?.id;
  await ChatMessage.create({
    speaker: { alias: L("Speaker") },
    content: `<div class="lucd20-am-turn"><header>${esc(L("Title", { rule }))}</header><ul>${lines.join("")}</ul></div>`,
    whisper: hidden || !author ? gms : [...new Set([...gms, author])],
    flags: { [MODULE_ID]: { archmageThreshold: true } }
  });
}

defineFeature({
  id: "archmageThreshold",
  category: "archmage",
  systems: ["archmage"],
  scope: "world",
  defaultEnabled: true,
  settings: {
    table: { kind: "string", default: "" }
  },

  enable(feature) {
    active = feature;
    mountNames(feature);
    // Retarget: the new targets are checked too.
    feature.on("updateChatMessage", (message, changes) => {
      if (foundry.utils.getProperty(changes, "flags.archmage.targets")) announce(message, { again: true }).catch(err => error("archmageThreshold failed.", err));
    });
    feature.on("createChatMessage", message => { announce(message).catch(err => error("archmageThreshold failed.", err)); });
    feature.onCleanup(() => { active = null; });
  }
});

export const _test = { announce, cardText };
