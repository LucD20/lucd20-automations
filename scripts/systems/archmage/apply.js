import { MODULE_ID, error, localize } from "../../core/constants.js";
import { defineFeature, getFeature } from "../../core/registry.js";
import { executeAsGM, onGMRequest } from "../../core/socket.js";
import { waitForDice } from "../../core/dice.js";
import {
  readAttackCard, triggerFires, invisibleResult, defenseOf, vulnerabilitiesOf, resistanceFor, isMookOrWeakling, levelOf, is2e, settleChecks,
  canonType, nameHTML, textWithNames, mountNames, redrawCards
} from "./card.js";
import { engagedWith, areEnemies, isRanged } from "./engagement.js";
import { eligible } from "./threshold.js";
import { mobOf, settleMooks } from "./mooks.js";
import { noteRecord } from "./encounter-report.js";

/**
 * 13th Age: Apply Attack Results (PLAN §33.3 item 1). The system marks each target as hit, crit or missed
 * on the power card but changes nobody's HP. This adds "Apply to targets" to every attack card that had
 * targets; the active GM's client then, per attack roll:
 * - hit: the Hit row's damage, doubled on a crit; miss: the Miss row's damage; natural 1: nothing (2e);
 * - "Miss: Half damage": half of the Hit row's damage, rounded up;
 * - hit or miss is settled when the card appears (`archmageOutcome`): a defense or HP changed later (by this very
 *   attack, too) doesn't change it;
 * - 2e vulnerability: + 2 × attacker level on a hit or miss (a miss that deals nothing else too, when the attack
 *   deals damage), 3 × on a crit; mooks and weaklings add their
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
export const FLAG_DONE = "archmageApplied";
const FLAG_UNDO = "archmageApplyUndo";
/** Per-target results written by Chat Cards' control: { [roll index]: { mode, amount, effects, undo } | null }. */
export const FLAG_TARGETS = "archmageTargets";
/** Set by Chat Cards on an attack message: { ed, held, rolled }. */
export const FLAG_CARD = "archmageCard";
const handled = new Set();
/** Hit or miss as rolled: [{ target, hit, valid }] per attack roll. No defenses: players can read flags. */
const FLAG_OUTCOME = "archmageOutcome";
/** Automatic mode: the roller's client has made its checks (invisible, no-trigger). */
const FLAG_READY = "archmageReady";
const waiting = new Set(); // cards automatic mode holds back until then
const WAIT_MS = 4000; // the roller's client is gone: apply without it

