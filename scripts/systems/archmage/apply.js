import { MODULE_ID, error, localize } from "../../core/constants.js";
import { defineFeature, getFeature } from "../../core/registry.js";
import { executeAsGM, onGMRequest } from "../../core/socket.js";
import { waitForDice } from "../../core/dice.js";
import {
  readAttackCard, triggerFires, defenseOf, vulnerabilitiesOf, resistanceFor, isMookOrWeakling, levelOf, is2e
} from "./card.js";
import { engagedWith, areEnemies, isRanged } from "./engagement.js";
import { eligible } from "./threshold.js";

/**
 * 13th Age: Apply Attack Results (PLAN §33.3 item 1). The system marks each target as hit, crit or missed
 * on the power card but changes nobody's HP. This adds "Apply to targets" to every attack card that had
 * targets; the active GM's client then, per attack roll:
 * - hit: the Hit row's damage, doubled on a crit; miss: the Miss row's damage; natural 1: nothing (2e);
 * - 2e vulnerability: + 2 × attacker level on a hit or miss, 3 × on a crit; mooks and weaklings add their
 *   level once; only when the target is vulnerable to that damage type or has the plain Vulnerable condition;
 * - resistance ("fire 16+" in the monster's Resistance field): halved when the natural roll is below N,
 *   and remembered on the attack's ongoing damage;
 * - conditions and ongoing damage from the Hit / Miss row, and from trigger rows that fire for that roll
 *   ("Natural even hit:", "Natural 16+:"; escalation rows as the system marks them), go to that target, with the card's duration (a crit doubles the first tick of ongoing damage, 2e);
 * - temp HP, staggered, unconscious and the 2e first skull are the system's own (it handles any HP change).
 * A summary card (GM and the attacker; GM only if a target is a hidden token) has an Undo button for the GM.
 *
 * Two ways in, one set of writes (v0.97: shared with 13th Age Chat Cards, cards.js):
 * - this file's "Apply to targets" button and summary card (`applyMessage`), used while Chat Cards is off;
 * - Chat Cards' per-target control (`applyTargets` / `undoTarget`): one target at a time, Apply / ½ / ×2 / Heal
 *   and the ticked effects, its state kept in the attack message's flags (`archmageTargets.<roll index>`).
 * Both resolve with `resolveAttack` and write with `applyEntry` / `undoRecords`.
 * With Chat Cards' damage step the card's damage is not rolled yet (`pending`): nothing applies until it is.
 */

const L = (key, data) => localize(`LUCD20.Archmage.Apply.${key}`, data);
const esc = v => Handlebars.escapeExpression(String(v ?? ""));
const FLAG_DONE = "archmageApplied";
const FLAG_UNDO = "archmageApplyUndo";
/** Per-target results written by Chat Cards' control: { [roll index]: { mode, amount, effects, undo } | null }. */
export const FLAG_TARGETS = "archmageTargets";
/** Set by Chat Cards on an attack message: { ed, held, rolled }. */
export const FLAG_CARD = "archmageCard";
const handled = new Set();

