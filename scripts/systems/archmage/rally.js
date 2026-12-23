import { MODULE_ID, error, localize } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
import { executeAsGM, onGMRequest } from "../../core/socket.js";
import { addChatControl, refreshChatControls } from "../../core/chat-controls.js";
import { d20For } from "./conditions.js";
import { combatFor, mayActFor } from "./card.js";

/**
 * 13th Age: Rally, Combat Assist, Fight in Spirit (PLAN §33.3 item 6). Three entries in the chat's
 * Automations menu while an encounter runs; the active GM's client does the bookkeeping.
 * - Rally (your character: the token you control, else your assigned character): the first rally each
 *   battle just spends a recovery; each later one first rolls a normal save (11+). A failure means no
 *   more tries this round.
 * - Combat Assist: your targeted ally gets +2 on its next attack roll (an effect on its attack modifier),
 *   or its next save rolled by Turn Automation or a rally. The effect goes with the ally's next d20 card.
 * - Fight in Spirit: for a player whose character is out of the fight (dead, or not in the encounter):
 *   once per round, the targeted ally gets +1 to attacks, AC, PD or MD until the round ends; the first
 *   use in a battle, by anyone, is +2.
 */

const L = (key, data) => localize(`LUCD20.Archmage.Rally.${key}`, data);
const esc = v => Handlebars.escapeExpression(String(v ?? ""));
const has = (actor, id) => !!actor?.statuses?.has?.(id);
const hp = actor => Number(actor?.system?.attributes?.hp?.value) || 0;
const saveBonus = actor => Number(actor?.system?.attributes?.saves?.bonus) || 0;
const STATS = { attack: "system.attributes.attackMod.value", ac: "system.attributes.ac.value", pd: "system.attributes.pd.value", md: "system.attributes.md.value" };
let active = null;

/* -------------------------------------------- */
/*  Who                                         */
/* -------------------------------------------- */

/** The user's own character: a token they control, else their assigned character. */
function myToken() {
  const controlled = canvas.tokens?.controlled?.find(t => t.actor?.isOwner);
  if (controlled) return controlled;
  const actor = game.user.character;
  return actor ? canvas.tokens?.placeables?.find(t => t.actor === actor) ?? null : null;
}

function myTarget() {
  const targets = [...(game.user.targets ?? [])];
  return targets.length === 1 ? targets[0] : null;
}

const combatantOf = (combat, token) => combat?.combatants?.find(c => c.tokenId === token?.id) ?? null;
const gmIds = () => game.users.filter(u => u.isGM).map(u => u.id);

async function post(token, title, lines, rolls = []) {
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ token: token?.document ?? token, actor: token?.actor }),
    content: `<div class="lucd20-am-turn"><header>${esc(title)}</header><ul>${lines.map(l => `<li class="${l.cls ?? ""}">${esc(l.text)}</li>`).join("")}</ul></div>`,
    rolls,
    whisper: (token?.document ?? token)?.hidden ? gmIds() : [],
    flags: { [MODULE_ID]: { archmageRally: true } }
  });
}

/* -------------------------------------------- */
/*  Combat Assist bonus                         */
/* -------------------------------------------- */

const assistEffects = actor => (actor?.effects ?? []).filter(e => e.flags?.[MODULE_ID]?.amAssist);

/** Used by saves this module rolls: +2 once if a combat assist is waiting, which is then spent (GM). */
export async function takeAssist(actor) {
  if (!active) return 0;
  const effects = assistEffects(actor);
  if (!effects.length) return 0;
  await actor.deleteEmbeddedDocuments("ActiveEffect", effects.map(e => e.id));
  return 2;
}

/** Does this card hold a d20 roll? */
function hasD20(message) {
  if ((message.rolls ?? []).some(r => (r.dice ?? []).some(d => d.faces === 20))) return true;
  let content = String(message.content ?? "");
  try { content = decodeURIComponent(content); } catch { /* keep it raw */ }
  return /"faces":20\b|\bd20\b/i.test(content);
}

