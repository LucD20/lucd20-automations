import { MODULE_ID, error, localize } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
import { addMoveRule } from "../../core/movement-block.js";
import { onTurns } from "../pf2e/rules.js";
import { addCheck, markNoTrigger, dropNoTrigger, mountNoTrigger } from "./card.js";
import { opportunityItem, areEnemies, hasDisengaged } from "./engagement.js";

/**
 * 13th Age: Conditions with teeth (PLAN §33.3 item 3). The system gives most 2e conditions an icon and
 * a text; this makes them do what the text says.
 * - Shocked: every d20 is rolled twice and the lower kept, also when the roll would have been 2d20 keep
 *   highest (power attacks, and the saves Turn Automation rolls).
 * - Hindered: only a no-trigger attack (a basic attack, a monster's first melee attack, which is then
 *   marked no-trigger); anything else asks first.
 * - Stunned: no actions (anything asks first; a successful start-of-turn save allows one).
 * - Charmed: no attacks (asks first).
 * - Stuck, Grabbed: players can't move the token (the GM can, e.g. for a teleport); a grabbed one can after a
 *   successful disengage check that turn (Engagement).
 * - Confused: at the start of its turn, a random ally nearby is named as the target of its half-damage
 *   no-trigger attack.
 * - Invisible target: before anything else, a 50% chance the attack misses it outright (no miss damage);
 *   rolled on the attacker's client when the card appears, read by Apply Attack Results.
 */

const L = (key, data) => localize(`LUCD20.Archmage.Conditions.${key}`, data);
const esc = v => Handlebars.escapeExpression(String(v ?? ""));
const has = (actor, id) => !!actor?.statuses?.has?.(id);
let active = null;

/** The d20 for a creature's own rolls: "2d20kl" while shocked (2e). */
export function d20For(actor) {
  return active?.get("shocked") && has(actor, "shocked") ? "2d20kl" : "1d20";
}

/** Replace every d20 term (d20, 1d20, 2d20kh) of an attack text with 2d20kl. */
export function shockText(text) {
  return String(text ?? "").replace(/\b\d*d20(?:k[hl]\d*)?/gi, "2d20kl");
}

const isAttack = item => !!String(item?.system?.attack?.value ?? "").trim();
const isBasicAttack = (item, actor) => /basic/i.test(item?.name ?? "") || (actor?.type === "npc" && opportunityItem(actor) === item);

/** Why this creature should not use this item now (a lang key), and whether it becomes a no-trigger attack. */
export function gateFor(actor, item) {
  if (!actor || !item || !active) return null;
  if (active.get("stunned") && has(actor, "stunned")) return { key: "Stunned" };
  if (active.get("hindered") && has(actor, "hindered")) {
    if (isAttack(item) && isBasicAttack(item, actor)) return { key: null, noTrigger: true };
    return { key: "Hindered" };
  }
  if (active.get("charmed") && has(actor, "charmed") && isAttack(item)) return { key: "Charmed" };
  return null;
}

async function confirm(key, actor, item) {
  const DialogV2 = foundry.applications?.api?.DialogV2;
  if (!DialogV2?.confirm) return true;
  return DialogV2.confirm({
    window: { title: L("ConfirmTitle") },
    content: `<p>${esc(L(key, { name: actor.name, item: item.name }))}</p>`,
    rejectClose: false
  });
}

/** Confused: name a random ally nearby (6 squares) at the start of its turn. */
async function confusedTurn(combatant) {
  const actor = combatant.actor;
  const token = combatant.token?.object ?? canvas.tokens?.get?.(combatant.tokenId);
  if (!token || !has(actor, "confused") || has(actor, "dead") || !((Number(actor.system?.attributes?.hp?.value) || 0) > 0)) return;
  const size = canvas.grid?.size ?? 100;
  const allies = canvas.tokens.placeables.filter(t => t !== token && t.actor && !areEnemies(token, t)
    && (t.document.disposition === token.document.disposition)
    && (Number(t.actor.system?.attributes?.hp?.value) || 0) > 0 && !has(t.actor, "dead")
    && Math.hypot(t.document.x - token.document.x, t.document.y - token.document.y) <= 6 * size);
  const pick = allies.length ? allies[Math.floor(Math.random() * allies.length)] : null;
  const hidden = token.document.hidden || pick?.document.hidden;
  await ChatMessage.create({
    speaker: { alias: token.name },
    whisper: hidden ? game.users.filter(u => u.isGM).map(u => u.id) : [],
    content: `<div class="lucd20-am-turn"><header>${esc(L("ConfusedTitle", { name: token.name }))}</header><ul><li class="lucd20-am-fail">${esc(pick ? L("ConfusedPick", { name: token.name, ally: pick.name }) : L("ConfusedNone", { name: token.name }))}</li></ul></div>`,
    flags: { [MODULE_ID]: { archmageConfused: true } }
  });
}

