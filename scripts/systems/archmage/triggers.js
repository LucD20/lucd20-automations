import { MODULE_ID, error, localize } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
import { onTurns } from "../pf2e/rules.js";
import { combatFor } from "./card.js";

/**
 * 13th Age: Monster Triggers (PLAN §33.3 item 11, §33.13). GM only. A monster's traits, nastier
 * specials and actions say what happens "when it is first staggered", "when the escalation die is 3+",
 * "when it dies", "at the start of each of its turns". The system keeps that as text. This reads each
 * NPC's item texts, sentence by sentence, and whispers the GM the sentence when it comes up:
 * - staggered: when the system marks the monster Staggered (once per battle per token and ability);
 * - escalation: when the die first reaches the number in a battle (not "unless ... N+", not "N or below");
 * - death: when the system marks it Dead (sentences about an ally's or a creature's death are skipped);
 * - turn start: at the start of each of its turns, with its "while staggered" lines once it is staggered.
 * Only the GM sees the cards; nothing about HP is said.
 */

const L = (key, data) => localize(`LUCD20.Archmage.Triggers.${key}`, data);
const esc = v => Handlebars.escapeExpression(String(v ?? ""));
const TYPES = new Set(["trait", "nastierSpecial", "action", "power"]);
const FLAG = "amTriggers";
let active = null;

function plain(html) {
  const div = document.createElement("div");
  div.innerHTML = String(html ?? "").replace(/<\/(p|li|h\d)>/gi, ". ").replace(/<br\s*\/?>/gi, ". ");
  return (div.textContent ?? "").replace(/\[\[(?:\/\w+\s+)?([^\]]*)\]\]/g, "$1").replace(/\s+/g, " ")
    .replace(/([.!?:])(?:\s*\.)+/g, "$1").trim();
}

const sentences = text => text.split(/(?<=[.!?])\s+(?=[A-Z*])/).map(s => s.replace(/^[.\s]+/, "").trim()).filter(s => s.length > 3);

/** One sentence's trigger: { event, threshold? } or null. */
export function classify(sentence) {
  const s = sentence.toLowerCase();
  const esc6 = s.match(/escalation die (?:is|reaches|hits|becomes) (\d+)\s*(\+|or more|or higher|or above|or below|or less)?/);
  if (esc6 && !/\bunless\b|\buntil\b/.test(s.slice(0, esc6.index)) && !/or below|or less/.test(esc6[2] ?? "")
    && (esc6[2] || /reaches|hits|becomes/.test(esc6[0]))) return { event: "escalation", threshold: Number(esc6[1]) };
  const turnStart = /\bat the start of (?:each of )?(?:its|their|the [\w\s-]{1,30}'s) turns?\b/.test(s);
  if (/\bnot staggered\b/.test(s)) return turnStart ? { event: "turnStart" } : null;
  if (/\bwhile (?:[\w\s-]{0,40} )?(?:is )?staggered\b/.test(s) || /\b1\/battle while staggered\b/.test(s)) return { event: "whileStaggered" };
  if (/\b(?:when|whenever|the first time|the second time|once)\b[^.]{0,80}\bstaggered\b/.test(s) && !/\bif the target is staggered\b/.test(s)) return { event: "staggered" };
  const death = s.match(/\b(?:when|whenever|the first time)\b([^.]{0,80}?)\b(dies|drops to 0|is reduced to 0|is dropped to 0)\b/);
  if (death && !/\b(ally|allies|member|enemy|enemies|creature|mook in|another|other)\b/.test(death[1])) return { event: "death" };
  if (turnStart) return { event: "turnStart" };
  return null;
}

/** All triggers in an NPC's items. */
export function triggersOf(actor) {
  if (actor?.type !== "npc") return [];
  const out = [];
  for (const item of actor.items ?? []) {
    if (!TYPES.has(item.type)) continue;
    const text = [item.name.match(/\(([^)]*)\)/)?.[1], plain(item.system?.description?.value)].filter(Boolean).join(". ");
    for (const sentence of sentences(text)) {
      const found = classify(sentence);
      if (found) out.push({ item, sentence, ...found });
    }
  }
  return out;
}

function escalation(combat) {
  const util = game.archmage?.ArchmageUtility;
  if (typeof util?.getEscalation === "function") return util.getEscalation(combat);
  return Math.max(0, Math.min(6, (Number(combat?.round) || 0) - 1));
}

const tokenOf = actor => actor?.token ?? canvas.tokens?.placeables?.find(t => t.actor === actor)?.document ?? null;
const gmIds = () => game.users.filter(u => u.isGM).map(u => u.id);