function speakerActor(message) {
  const tokenId = message.speaker?.token;
  const token = tokenId ? (canvas.tokens?.get?.(tokenId) ?? game.scenes?.get(message.speaker.scene)?.tokens?.get(tokenId)) : null;
  return token?.actor ?? (message.speaker?.actor ? game.actors.get(message.speaker.actor) : null);
}

async function spendAssistOn(message) {
  if (!game.user.isActiveGM || message.flags?.[MODULE_ID]?.archmageRally) return;
  const actor = speakerActor(message);
  const effects = assistEffects(actor);
  if (!effects.length || !hasD20(message)) return;
  await actor.deleteEmbeddedDocuments("ActiveEffect", effects.map(e => e.id));
}

/* -------------------------------------------- */
/*  GM side                                     */
/* -------------------------------------------- */

async function rally({ tokenUuid }, senderId) {
  const token = fromUuidSync(tokenUuid);
  const actor = token?.actor;
  const combat = combatFor(actor);
  const combatant = combatantOf(combat, token);
  if (!combat?.started || !combatant) return { warn: "NotInCombat" };
  if (!mayActFor(senderId, actor)) return { warn: "NotYours", name: token.name };
  if (has(actor, "dead") || hp(actor) <= 0) return { warn: "CannotRally", name: token.name };
  const data = combatant.getFlag(MODULE_ID, "amRally") ?? { count: 0 };
  if (data.failRound === combat.round) return { warn: "TryNextRound", name: token.name };
  const lines = [];
  const rolls = [];
  if (data.count > 0) {
    const bonus = saveBonus(actor) + await takeAssist(actor);
    const roll = await new Roll(bonus ? `${d20For(actor)} + ${bonus}` : d20For(actor)).evaluate();
    rolls.push(roll);
    if (roll.total < 11) {
      await combatant.setFlag(MODULE_ID, "amRally", { ...data, failRound: combat.round });
      lines.push({ cls: "lucd20-am-fail", text: L("SaveFailed", { total: roll.total }) });
      await post(token, L("Title", { name: token.name }), lines, rolls);
      return { ok: true, rallied: false };
    }
    lines.push({ cls: "lucd20-am-ok", text: L("SaveMade", { total: roll.total }) });
  } else lines.push({ text: L("Free") });
  await combatant.setFlag(MODULE_ID, "amRally", { count: data.count + 1 });
  lines.push({ text: L("Count", { count: data.count + 1 }) });
  await post(token, L("Title", { name: token.name }), lines, rolls);
  await actor.rollRecovery({ createMessage: true });
  return { ok: true, rallied: true };
}

async function assist({ fromUuid, toUuid }, senderId) {
  const from = fromUuidSync(fromUuid);
  const to = fromUuidSync(toUuid);
  const combat = combatFor(from?.actor);
  if (!combat?.started || !from || !to?.actor) return { warn: "NotInCombat" };
  if (!mayActFor(senderId, from.actor)) return { warn: "NotYours", name: from.name };
  if (assistEffects(to.actor).length) return { warn: "AlreadyAssisted", name: to.name };
  await to.actor.createEmbeddedDocuments("ActiveEffect", [{
    name: L("AssistEffect", { name: from.name }),
    img: "icons/svg/upgrade.svg",
    changes: [{ key: STATS.attack, type: "add", value: "2" }],
    flags: { archmage: { duration: "Unknown" }, [MODULE_ID]: { amAssist: { from: from.name, combat: combat.id } } }
  }]);
  await post(from, L("AssistTitle", { name: from.name }), [{ cls: "lucd20-am-ok", text: L("AssistLine", { name: from.name, ally: to.name }) }]);
  return { ok: true };
}