/** Invisible targets: the 50% flat miss, rolled once per target when the attack card appears, and for new targets after Retarget. */
async function invisibleCheck(message) {
  const targets = message.flags?.archmage?.targets ?? [];
  if (!targets.length) return;
  const known = message.getFlag(MODULE_ID, "amInvisible") ?? [];
  const result = [...known]; // a list: uuids can't be flag keys (PLAN §26.6)
  for (const uuid of new Set(targets)) {
    if (known.some(x => x.target === uuid)) continue;
    const actor = fromUuidSync(uuid)?.actor;
    if (!has(actor, "invisible")) continue;
    const roll = await new Roll("1d100").evaluate();
    result.push({ target: uuid, roll: roll.total, missed: roll.total <= 50 });
  }
  if (result.length > known.length) await message.setFlag(MODULE_ID, "amInvisible", result);
}

defineFeature({
  id: "archmageConditions",
  category: "archmage",
  systems: ["archmage"],
  scope: "world",
  defaultEnabled: true,
  settings: {
    shocked: { kind: "boolean", default: true },
    hindered: { kind: "boolean", default: true },
    stunned: { kind: "boolean", default: true },
    charmed: { kind: "boolean", default: true },
    stuck: { kind: "boolean", default: true },
    confused: { kind: "boolean", default: true },
    invisible: { kind: "boolean", default: true }
  },

  enable(feature) {
    active = feature;
    const ItemClass = CONFIG.Item?.documentClass;
    // Shocked: the system builds the attack text on a throwaway copy of the item, just after its own
    // fighter-momentum step; the d20s are swapped there.
    if (typeof ItemClass?.prototype?._handleFighterMomentum === "function") {
      feature.wrap(ItemClass.prototype, "_handleFighterMomentum", async function (original, itemToRender, ...rest) {
        const result = await original(itemToRender, ...rest);
        const actor = this.itemActor ?? this.actor;
        if (feature.get("shocked") && has(actor, "shocked") && itemToRender?.system?.attack?.value) {
          itemToRender.system.attack.value = shockText(itemToRender.system.attack.value);
        }
        return result;
      });
    }
    // Stunned, hindered, charmed: ask before the power is used.
    if (typeof ItemClass?.prototype?.roll === "function") {
      feature.wrap(ItemClass.prototype, "roll", async function (original, ...args) {
        const actor = this.itemActor ?? this.actor;
        const gate = gateFor(actor, this);
        if (gate?.key && !(await confirm(gate.key, actor, this))) return null;
        if (gate?.noTrigger) markNoTrigger(actor);
        try {
          return await original(...args);
        } finally {
          if (gate?.noTrigger) dropNoTrigger(actor.uuid); // called off: the next attack must not get it
        }
      });
    }
    // Stuck and grabbed: players can't move the token.
    feature.onCleanup(addMoveRule("archmageStuck", doc => {
      if (!feature.get("stuck")) return null;
      if (has(doc.actor, "stuck")) return "LUCD20.Archmage.Conditions.StuckMove";
      if (has(doc.actor, "grabbed") && !hasDisengaged(doc)) return "LUCD20.Archmage.Conditions.GrabbedMove";
      return null;
    }));
    onTurns(feature, {
      start: combatant => (feature.get("confused") ? confusedTurn(combatant) : null)
    });
    feature.on("createChatMessage", message => {
      if (!feature.get("invisible") || !message.isAuthor) return;
      addCheck(message, invisibleCheck(message).catch(err => error("archmageConditions: invisible failed.", err)));
    });
    // Retarget: whoever changed the targets rolls for the new ones.
    feature.on("updateChatMessage", (message, changes, options, userId) => {
      if (!feature.get("invisible") || userId !== game.user.id || !foundry.utils.getProperty(changes, "flags.archmage.targets")) return;
      invisibleCheck(message).catch(err => error("archmageConditions: invisible failed.", err));
    });
    mountNoTrigger(feature);
    feature.onCleanup(() => { active = null; });
  }
});

export const _test = { confusedTurn, invisibleCheck };