/** Work out what happens to each target. Pure: reads the card and the actors, changes nothing. */
export function resolveAttack(message, options = {}) {
  const card = readAttackCard(message);
  if (!card) return null;
  const attacker = card.attackerUuid ? fromUuidSync(card.attackerUuid) : null;
  const level = levelOf(attacker);
  const twoE = options.is2e ?? is2e();
  const results = [];
  for (const [index, roll] of card.rolls.entries()) {
    const token = fromUuidSync(roll.targetUuid);
    const actor = token?.actor ?? null;
    if (!actor) continue;
    const defense = defenseOf(actor, card.defenses);
    const twoWeapon = twoE && roll.twoWeaponTwo;
    let outcome;
    if (roll.fumble) outcome = "fumble";
    else if (roll.crit) outcome = "crit";
    else if (twoWeapon) outcome = "hit";
    else if (defense === null) outcome = "unknown";
    else outcome = roll.total >= defense ? "hit" : "miss";
    // An invisible target (Conditions): the 50% flat miss rolled when the card appeared.
    const invisible = message.getFlag?.(MODULE_ID, "amInvisible")?.[roll.targetUuid];
    if (invisible?.missed && outcome !== "unknown") outcome = "invisible";
    // HP-threshold spells (HP-Threshold Targeting): a target over the line is not affected at all.
    const valid = options.threshold === false ? null : eligible(message, actor);
    if (valid === false && outcome !== "unknown") outcome = "ineligible";

    const entry = { index, tokenUuid: roll.targetUuid, actorUuid: actor.uuid, name: token.name ?? actor.name, hidden: !!token.hidden,
      natural: roll.natural, total: roll.total, defense, outcome, damage: 0, notes: [], effects: [], crit: outcome === "crit" };
    results.push(entry);
    if (invisible) entry.notes.push(L(invisible.missed ? "NoteInvisibleMiss" : "NoteInvisibleHit", { roll: invisible.roll }));
    if (outcome === "ineligible") entry.notes.push(L("NoteIneligible"));
    if (["fumble", "unknown", "invisible", "ineligible"].includes(outcome)) continue;

    const side = outcome === "miss" ? card.miss : card.hit;
    const noTrigger = !!message.getFlag?.(MODULE_ID, "noTrigger");
    const fired = noTrigger ? [] : card.triggers.filter(t => triggerFires(t, roll.natural, outcome));
    entry.effects = [...side.effects, ...fired.flatMap(t => t.effects)];
    if (noTrigger) entry.notes.push(L("NoteNoTrigger"));
    // Damage held back by Chat Cards' damage step and not rolled yet.
    entry.pending = !!side.pending || fired.some(t => t.pending);
    if (side.pending) continue;
    if (side.damage === null || side.damage === undefined) continue;
    let damage = side.damage * (outcome === "crit" ? 2 : 1);
    if (outcome === "crit") entry.notes.push(L("NoteCrit"));
    if (twoWeapon) entry.notes.push(L("NoteTwoWeapon"));

    if (twoE && options.vulnerability !== false && damage > 0) {
      const vulns = vulnerabilitiesOf(actor);
      if (vulns.includes("vulnerable") || (side.type && vulns.includes(side.type))) {
        const bonus = isMookOrWeakling(attacker) ? level : level * (outcome === "crit" ? 3 : 2);
        if (bonus > 0) {
          damage += bonus;
          entry.notes.push(L("NoteVulnerable", { bonus }));
        }
      }
    }
    if (options.resistance !== false) {
      const resist = resistanceFor(actor, side.type);
      if (resist && roll.natural < resist.min) {
        damage = Math.floor(damage / 2);
        entry.resisted = true;
        entry.notes.push(L("NoteResisted", { type: resist.type, min: resist.min }));
      }
    }
    entry.damage = Math.max(0, damage);
  }
  return { card, attacker, results };
}