async function spirit({ toUuid, stat }, senderId) {
  const to = fromUuidSync(toUuid);
  const combat = combatFor(to?.actor);
  const user = game.users.get(senderId);
  if (!combat?.started || !user || !to?.actor || !STATS[stat]) return { warn: "NotInCombat" };
  const data = combat.getFlag(MODULE_ID, "amSpirit") ?? { used: false, rounds: {} };
  if (data.rounds?.[user.id] === combat.round) return { warn: "SpiritOncePerRound" };
  const value = data.used ? 1 : 2;
  await combat.setFlag(MODULE_ID, "amSpirit", { used: true, rounds: { ...data.rounds, [user.id]: combat.round } });
  const giver = user.character?.name ?? user.name;
  await to.actor.createEmbeddedDocuments("ActiveEffect", [{
    name: L("SpiritEffect", { name: giver }),
    img: "icons/svg/angel.svg",
    changes: [{ key: STATS[stat], type: "add", value: String(value) }],
    flags: { archmage: { duration: "Unknown" }, [MODULE_ID]: { amSpirit: { round: combat.round, combat: combat.id } } }
  }]);
  await post(to, L("SpiritTitle", { name: giver }), [{ cls: "lucd20-am-ok", text: L("SpiritLine", { name: giver, ally: to.name, value, stat: L(`Stat.${stat}`) }) }]);
  return { ok: true, value };
}

/** Round over: fight-in-spirit bonuses end. Encounter over: assists end too. */
async function sweep(combat, { all = false } = {}) {
  if (!game.user.isActiveGM) return;
  const actors = new Set((combat?.combatants ?? []).map(c => c.actor).filter(Boolean));
  for (const actor of actors) {
    const ids = [...(actor.effects ?? [])].filter(e => {
      const f = e.flags?.[MODULE_ID] ?? {};
      if (f.amSpirit) return all || f.amSpirit.round < combat.round;
      return all && f.amAssist;
    }).map(e => e.id);
    if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  }
}

/* -------------------------------------------- */
/*  Player side                                 */
/* -------------------------------------------- */

async function ask(type, payload) {
  try {
    const result = await executeAsGM(type, payload);
    if (result?.warn) ui.notifications.warn(L(result.warn, { name: result.name ?? "" }));
    return result;
  } catch (err) {
    error(`archmageRally: ${type} failed.`, err);
    ui.notifications.error(err.message);
    return null;
  }
}

function needToken() {
  const token = myToken();
  if (!token) ui.notifications.warn(L("NoToken"));
  return token;
}

async function onRally() {
  const token = needToken();
  if (token) return ask("archmageRally", { op: "rally", tokenUuid: token.document.uuid });
}

async function onAssist() {
  const token = needToken();
  if (!token) return;
  const target = myTarget();
  if (!target || target === token) return ui.notifications.warn(L("NeedAlly"));
  return ask("archmageRally", { op: "assist", fromUuid: token.document.uuid, toUuid: target.document.uuid });
}

/* -------------------------------------------- */
/*  Shared with the character sheet             */
/* -------------------------------------------- */

/** The encounter's combatant for this actor (its token's, for an unlinked token). */
function combatantFor(actor, combat = combatFor(actor)) {
  if (!actor || !combat) return null;
  return combat.combatants?.find(c => c.actor === actor) ?? combat.combatants?.find(c => c.actor?.uuid === actor.uuid) ?? null;
}

/**
 * Rally state for the sheet (the one record: the combatant flag `amRally`).
 * null when Rally is off or the actor is not in a running encounter; else { count, free, failedThisRound }.
 */
export function rallyState(actor) {
  const combat = combatFor(actor);
  if (!active?.get("rally") || !combat?.started) return null;
  const combatant = combatantFor(actor, combat);
  if (!combatant) return null;
  const data = combatant.getFlag?.(MODULE_ID, "amRally") ?? { count: 0 };
  const count = Number(data.count) || 0;
  return { count, free: count === 0, failedThisRound: data.failRound === combat.round };
}

/** Rally from the sheet: through this feature (free first, 11+ save after). false when it does not apply. */
export async function rallyActor(actor) {
  if (!rallyState(actor)) return false;
  const token = combatantFor(actor)?.token;
  if (!token) return false;
  await ask("archmageRally", { op: "rally", tokenUuid: token.uuid });
  return true;
}

