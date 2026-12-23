import { MODULE_ID, error, localize } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
import { onTurns } from "../pf2e/rules.js";
import { is2e, deathShare } from "./card.js";
import { d20For } from "./conditions.js";
import { takeAssist } from "./rally.js";
import { noteOngoing } from "./encounter-report.js";

/**
 * 13th Age: Turn Automation (PLAN §33.3 item 2). On the active GM's client:
 * - End of a creature's turn: its ongoing damage is dealt (a crit's doubled first tick, then back to ×1;
 *   halved when our Apply Attack Results recorded that resistance beat the attack; mooks take none), then a
 *   save is rolled for every "save ends" effect (easy 6+, normal 11+, hard 16+, plus the actor's save bonus)
 *   and the effect is removed on a success. One card lists it all.
 * - Start of a PC's turn at 0 HP or below (not dead): the death save, 2e bands: 15 or less adds a skull;
 *   16–19 spends a recovery and wakes (no other action this turn); 20+ also acts normally.
 * - Start of a Stunned creature's turn (2e): a hard save; a success allows one action, the condition stays.
 * - Death: a PC at negative half its max HP (or the share an active feat names), or at its last skull, gets the Dead condition.
 * The system's own start/end-of-turn card still lists effects; its save buttons are no longer needed.
 */

const L = (key, data) => localize(`LUCD20.Archmage.Turns.${key}`, data);
const esc = v => Handlebars.escapeExpression(String(v ?? ""));
const SAVE_TARGET = { EasySaveEnds: 6, NormalSaveEnds: 11, HardSaveEnds: 16 };
const roundUp = v => Math.sign(v) * Math.ceil(Math.abs(v));

const isMook = actor => [actor?.system?.details?.role?.value, actor?.system?.details?.roleB?.value]
  .some(v => String(v ?? "").toLowerCase().includes("mook"));
const hasStatus = (actor, id) => !!actor?.statuses?.has?.(id) || (actor?.effects ?? []).some(e => e.active && e.statuses?.has?.(id));
const saveBonus = actor => Number(actor?.system?.attributes?.saves?.bonus) || 0;

/** Who may see this creature's card: everyone, unless its token is hidden (then the GMs). */
function whisperFor(combatant) {
  if (!combatant?.hidden && !combatant?.token?.hidden) return [];
  return game.users.filter(u => u.isGM).map(u => u.id);
}

async function post(combatant, title, lines, rolls) {
  if (!lines.length) return;
  const whisper = whisperFor(combatant);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: combatant.actor, token: combatant.token }),
    content: `<div class="lucd20-am-turn"><header>${esc(title)}</header><ul>${lines.map(l => `<li class="${l.cls ?? ""}">${l.html}</li>`).join("")}</ul></div>`,
    rolls,
    whisper,
    flags: { [MODULE_ID]: { archmageTurn: true } }
  });
}

async function rollD20(actor) {
  const bonus = saveBonus(actor) + await takeAssist(actor); // a combat assist: +2 once
  const d20 = d20For(actor); // shocked: 2d20 keep lowest
  return new Roll(bonus ? `${d20} + ${bonus}` : d20).evaluate();
}

async function endOfTurn(feature, combatant) {
  const actor = combatant.actor;
  if (!actor || hasStatus(actor, "dead")) return;
  const lines = [];
  const rolls = [];

  if (feature.get("ongoing")) {
    for (const effect of [...actor.effects]) {
      const raw = Number(effect.flags?.archmage?.ongoingDamage);
      if (!effect.active || !raw) continue;
      if (raw > 0 && isMook(actor) && feature.get("mooksImmune")) {
        lines.push({ html: esc(L("MookImmune", { name: effect.name })) });
        continue;
      }
      const mult = Math.max(1, Math.floor(Number(effect.flags.archmage.ongoingDamageMultiplier) || 1));
      let value = roundUp(raw * mult);
      if (value > 0 && effect.flags?.[MODULE_ID]?.resisted) value = Math.floor(value / 2);
      const hp = Number(actor.system.attributes.hp.value) || 0;
      if (value >= 0) await actor.update({ "system.attributes.hp.value": hp - value });
      else await actor.update({ "system.attributes.hp.value": Math.max(0, hp) - value });
      noteOngoing(actor, effect, value);
      if (mult > 1) await effect.update({ "flags.archmage.ongoingDamageMultiplier": 1 });
      const type = effect.flags.archmage.ongoingDamageType ?? "";
      lines.push({ cls: "lucd20-am-dmg", html: esc(value >= 0 ? L("Ongoing", { name: effect.name, value, type }) : L("OngoingHeal", { name: effect.name, value: -value })) });
    }
  }

  // Killed by it (a creature at 0 HP, a PC past its limit): no saves. The Dead mark may still be on its way.
  const max = Number(actor.system.attributes.hp.max) || 0;
  const now = Number(actor.system.attributes.hp.value) || 0;
  const killed = lines.length > 0 && (hasStatus(actor, "dead") || (actor.type === "character" ? max > 0 && now <= -max * deathShare(actor) : now <= 0));

  if (feature.get("saves") && !killed) {
    for (const effect of [...actor.effects]) {
      const target = SAVE_TARGET[effect.flags?.archmage?.duration];
      if (!effect.active || !target) continue;
      const roll = await rollD20(actor);
      rolls.push(roll);
      const success = roll.total >= target;
      if (success) await effect.delete();
      lines.push({
        cls: success ? "lucd20-am-ok" : "lucd20-am-fail",
        html: esc(L(success ? "SaveOk" : "SaveFail", { name: effect.name, total: roll.total, target }))
      });
    }
  }
  await post(combatant, L("EndTitle", { name: combatant.name }), lines, rolls);
}