/** A sentence as a short key: two sentences of one ability are two triggers. */
const hash = text => { let h = 0; for (const c of text) h = (h * 31 + c.codePointAt(0)) >>> 0; return h.toString(36); };

/** Fire once per battle: true the first time for this key. */
async function once(combat, key) {
  if (!combat?.setFlag) return true;
  const fired = combat.getFlag(MODULE_ID, FLAG) ?? {};
  if (fired[key]) return false;
  await combat.setFlag(MODULE_ID, FLAG, { ...fired, [key]: true });
  return true;
}

async function post(title, lines) {
  if (!lines.length) return;
  await ChatMessage.create({
    speaker: { alias: L("Speaker") },
    content: `<div class="lucd20-am-turn lucd20-am-trigger"><header>${esc(title)}</header><ul>${lines.map(l => `<li><strong>${esc(l.name)} — ${esc(l.item)}:</strong> ${esc(l.sentence)}</li>`).join("")}</ul></div>`,
    whisper: gmIds(),
    flags: { [MODULE_ID]: { archmageTrigger: true } }
  });
}

/** Staggered / Dead marked by the system. */
async function onStatus(actor, status) {
  const combat = combatFor(actor);
  if (!game.user.isActiveGM || !active || !combat?.started) return;
  const event = status === "staggered" ? "staggered" : status === "dead" ? "death" : null;
  if (!event || !active.get(event)) return;
  const token = tokenOf(actor);
  const lines = [];
  for (const t of triggersOf(actor)) {
    const wanted = event === "staggered" ? ["staggered", "whileStaggered"] : ["death"];
    if (!wanted.includes(t.event)) continue;
    if (!(await once(combat, `${token?.id ?? actor.id}|${t.item.id}|${t.event}|${hash(t.sentence)}`))) continue;
    lines.push({ name: token?.name ?? actor.name, item: t.item.name, sentence: t.sentence });
  }
  await post(L(event === "staggered" ? "Staggered" : "Death", { name: token?.name ?? actor.name }), lines);
}

/** The escalation die went up: abilities that wake at N+. */
async function onRound(combat) {
  if (!game.user.isActiveGM || !active?.get("escalation") || !combat?.started) return;
  const die = escalation(combat);
  const lines = [];
  for (const c of combat.combatants ?? []) {
    const actor = c.actor;
    if (!actor || actor.statuses?.has?.("dead")) continue;
    for (const t of triggersOf(actor)) {
      if (t.event !== "escalation" || t.threshold > die) continue;
      if (!(await once(combat, `${c.tokenId ?? actor.id}|${t.item.id}|esc${t.threshold}|${hash(t.sentence)}`))) continue;
      lines.push({ name: c.name ?? actor.name, item: t.item.name, sentence: t.sentence });
    }
  }
  await post(L("Escalation", { die }), lines);
}

/** Start of a monster's turn: its "at the start of its turn" lines, and "while staggered" once staggered. */
async function onTurnStart(combatant) {
  if (!active?.get("turnStart")) return;
  const actor = combatant.actor;
  if (actor?.type !== "npc" || actor.statuses?.has?.("dead")) return;
  const staggered = actor.statuses?.has?.("staggered");
  const lines = triggersOf(actor)
    .filter(t => t.event === "turnStart" || (staggered && t.event === "whileStaggered"))
    .map(t => ({ name: combatant.name ?? actor.name, item: t.item.name, sentence: t.sentence }));
  await post(L("TurnStart", { name: combatant.name ?? actor.name }), lines);
}

defineFeature({
  id: "archmageTriggers",
  category: "archmage",
  systems: ["archmage"],
  scope: "world",
  gmOnly: true,
  defaultEnabled: true,
  settings: {
    staggered: { kind: "boolean", default: true },
    escalation: { kind: "boolean", default: true },
    death: { kind: "boolean", default: true },
    turnStart: { kind: "boolean", default: true }
  },

  enable(feature) {
    active = feature;
    feature.on("createActiveEffect", effect => {
      const actor = effect.parent;
      if (actor?.type !== "npc") return;
      for (const status of effect.statuses ?? []) onStatus(actor, status).catch(err => error("archmageTriggers failed.", err));
    });
    feature.on("updateCombat", (combat, change) => {
      if ("round" in (change ?? {})) onRound(combat).catch(err => error("archmageTriggers: round failed.", err));
    });
    onTurns(feature, { start: combatant => onTurnStart(combatant) });
    feature.onCleanup(() => { active = null; });
  }
});

export const _test = { onStatus, onRound, onTurnStart, plain, sentences };