/** May this user fight in spirit? Their character is out of the fight (dead) or has no part in it. */
export function canFightInSpirit(user = game.user) {
  if (user.isGM) return true;
  const actor = user.character;
  if (!actor) return true;
  const inFight = game.combat?.combatants?.some(c => c.actor === actor);
  return !inFight || has(actor, "dead");
}

async function onSpirit() {
  if (!canFightInSpirit()) return ui.notifications.warn(L("SpiritNotOut"));
  const target = myTarget();
  if (!target) return ui.notifications.warn(L("NeedAlly"));
  const DialogV2 = foundry.applications?.api?.DialogV2;
  const stat = await DialogV2.wait({
    window: { title: L("SpiritTitle", { name: game.user.character?.name ?? game.user.name }) },
    content: `<p>${esc(L("SpiritAsk", { ally: target.name }))}</p>`,
    buttons: Object.keys(STATS).map((id, i) => ({ action: id, label: L(`Stat.${id}`), default: i === 0 })),
    rejectClose: false
  });
  if (!STATS[stat]) return;
  return ask("archmageRally", { op: "spirit", toUuid: target.document.uuid, stat });
}

defineFeature({
  id: "archmageRally",
  category: "archmage",
  systems: ["archmage"],
  scope: "world",
  defaultEnabled: true,
  settings: {
    rally: { kind: "boolean", default: true },
    assist: { kind: "boolean", default: true },
    spirit: { kind: "boolean", default: true }
  },

  init() {
    onGMRequest("archmageRally", (payload, senderId) => {
      if (!active) return { warn: "Off" };
      if (payload.op === "rally" && active.get("rally")) return rally(payload, senderId);
      if (payload.op === "assist" && active.get("assist")) return assist(payload, senderId);
      if (payload.op === "spirit" && active.get("spirit")) return spirit(payload, senderId);
      return { warn: "Off" };
    });
  },

  enable(feature) {
    active = feature;
    const fighting = () => !!game.combat?.started;
    feature.onCleanup(addChatControl({
      id: "archmageRally", icon: "fa-solid fa-heart-pulse", tooltip: L("RallyControl"), order: 60,
      visible: () => fighting() && feature.get("rally"), onClick: () => onRally()
    }));
    feature.onCleanup(addChatControl({
      id: "archmageAssist", icon: "fa-solid fa-handshake-angle", tooltip: L("AssistControl"), order: 61,
      visible: () => fighting() && feature.get("assist"), onClick: () => onAssist()
    }));
    feature.onCleanup(addChatControl({
      id: "archmageSpirit", icon: "fa-solid fa-ghost", tooltip: L("SpiritControl"), order: 62,
      visible: () => fighting() && feature.get("spirit") && canFightInSpirit(), onClick: () => onSpirit()
    }));
    // The character sheet shows the rally record: draw it again when the record or the round changes.
    const redraw = combatant => { const sheet = combatant?.actor?.sheet; if (sheet?.rendered) sheet.render(); };
    feature.on("updateCombatant", (combatant, change) => {
      if (foundry.utils.hasProperty(change ?? {}, `flags.${MODULE_ID}.amRally`)) redraw(combatant);
    });
    feature.on("updateCombat", (combat, change) => {
      if (!("round" in (change ?? {}))) return;
      for (const c of combat.combatants ?? []) if (c.getFlag?.(MODULE_ID, "amRally")?.failRound) redraw(c);
    });
    feature.on("createChatMessage", message => { spendAssistOn(message).catch(err => error("archmageRally: assist failed.", err)); });
    for (const hook of ["createCombat", "deleteCombat", "updateActor"]) feature.on(hook, () => refreshChatControls());
    feature.on("updateCombat", (combat, change) => {
      refreshChatControls();
      if ("round" in (change ?? {})) sweep(combat).catch(err => error("archmageRally: sweep failed.", err));
    });
    feature.on("deleteCombat", combat => { sweep(combat, { all: true }).catch(err => error("archmageRally: sweep failed.", err)); });
    feature.onCleanup(() => { active = null; });
  }
});

export const _test = { onRally, onAssist, onSpirit, rally, assist, spirit, sweep, spendAssistOn, hasD20 };