/** Active Effect data for one effect link of the card (as the system makes it when one is dropped). */
function effectData(link, { crit, resisted, critOngoing }) {
  const d = link.data;
  const ends = d.ends && d.ends !== "undefined" ? d.ends : "Unknown";
  let data = null;
  if (link.type === "condition") {
    let id = d.id;
    if (is2e() && id === "hampered") id = "hindered";
    const status = CONFIG.statusEffects.find(s => s.id === id);
    if (status) {
      data = foundry.utils.deepClone(status);
      data.name = game.i18n.localize(status.name ?? status.label ?? id);
      data.statuses = [status.id];
      delete data.id;
    } else data = { name: d.name, img: "icons/svg/aura.svg" };
    data.origin = d.source;
  } else if (link.type === "ongoing-damage") {
    const value = Number(d.value) || 0;
    data = {
      name: d.name || L("Ongoing"),
      img: value >= 0 ? "icons/svg/degen.svg" : "icons/svg/regen.svg",
      origin: d.source,
      flags: {
        archmage: { ongoingDamage: value, ongoingDamageType: (d.damageType ?? "").trim(), ongoingDamageMultiplier: crit && critOngoing ? 2 : 1, tooltip: d.tooltip },
        [MODULE_ID]: resisted ? { resisted: true } : {}
      }
    };
  } else if (link.type === "ActiveEffect" || link.type === "effect") {
    const source = d.uuid ? fromUuidSync(d.uuid) : null;
    if (!source) return null;
    data = source.toObject();
    delete data._id;
    data.origin = d.source ?? source.parent?.uuid;
  }
  if (!data) return null;
  const duration = link.type === "ActiveEffect" || link.type === "effect" ? (data.flags?.archmage?.duration ?? ends) : ends;
  const opts = ["StartOfNextSourceTurn", "EndOfNextSourceTurn"].includes(duration) ? { sourceTurnUuid: d.source }
    : duration === "EndOfRound" ? { round: game.combat?.round || 1 } : {};
  const setDuration = game.archmage?.MacroUtils?.setDuration;
  if (setDuration) setDuration.call(game.archmage.MacroUtils, data, duration, opts);
  else foundry.utils.setProperty(data, "flags.archmage.duration", duration);
  return data;
}

/** The amount for an Apply control's mode: ½ rounds up (2e: the greater absolute value). */
export function amountFor(damage, mode = "full") {
  const d = Number(damage) || 0;
  if (mode === "half") return Math.ceil(d / 2);
  if (mode === "double") return d * 2;
  return d;
}

/**
 * GM side: write one resolved result (damage or healing, then its effects). Returns the undo record
 * { actorUuid, hp, temp, effects: [created ids] }; `r.applied` gets the created effects' names.
 * mode: "full" | "half" | "double" | "heal"; effects: indices into r.effects to apply (null = all).
 */
export async function applyEntry(feature, r, { mode = "full", effects = null } = {}) {
  const actor = fromUuidSync(r.actorUuid);
  if (!actor) return null;
  const hp = actor.system.attributes.hp;
  const record = { actorUuid: actor.uuid, hp: Number(hp.value) || 0, temp: Number(hp.temp) || 0, effects: [] };
  const amount = amountFor(r.damage, mode);
  if (mode === "heal") {
    if (amount > 0) await actor.update({ "system.attributes.hp.value": Math.max(0, Number(hp.value) || 0) + amount });
    return record;
  }
  if (amount > 0) await actor.update({ "system.attributes.hp.value": (Number(actor.system.attributes.hp.value) || 0) - amount });
  const links = effects ? (r.effects ?? []).filter((_, i) => effects.includes(i)) : (r.effects ?? []);
  if (feature.get("effects") && links.length) {
    const datas = links.map(link => effectData(link, { crit: r.crit, resisted: r.resisted, critOngoing: feature.get("critOngoing") && is2e() })).filter(Boolean);
    if (datas.length) {
      try {
        const created = await actor.createEmbeddedDocuments("ActiveEffect", datas);
        record.effects.push(...created.map(e => e.id));
        r.applied = created.map(e => e.name);
      } catch (err) {
        error("archmageApply: effects failed.", err);
      }
    }
  }
  return record;
}

/** GM side: put HP, temp HP and created effects back, newest first. */
export async function undoRecords(records) {
  for (const u of [...(records ?? [])].reverse()) {
    const actor = u ? fromUuidSync(u.actorUuid) : null;
    if (!actor) continue;
    const ids = (u.effects ?? []).filter(id => actor.effects.get(id));
    if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
    await actor.update({ "system.attributes.hp.value": u.hp, "system.attributes.hp.temp": u.temp });
  }
}

/** May this user apply this card? (the GM, or the message's author) */
function mayApply(message, userId) {
  if (!userId || userId === game.user.id) return true;
  const user = game.users.get(userId);
  return !!user?.isGM || message.author?.id === userId;
}

/** Target indices already applied through Chat Cards' per-target control. */
export function appliedTargets(message) {
  const done = message?.getFlag?.(MODULE_ID, FLAG_TARGETS) ?? {};
  return Object.fromEntries(Object.entries(done).filter(([, v]) => v));
}