/** Work out what happens to each target. Pure: reads the card and the actors, changes nothing. */
export function resolveAttack(message, options = {}) {
  const card = readAttackCard(message);
  if (!card) return null;
  const attacker = card.attackerUuid ? fromUuidSync(card.attackerUuid) : null;
  const level = levelOf(attacker);
  const twoE = options.is2e ?? is2e();
  const results = [];
  const kept = options.live ? null : message.getFlag?.(MODULE_ID, FLAG_OUTCOME);
  for (const [index, roll] of card.rolls.entries()) {
    const token = fromUuidSync(roll.targetUuid);
    const actor = token?.actor ?? null;
    if (!actor) continue;
    let defense = defenseOf(actor, card.defenses);
    const was = Array.isArray(kept) && kept[index]?.target === roll.targetUuid ? kept[index] : null; // not after Retarget
    const twoWeapon = twoE && roll.twoWeaponTwo;
    let outcome;
    if (roll.fumble) outcome = "fumble";
    else if (roll.crit) outcome = "crit";
    else if (twoWeapon) outcome = "hit";
    else if (typeof was?.hit === "boolean") {
      outcome = was.hit ? "hit" : "miss";
      if (defense !== null && (roll.total >= defense) !== was.hit) defense = null; // changed since: not shown
    } else if (defense === null) outcome = "unknown";
    else outcome = roll.total >= defense ? "hit" : "miss";
    // An invisible target (Conditions): the 50% flat miss rolled when the card appeared.
    const invisible = invisibleResult(message, roll.targetUuid);
    if (invisible?.missed && outcome !== "unknown") outcome = "invisible";
    // HP-threshold spells (HP-Threshold Targeting): a target over the line is not affected at all.
    const valid = options.threshold === false ? null : was?.valid ?? eligible(message, actor);
    if (valid === false && outcome !== "unknown") outcome = "ineligible";

    const entry = { index, tokenUuid: roll.targetUuid, actorUuid: actor.uuid, name: token.name ?? actor.name, hidden: !!token.hidden,
      natural: roll.natural, total: roll.total, defense, outcome, valid, damage: 0, doubled: 0, notes: [], secret: [], effects: [], crit: outcome === "crit" };
    results.push(entry);
    const gmNote = text => { entry.notes.push(text); entry.secret.push(text); };
    if (invisible) entry.notes.push(L(invisible.missed ? "NoteInvisibleMiss" : "NoteInvisibleHit", { roll: invisible.roll }));
    if (outcome === "ineligible") entry.notes.push(L("NoteIneligible"));
    if (["fumble", "unknown", "invisible", "ineligible"].includes(outcome)) continue;

    const side = outcome === "miss" ? card.miss : card.hit;
    const noTrigger = !!message.getFlag?.(MODULE_ID, "noTrigger");
    const fired = noTrigger ? [] : card.triggers.filter(t => triggerFires(t, roll.natural, outcome));
    entry.effects = [...side.effects, ...fired.flatMap(t => t.effects)];
    if (noTrigger) entry.notes.push(L("NoteNoTrigger"));
    // Damage held back by Chat Cards' damage step and not rolled yet.
    const half = outcome === "miss" && card.miss.half;
    const from = half ? card.hit : side;
    entry.pending = !!from.pending || !!side.pending || fired.some(t => t.pending);
    if (from.pending || side.pending) continue;
    const base = Number(from.damage) || 0;
    // An attack that deals damage deals the vulnerability bonus on a miss too, even one without miss damage.
    const bonusOnly = !base && outcome === "miss" && (card.hit.pending || card.hit.damage > 0);
    if (!base && !bonusOnly) continue;
    if (outcome === "crit") entry.notes.push(L("NoteCrit"));
    if (twoWeapon) entry.notes.push(L("NoteTwoWeapon"));

    let bonus = 0;
    if (twoE && options.vulnerability !== false) {
      const vulns = vulnerabilitiesOf(actor);
      if (vulns.includes("vulnerable") || (side.type && vulns.includes(canonType(side.type)))) {
        bonus = isMookOrWeakling(attacker) ? level : level * (outcome === "crit" ? 3 : 2);
        if (bonus > 0) gmNote(L("NoteVulnerable", { bonus }));
      }
    }
    if (options.resistance !== false && (base || bonus)) {
      const resist = resistanceFor(actor, side.type);
      if (resist && roll.natural < resist.min) {
        entry.resisted = true;
        gmNote(L("NoteResisted", { type: resist.type, min: resist.min }));
      }
    }
    const total = times => {
      const damage = (half ? Math.ceil((base * times) / 2) : base * times) + bonus;
      return Math.max(0, entry.resisted ? Math.floor(damage / 2) : damage);
    };
    const times = outcome === "crit" ? 2 : 1;
    entry.damage = total(times);
    entry.doubled = total(times + 1); // ×2: a doubled crit is triple damage; the vulnerability bonus is added once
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

/** A result's amount for an Apply control's mode: ½ rounds up (2e: the greater absolute value); ×2 on a crit is ×3. */
export function amountFor(result, mode = "full") {
  const d = Number(result.damage) || 0;
  if (mode === "half") return Math.ceil(d / 2);
  if (mode === "double") return result.doubled ?? d * 2;
  return d;
}

/**
 * Applying and undoing run one after the other on the active GM's client, each reading what the one before
 * stored: two requests at once (the GM and the player, a row and "Apply all") can't both apply a target.
 */
let queue = Promise.resolve();
function serial(fn) {
  const run = queue.then(fn);
  queue = run.catch(() => {});
  return run;
}

const pools = actor => ({ hp: Number(actor.system?.attributes?.hp?.value) || 0, temp: Number(actor.system?.attributes?.hp?.temp) || 0 });

/**
 * GM side: set an actor's HP and return what really changed, as differences: { actorUuid, dhp, dtemp, effects: [],
 * others: [{ actorUuid, dhp, dtemp }] }. The others are the mooks of its mob that took the overflow, waited for
 * here so the next target of the same attack is read after it.
 */
async function writeHP(actor, value) {
  const mob = actor.isToken && actor.token ? mobOf(actor.token).map(t => t.actor).filter(a => a && a !== actor) : [];
  const before = [actor, ...mob].map(a => [a, pools(a)]);
  await actor.update({ "system.attributes.hp.value": value });
  await settleMooks();
  const [own, ...others] = before.map(([a, was]) => {
    const now = pools(a);
    const change = { actorUuid: a.uuid, dhp: now.hp - was.hp, dtemp: now.temp - was.temp };
    if (was.hp > (Number(a.system.attributes.hp.max) || 0)) change.over = true; // Undo may go above the maximum
    return change;
  });
  return { ...own, effects: [], others: others.filter(o => o.dhp || o.dtemp) };
}

/**
 * GM side: write one resolved result (damage or healing, then its effects). Returns the undo record
 * (`writeHP`, with the created effects' ids); `r.applied` gets the created effects' names.
 * mode: "full" | "half" | "double" | "heal"; effects: indices into r.effects to apply (null = all).
 */
export async function applyEntry(feature, r, { mode = "full", effects = null } = {}) {
  const actor = fromUuidSync(r.actorUuid);
  if (!actor) return null;
  const { hp } = pools(actor);
  const amount = amountFor(r, mode);
  const record = amount > 0 ? await writeHP(actor, mode === "heal" ? Math.max(0, hp) + amount : hp - amount)
    : { actorUuid: actor.uuid, dhp: 0, dtemp: 0, effects: [], others: [] };
  if (mode === "heal") return record;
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

/** Take one HP difference back from what the actor has now: damage and healing since then stay. */
async function takeBack({ actorUuid, dhp, dtemp, over }) {
  const actor = fromUuidSync(actorUuid);
  if (!actor || (!dhp && !dtemp)) return;
  const now = pools(actor);
  const max = Number(actor.system.attributes.hp.max) || 0;
  let hp = now.hp - (dhp || 0);
  if (dhp < 0 && max > 0 && !over) hp = Math.max(now.hp, Math.min(hp, max)); // healed since: not above the maximum
  // Temp HP is always written with it: the system would otherwise take a lowered HP out of the temp HP.
  await actor.update({ "system.attributes.hp.value": hp, "system.attributes.hp.temp": Math.max(0, now.temp - (dtemp || 0)) });
}

/** GM side: take back the HP and temp HP changes (the mob's overflow too) and the created effects, newest first. */
export async function undoRecords(records) {
  for (const u of [...(records ?? [])].reverse()) {
    const actor = u ? fromUuidSync(u.actorUuid) : null;
    if (!u) continue;
    const ids = actor ? (u.effects ?? []).filter(id => actor.effects.get(id)) : [];
    if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
    if (!("dhp" in u)) {
      // Applied before v1.5.2: the HP itself was stored.
      if (actor) await actor.update({ "system.attributes.hp.value": u.hp, "system.attributes.hp.temp": u.temp });
      continue;
    }
    for (const other of u.others ?? []) await takeBack(other);
    await takeBack(u);
  }
}

/** May this user apply this card? (the GM, or the message's author; null: this GM's own automatic mode) */
function mayApply(message, userId) {
  if (userId === null || userId === game.user.id) return true;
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
  let failed = false; // what was done before a failure still gets its summary card, and so its Undo
  for (const r of resolved.results) {
    try {
      const record = await applyEntry(feature, r);
      if (record) undo.push(record);
      noteRecord(message, record);
    } catch (err) {
      failed = r.failed = true;
      error("archmageApply: a target failed.", err);
    }
  }
  if (failed && !undo.length) {
    await message.unsetFlag(MODULE_ID, FLAG_DONE);
    return { ok: false, reason: "failed" };
  }
  resolved.results = resolved.results.filter(r => !r.failed);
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
      try {
        undo.push(await writeHP(actor, pools(actor).hp - damage));
      } catch (err) {
        failed = true;
        error("archmageApply: shooting into melee failed.", err);
        continue;
      }
      noteRecord(message, undo.at(-1));
      resolved.results.push({ tokenUuid: victim.document.uuid, name: victim.name, hidden: !!victim.document.hidden, natural: r.natural,
        outcome: "intoMelee", damage, notes: [], into: r.tokenUuid, effects: [] });
    }
  }

  const anyHidden = resolved.results.some(r => r.hidden);
  const whisper = anyHidden ? game.users.filter(u => u.isGM).map(u => u.id)
    : [...new Set([...game.users.filter(u => u.isGM).map(u => u.id), message.author?.id].filter(Boolean))];
  const recipients = feature.get("summaryPublic") && !anyHidden ? [] : whisper;
  // What a target resists or is vulnerable to: never in a card a player gets; then the GMs get their own.
  const gmOnly = recipients.length > 0 && recipients.every(id => game.users.get(id)?.isGM);
  await ChatMessage.create({
    content: summaryHTML(resolved, message, { secrets: gmOnly }),
    speaker: message.speaker,
    whisper: recipients,
    flags: { [MODULE_ID]: { [FLAG_UNDO]: { messageId, undo } } }
  });
  const secret = gmOnly ? [] : resolved.results.filter(r => r.secret?.length);
  if (secret.length) {
    await ChatMessage.create({
      content: `<div class="lucd20-am-turn"><header>${esc(L("GMNotes"))}</header><ul>${secret.map(r => `<li><strong>${esc(r.name)}</strong> ${esc(r.secret.join(" · "))}</li>`).join("")}</ul></div>`,
      speaker: { alias: L("GMNotes") },
      whisper: game.users.filter(u => u.isGM).map(u => u.id)
    });
  }
  return failed ? { ok: false, reason: "partial" } : { ok: true };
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
  const done = new Set();
  let failed = false;
  for (const { index, mode = "full", effects = null } of entries ?? []) {
    const r = resolved.results.find(x => x.index === Number(index));
    if (!r || already[r.index] || done.has(r.index)) continue;
    if (r.pending || !["hit", "miss", "crit"].includes(r.outcome)) continue; // nothing happens to the others
    const safeMode = ["full", "half", "double", "heal"].includes(mode) ? mode : "full";
    const picked = Array.isArray(effects) ? effects.map(Number) : null;
    try {
      const record = await applyEntry(feature, r, { mode: safeMode, effects: picked });
      if (!record) continue;
      done.add(r.index);
      // Kept at once: if the next target fails, this one still shows as applied, with its Undo.
      await message.update({ [`flags.${MODULE_ID}.${FLAG_TARGETS}.${r.index}`]: {
        mode: safeMode, amount: amountFor(r, safeMode), effects: r.applied ?? [],
        // Which of the card's effect links went on (for the "✓ −32 · dazed" line).
        fx: record.effects.length ? (picked ?? r.effects.map((_, i) => i)).filter(i => i < r.effects.length) : [],
        undo: record
      } });
      noteRecord(message, record);
    } catch (err) {
      failed = true;
      error("archmageApply: a target failed.", err);
    }
  }
  if (failed) return { ok: false, reason: "failed" };
  return done.size ? { ok: true } : { ok: false, reason: "done" };
}

/** Active GM side: settle hit or miss (and an HP threshold) as the card stands now. Queued, so before any Apply. */
function keepOutcome(message) {
  if (!game.user.isActiveGM || !message.flags?.archmage?.targets?.length) return null;
  const resolved = resolveAttack(message, { live: true });
  if (!resolved?.results.length) return null;
  const kept = message.getFlag(MODULE_ID, FLAG_OUTCOME);
  const list = resolved.card.rolls.map((roll, i) => {
    if (kept?.[i]?.target === roll.targetUuid) return kept[i]; // Retarget: only the changed rolls are settled anew
    const r = resolved.results.find(x => x.index === i);
    return { target: roll.targetUuid, hit: r && r.defense !== null ? roll.total >= r.defense : null, valid: r?.hidden ? null : r?.valid ?? null };
  });
  return serial(() => message.setFlag(MODULE_ID, FLAG_OUTCOME, list)).catch(err => error("archmageApply: outcome not kept.", err));
}

/** A GM: undo one target applied with Chat Cards' control. */
export const undoTarget = (messageId, index) => executeAsGM("archmageUndo", { messageId, index });

/** Active GM side: undo one target of an attack message, or (no index) a summary card. */
async function undo({ messageId, index }, userId) {
  if (userId !== game.user.id && !game.users.get(userId)?.isGM) return;
  if (index === undefined || index === null) await undoSummary(messageId);
  else await undoIndex(messageId, index);
}

async function undoIndex(messageId, index) {
  const message = game.messages.get(messageId);
  const entry = appliedTargets(message)[index];
  if (!entry) return;
  await undoRecords([entry.undo]);
  await message.update({ [`flags.${MODULE_ID}.${FLAG_TARGETS}.${index}`]: null });
}

function summaryHTML(resolved, message, { secrets = false } = {}) {
  const item = resolved.card.itemUuid ? fromUuidSync(resolved.card.itemUuid) : null;
  const rows = resolved.results.map(r => {
    const outcome = L(`Outcome.${r.outcome}`);
    const dmg = r.damage > 0 ? L("Damage", { damage: r.damage }) : "";
    const fx = r.applied?.length ? `<div class="lucd20-am-fx">${esc(r.applied.join(", "))}</div>` : "";
    const lines = r.notes.filter(n => secrets || !r.secret?.includes(n)).map(esc);
    if (r.into) lines.push(textWithNames(marks => L("NoteIntoMelee", marks), { target: fromUuidSync(r.into) }));
    const notes = lines.length ? `<div class="lucd20-am-notes">${lines.join(" · ")}</div>` : "";
    return `<li class="lucd20-am-${r.outcome}"><strong>${nameHTML(fromUuidSync(r.tokenUuid))}</strong> <span class="lucd20-am-outcome">${esc(outcome)}</span>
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
      await executeAsGM("archmageUndo", { messageId: message.id }).catch(err => error("archmageApply: undo failed.", err));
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
      return serial(() => applyMessage(feature, messageId, senderId));
    });
    onGMRequest("archmageApplyTargets", ({ messageId, entries }, senderId) => {
      if (!feature.active) return { ok: false, reason: "off" };
      return serial(() => applyTargets(feature, messageId, senderId, entries));
    });
    onGMRequest("archmageUndo", (payload, senderId) => serial(() => undo(payload, senderId)));
  },

  enable(feature) {
    // The cards already in the log get their controls, or lose them (an option changed restarts the feature too).
    redrawCards();
    feature.onCleanup(redrawCards);
    mountNames(feature);
    feature.on("renderChatMessageHTML", (message, html) => {
      try {
        decorateCard(feature, message, html);
      } catch (err) {
        error("archmageApply: card failed.", err);
      }
    });
    // Automatic mode: as soon as the card appears, or (Chat Cards' damage step) once its damage is rolled.
    const auto = async message => {
      if (!feature.active || feature.get("mode") !== "auto" || !game.user.isActiveGM) return;
      if (handled.has(message.id) || waiting.has(message.id) || !message.flags?.archmage?.targets?.length) return;
      const resolved = resolveAttack(message, { vulnerability: feature.get("vulnerability"), resistance: feature.get("resistance") });
      if (!resolved?.results.length || resolved.results.some(r => r.pending)) return;
      handled.add(message.id);
      await waitForDice(message.id);
      const run = serial(() => (getFeature("archmageCards")?.active
        ? applyTargets(feature, message.id, null, resolved.results.map(r => ({ index: r.index })))
        : applyMessage(feature, message.id, null)));
      await run.catch(err => error("archmageApply: auto failed.", err));
    };
    const go = message => { if (waiting.delete(message.id)) auto(message); };
    feature.on("createChatMessage", message => {
      if (!message.flags?.archmage?.targets?.length) return;
      keepOutcome(message);
      if (feature.get("mode") !== "auto") return;
      // The invisible roll and the no-trigger mark are written by the roller's client a moment after the card.
      if (game.user.isGM) { // every GM: another one may be the active GM by then
        waiting.add(message.id);
        setTimeout(() => go(message), WAIT_MS);
      }
      if (message.isAuthor) settleChecks(message).then(() => message.setFlag(MODULE_ID, FLAG_READY, true)).catch(err => error("archmageApply: ready failed.", err));
    });
    feature.on("updateChatMessage", (message, changes) => {
      if (foundry.utils.getProperty(changes, "flags.archmage.targets")) keepOutcome(message);
      if (foundry.utils.getProperty(changes, `flags.${MODULE_ID}.${FLAG_READY}`)) go(message);
      if (foundry.utils.getProperty(changes, `flags.${MODULE_ID}.${FLAG_CARD}.rolled`)) auto(message);
    });
  }
});
