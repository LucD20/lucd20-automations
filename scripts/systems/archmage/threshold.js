import { MODULE_ID, error, localize } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
import { levelOf } from "./card.js";

/**
 * 13th Age: HP-Threshold Targeting (PLAN §31.3 item 12, §31.14). Many control spells only work on a target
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

function cardText(message) {
  const div = document.createElement("div");
  div.innerHTML = String(message?.content ?? "").replace(/</g, " <"); // rows would run together
  return (div.textContent ?? "").replace(/\s+/g, " ");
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
  const text = cardText(message);
  const n = text.match(/\b(\d+)\s*(?:hp|hit points)\s+or\s+(?:fewer|less)\b/i);
  if (n && Number(n[1]) > 0) return { kind: "number", max: Number(n[1]) };
  const attacker = message.flags.archmage.actor ? fromUuidSync(message.flags.archmage.actor) : null;
  if (/\b(?:fewer|less) (?:hp|hit points) than (?:you|the caster|your)\b/i.test(text) && attacker) {
    return { kind: "self", max: hp(attacker) - 1 };
  }
  if (/\b(?:control|hp|hit point) threshold\b/i.test(text)) {
    const max = tableThreshold(levelOf(attacker));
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

async function announce(message) {
  if (!game.user.isActiveGM || !active || message.getFlag?.(MODULE_ID, FLAG)) return;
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
    lines.push(`<li class="${ok ? "lucd20-am-ok" : "lucd20-am-fail"}">${esc(L(ok ? "Valid" : "Invalid", { name: token.name ?? actor.name }))}</li>`);
  }
  if (!lines.length) return;
  await message.setFlag?.(MODULE_ID, FLAG, true);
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
    feature.on("createChatMessage", message => { announce(message).catch(err => error("archmageThreshold failed.", err)); });
    feature.onCleanup(() => { active = null; });
  }
});

export const _test = { announce, cardText };