/** GM side: apply a card. Returns the summary. */
async function applyMessage(feature, messageId, userId) {
  const message = game.messages.get(messageId);
  if (!message) return { ok: false, reason: "missing" };
  if (!mayApply(message, userId)) return { ok: false, reason: "notAuthor" };
  if (message.getFlag(MODULE_ID, FLAG_DONE)) return { ok: false, reason: "done" };
  const resolved = resolveAttack(message, { vulnerability: feature.get("vulnerability"), resistance: feature.get("resistance") });
  if (!resolved?.results.length) return { ok: false, reason: "nothing" };
  if (resolved.results.some(r => r.pending)) return { ok: false, reason: "pending" };
  const already = appliedTargets(message);
  resolved.results = resolved.results.filter(r => !already[r.index]);
  if (!resolved.results.length) return { ok: false, reason: "done" };
  await message.setFlag(MODULE_ID, FLAG_DONE, true);

  const undo = [];
  for (const r of resolved.results) {
    const record = await applyEntry(feature, r);
    if (record) undo.push(record);
  }
  // Shooting into melee: a natural 1 with a ranged or close-quarters attack at an enemy that is engaged
  // with the attacker's allies (and not with the attacker) hits one of those allies, at random, for half damage.
  if (feature.get("intoMelee")) {
    const item = resolved.card.itemUuid ? fromUuidSync(resolved.card.itemUuid) : null;
    const attackerToken = message.speaker?.token ? canvas.tokens?.get?.(message.speaker.token) : null;
    const ranged = isRanged(item) || /close|cq\b/i.test(String(item?.system?.range?.value ?? ""));
    const hitDamage = Number(resolved.card.hit.damage) || 0;
    for (const r of [...resolved.results]) {
      if (r.outcome !== "fumble" || !ranged || !attackerToken || !hitDamage) continue;
      const target = fromUuidSync(r.tokenUuid)?.object;
      if (!target || engagedWith(target).includes(attackerToken)) continue;
      const allies = engagedWith(target).filter(t => t !== attackerToken && !areEnemies(t, attackerToken) && t.document.disposition === attackerToken.document.disposition);
      if (!allies.length) continue;
      const victim = allies[Math.floor(Math.random() * allies.length)];
      const damage = Math.ceil(hitDamage / 2);
      const actor = victim.actor;
      const hp = actor.system.attributes.hp;
      undo.push({ actorUuid: actor.uuid, hp: Number(hp.value) || 0, temp: Number(hp.temp) || 0, effects: [] });
      await actor.update({ "system.attributes.hp.value": (Number(actor.system.attributes.hp.value) || 0) - damage });
      resolved.results.push({ name: victim.name, hidden: !!victim.document.hidden, natural: r.natural, outcome: "intoMelee", damage,
        notes: [L("NoteIntoMelee", { target: r.name })], effects: [] });
    }
  }

  const anyHidden = resolved.results.some(r => r.hidden);
  const whisper = anyHidden ? game.users.filter(u => u.isGM).map(u => u.id)
    : [...new Set([...game.users.filter(u => u.isGM).map(u => u.id), message.author?.id].filter(Boolean))];
  const content = summaryHTML(resolved, message);
  await ChatMessage.create({
    content,
    speaker: message.speaker,
    whisper: feature.get("summaryPublic") && !anyHidden ? [] : whisper,
    flags: { [MODULE_ID]: { [FLAG_UNDO]: { messageId, undo } } }
  });
  return { ok: true };
}

/**
 * GM side, Chat Cards' control: apply some targets of an attack message.
 * entries: [{ index, mode, effects: [indices] }]. Writes `archmageTargets.<index>` on the message.
 */
