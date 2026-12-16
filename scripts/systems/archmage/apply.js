import { MODULE_ID, error, localize } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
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
 */

const L = (key, data) => localize(`LUCD20.Archmage.Apply.${key}`, data);
const esc = v => Handlebars.escapeExpression(String(v ?? ""));
const FLAG_DONE = "archmageApplied";
const FLAG_UNDO = "archmageApplyUndo";
const handled = new Set();

/** Work out what happens to each target. Pure: reads the card and the actors, changes nothing. */
export function resolveAttack(message, options = {}) {
  const card = readAttackCard(message);
  if (!card) return null;
  const attacker = card.attackerUuid ? fromUuidSync(card.attackerUuid) : null;
  const level = levelOf(attacker);
  const twoE = options.is2e ?? is2e();
  const results = [];
  for (const roll of card.rolls) {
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

    const entry = { tokenUuid: roll.targetUuid, actorUuid: actor.uuid, name: token.name ?? actor.name, hidden: !!token.hidden,
      natural: roll.natural, total: roll.total, defense, outcome, damage: 0, notes: [], effects: [], crit: outcome === "crit" };
    results.push(entry);
    if (invisible) entry.notes.push(L(invisible.missed ? "NoteInvisibleMiss" : "NoteInvisibleHit", { roll: invisible.roll }));
    if (outcome === "ineligible") entry.notes.push(L("NoteIneligible"));
    if (["fumble", "unknown", "invisible", "ineligible"].includes(outcome)) continue;

    const side = outcome === "miss" ? card.miss : card.hit;
    const noTrigger = !!message.getFlag?.(MODULE_ID, "noTrigger");
    entry.effects = [...side.effects, ...(noTrigger ? [] : card.triggers.filter(t => triggerFires(t, roll.natural, outcome)).flatMap(t => t.effects))];
    if (noTrigger) entry.notes.push(L("NoteNoTrigger"));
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

/** GM side: apply a card. Returns the summary. */
async function applyMessage(feature, messageId, userId) {
  const message = game.messages.get(messageId);
  if (!message) return { ok: false, reason: "missing" };
  if (userId && userId !== game.user.id) {
    const user = game.users.get(userId);
    if (!user?.isGM && message.author?.id !== userId) return { ok: false, reason: "notAuthor" };
  }
  if (message.getFlag(MODULE_ID, FLAG_DONE)) return { ok: false, reason: "done" };
  const resolved = resolveAttack(message, { vulnerability: feature.get("vulnerability"), resistance: feature.get("resistance") });
  if (!resolved?.results.length) return { ok: false, reason: "nothing" };
  await message.setFlag(MODULE_ID, FLAG_DONE, true);

  const undo = [];
  const touched = new Map();
  for (const r of resolved.results) {
    const actor = fromUuidSync(r.actorUuid);
    if (!actor) continue;
    if (!touched.has(actor.uuid)) {
      const hp = actor.system.attributes.hp;
      touched.set(actor.uuid, { actorUuid: actor.uuid, hp: Number(hp.value) || 0, temp: Number(hp.temp) || 0, effects: [] });
    }
    const record = touched.get(actor.uuid);
    if (r.damage > 0) {
      await actor.update({ "system.attributes.hp.value": (Number(actor.system.attributes.hp.value) || 0) - r.damage });
    }
    if (feature.get("effects") && r.effects.length) {
      const datas = r.effects.map(link => effectData(link, { crit: r.crit, resisted: r.resisted, critOngoing: feature.get("critOngoing") && is2e() })).filter(Boolean);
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
      if (!touched.has(actor.uuid)) {
        const hp = actor.system.attributes.hp;
        touched.set(actor.uuid, { actorUuid: actor.uuid, hp: Number(hp.value) || 0, temp: Number(hp.temp) || 0, effects: [] });
      }
      await actor.update({ "system.attributes.hp.value": (Number(actor.system.attributes.hp.value) || 0) - damage });
      resolved.results.push({ name: victim.name, hidden: !!victim.document.hidden, natural: r.natural, outcome: "intoMelee", damage,
        notes: [L("NoteIntoMelee", { target: r.name })], effects: [] });
    }
  }
  undo.push(...touched.values());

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
  for (const u of data.undo ?? []) {
    const actor = fromUuidSync(u.actorUuid);
    if (!actor) continue;
    const ids = (u.effects ?? []).filter(id => actor.effects.get(id));
    if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
    await actor.update({ "system.attributes.hp.value": u.hp, "system.attributes.hp.temp": u.temp });
  }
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
  },

  enable(feature) {
    feature.on("renderChatMessageHTML", (message, html) => {
      try {
        decorateCard(feature, message, html);
      } catch (err) {
        error("archmageApply: card failed.", err);
      }
    });
    feature.on("createChatMessage", async message => {
      if (feature.get("mode") !== "auto" || !game.user.isActiveGM) return;
      if (handled.has(message.id) || !message.flags?.archmage?.targets?.length) return;
      handled.add(message.id);
      if (!readAttackCard(message)) return;
      await waitForDice(message.id);
      await applyMessage(feature, message.id, null).catch(err => error("archmageApply: auto failed.", err));
    });
  }
});