async function markDead(actor) {
  if (hasStatus(actor, "dead")) return;
  try {
    await actor.toggleStatusEffect("dead", { active: true, overlay: true });
  } catch (err) {
    error("archmageTurns: could not mark dead.", err);
  }
}

async function deathSave(feature, combatant, lines, rolls) {
  const actor = combatant.actor;
  const roll = await rollD20(actor);
  rolls.push(roll);
  const total = roll.total;
  const skulls = actor.system.attributes.saves?.deathFails ?? {};
  if (total <= 15) {
    const max = Number(skulls.max) || (is2e() ? 5 : 4);
    const value = Math.min(max, (Number(skulls.value) || 0) + 1);
    await actor.update({ "system.attributes.saves.deathFails.value": value });
    lines.push({ cls: "lucd20-am-fail", html: esc(L("DeathFail", { total, skulls: value, max })) });
    if (typeof actor.rechargeDesperate === "function") await actor.rechargeDesperate().catch(() => {});
    if (value >= max && feature.get("death")) {
      await markDead(actor);
      lines.push({ cls: "lucd20-am-fail", html: esc(L("Dead")) });
    }
    return;
  }
  if (typeof actor.rollRecovery === "function") await actor.rollRecovery({ createMessage: true });
  lines.push({ cls: "lucd20-am-ok", html: esc(L(total >= 20 ? "DeathTwenty" : "DeathUp", { total })) });
}

async function startOfTurn(feature, combatant) {
  const actor = combatant.actor;
  if (!actor || hasStatus(actor, "dead")) return;
  const lines = [];
  const rolls = [];
  const hp = Number(actor.system.attributes.hp?.value) || 0;
  if (feature.get("deathSaves") && actor.type === "character" && hp <= 0) {
    await deathSave(feature, combatant, lines, rolls);
  } else if (feature.get("stunned") && is2e() && hasStatus(actor, "stunned")) {
    const roll = await rollD20(actor);
    rolls.push(roll);
    const ok = roll.total >= 16;
    lines.push({ cls: ok ? "lucd20-am-ok" : "lucd20-am-fail", html: esc(L(ok ? "StunnedOk" : "StunnedFail", { total: roll.total })) });
  }
  await post(combatant, L("StartTitle", { name: combatant.name }), lines, rolls);
}

defineFeature({
  id: "archmageTurns",
  category: "archmage",
  systems: ["archmage"],
  scope: "world",
  gmOnly: true,
  defaultEnabled: true,
  settings: {
    ongoing: { kind: "boolean", default: true },
    saves: { kind: "boolean", default: true },
    deathSaves: { kind: "boolean", default: true },
    stunned: { kind: "boolean", default: true },
    death: { kind: "boolean", default: true },
    mooksImmune: { kind: "boolean", default: true }
  },

  enable(feature) {
    // One after the other: the turn that ends is settled (and its card posted) before the next one starts.
    let queue = Promise.resolve();
    const later = fn => (queue = queue.then(fn).catch(err => error("archmageTurns failed.", err)));
    onTurns(feature, {
      end: combatant => later(() => endOfTurn(feature, combatant)),
      start: combatant => later(() => startOfTurn(feature, combatant))
    });
    // Death by damage: a PC at negative half its max HP.
    feature.on("updateActor", (actor, change) => {
      if (!game.user.isActiveGM || !feature.get("death") || actor.type !== "character") return;
      if (foundry.utils.getProperty(change, "system.attributes.hp.value") === undefined) return;
      const hp = Number(actor.system.attributes.hp.value);
      const max = Number(actor.system.attributes.hp.max) || 0;
      if (max > 0 && hp <= -max * deathShare(actor)) markDead(actor);
    });
  }
});