export async function applyTargets(feature, messageId, userId, entries) {
  const message = game.messages.get(messageId);
  if (!message) return { ok: false, reason: "missing" };
  if (!mayApply(message, userId)) return { ok: false, reason: "notAuthor" };
  if (message.getFlag(MODULE_ID, FLAG_DONE)) return { ok: false, reason: "done" };
  const resolved = resolveAttack(message, { vulnerability: feature.get("vulnerability"), resistance: feature.get("resistance") });
  if (!resolved?.results.length) return { ok: false, reason: "nothing" };
  const already = appliedTargets(message);
  const updates = {};
  for (const { index, mode = "full", effects = null } of entries ?? []) {
    const r = resolved.results.find(x => x.index === Number(index));
    if (!r || already[r.index] || updates[`flags.${MODULE_ID}.${FLAG_TARGETS}.${r.index}`]) continue;
    if (r.pending || r.outcome === "fumble" || r.outcome === "unknown") continue;
    const safeMode = ["full", "half", "double", "heal"].includes(mode) ? mode : "full";
    const picked = Array.isArray(effects) ? effects.map(Number) : null;
    const record = await applyEntry(feature, r, { mode: safeMode, effects: picked });
    if (!record) continue;
    updates[`flags.${MODULE_ID}.${FLAG_TARGETS}.${r.index}`] = {
      mode: safeMode, amount: amountFor(r.damage, safeMode), effects: r.applied ?? [],
      // Which of the card's effect links went on (for the "✓ −32 · dazed" line).
      fx: record.effects.length ? (picked ?? r.effects.map((_, i) => i)).filter(i => i < r.effects.length) : [],
      undo: record
    };
  }
  if (!Object.keys(updates).length) return { ok: false, reason: "done" };
  await message.update(updates);
  return { ok: true };
}

/** GM side: undo one target applied with Chat Cards' control. */
export async function undoTarget(messageId, index) {
  const message = game.messages.get(messageId);
  const entry = appliedTargets(message)[index];
  if (!entry) return;
  await undoRecords([entry.undo]);
  await message.update({ [`flags.${MODULE_ID}.${FLAG_TARGETS}.${index}`]: null });
}

function summaryHTML(resolved, message) {
  const item = resolved.card.itemUuid ? fromUuidSync(resolved.card.itemUuid) : null;
  const rows = resolved.results.map(r => {
    const outcome = L(`Outcome.${r.outcome}`);
    const dmg = r.damage > 0 ? L("Damage", { damage: r.damage }) : "";
    const fx = r.applied?.length ? `<div class="lucd20-am-fx">${esc(r.applied.join(", "))}</div>` : "";
    const notes = r.notes.length ? `<div class="lucd20-am-notes">${esc(r.notes.join(" · "))}</div>` : "";
    return `<li class="lucd20-am-${r.outcome}"><strong>${esc(r.name)}</strong> <span class="lucd20-am-outcome">${esc(outcome)}</span>
      <span class="lucd20-am-nat">(${esc(L("Natural", { natural: r.natural }))})</span> ${esc(dmg)}${notes}${fx}</li>`;
  }).join("");
  return `<div class="lucd20-am-summary">
    <header><i class="fa-solid fa-burst"></i> ${esc(L("Title", { name: item?.name ?? message.flavor ?? "" }))}</header>
    <ul>${rows}</ul>
    <button type="button" class="lucd20-am-undo" data-lucd20-undo="1"><i class="fa-solid fa-rotate-left"></i> ${esc(L("Undo"))}</button>
  </div>`;
}

async function undoSummary(summaryId) {
  const summary = game.messages.get(summaryId);
  const data = summary?.getFlag(MODULE_ID, FLAG_UNDO);
  if (!data || data.undone) return;
  await undoRecords(data.undo);
  await summary.setFlag(MODULE_ID, FLAG_UNDO, { ...data, undone: true });
  const original = game.messages.get(data.messageId);
  if (original) await original.unsetFlag(MODULE_ID, FLAG_DONE);
}

function decorateCard(feature, message, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root) return;
  const undo = message.getFlag(MODULE_ID, FLAG_UNDO);
  if (undo) {
    const button = root.querySelector("[data-lucd20-undo]");
    if (!button) return;
    if (!game.user.isGM || undo.undone) {
      button.remove();
      if (undo.undone) root.querySelector(".lucd20-am-summary")?.classList.add("lucd20-am-undone");
      return;
    }
    button.addEventListener("click", async event => {
      event.preventDefault();
      button.disabled = true;
      await undoSummary(message.id).catch(err => error("archmageApply: undo failed.", err));
    });
    return;
  }
  if (!message.flags?.archmage?.targets?.length) return;
  // 13th Age Chat Cards puts its own control under each target instead.
  if (getFeature("archmageCards")?.active) return;
  if (!game.user.isGM && !message.isAuthor) return;
  if (!readAttackCard(message)) return;
  if (root.querySelector(".lucd20-am-apply")) return;
  const done = !!message.getFlag(MODULE_ID, FLAG_DONE);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "lucd20-am-apply";
  button.disabled = done;
  button.innerHTML = `<i class="fa-solid fa-${done ? "check" : "burst"}"></i> ${esc(L(done ? "Applied" : "Button"))}`;
  button.addEventListener("click", async event => {
    event.preventDefault();
    event.stopPropagation();
    button.disabled = true;
    try {
      const result = await executeAsGM("archmageApply", { messageId: message.id });
      if (!result?.ok && result?.reason !== "done") ui.notifications.warn(L(`Reason.${result?.reason ?? "nothing"}`));
    } catch (err) {
      error("archmageApply failed.", err);
      ui.notifications.error(err.message);
      button.disabled = false;
    }
  });
  const host = root.querySelector(".card-content, .card-buttons, .message-content") ?? root;
  host.append(button);
}

defineFeature({
  id: "archmageApply",
  category: "archmage",
  systems: ["archmage"],
  scope: "world",
  defaultEnabled: true,
  settings: {
    mode: { kind: "select", choices: { button: "LUCD20.Archmage.Apply.ModeButton", auto: "LUCD20.Archmage.Apply.ModeAuto" }, default: "button" },
    effects: { kind: "boolean", default: true },
    vulnerability: { kind: "boolean", default: true },
    resistance: { kind: "boolean", default: true },
    critOngoing: { kind: "boolean", default: true },
    intoMelee: { kind: "boolean", default: true },
    summaryPublic: { kind: "boolean", default: false }
  },

  init(feature) {
    onGMRequest("archmageApply", ({ messageId }, senderId) => {
      if (!feature.active) return { ok: false, reason: "off" };
      return applyMessage(feature, messageId, senderId);
    });
    onGMRequest("archmageApplyTargets", ({ messageId, entries }, senderId) => {
      if (!feature.active) return { ok: false, reason: "off" };
      return applyTargets(feature, messageId, senderId, entries);
    });
  },

  enable(feature) {
    feature.on("renderChatMessageHTML", (message, html) => {
      try {
        decorateCard(feature, message, html);
      } catch (err) {
        error("archmageApply: card failed.", err);
      }
    });
    // Automatic mode: as soon as the card appears, or (Chat Cards' damage step) once its damage is rolled.
    const auto = async message => {
      if (feature.get("mode") !== "auto" || !game.user.isActiveGM) return;
      if (handled.has(message.id) || !message.flags?.archmage?.targets?.length) return;
      const resolved = resolveAttack(message, { vulnerability: feature.get("vulnerability"), resistance: feature.get("resistance") });
      if (!resolved?.results.length || resolved.results.some(r => r.pending)) return;
      handled.add(message.id);
      await waitForDice(message.id);
      const run = getFeature("archmageCards")?.active
        ? applyTargets(feature, message.id, null, resolved.results.map(r => ({ index: r.index })))
        : applyMessage(feature, message.id, null);
      await run.catch(err => error("archmageApply: auto failed.", err));
    };
    feature.on("createChatMessage", auto);
    feature.on("updateChatMessage", (message, changes) => {
      if (foundry.utils.getProperty(changes, `flags.${MODULE_ID}.${FLAG_CARD}.rolled`)) auto(message);
    });
  }
});
