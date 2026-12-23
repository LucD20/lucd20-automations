/**
 * Reading the 13th Age system's (`archmage`) power / action chat cards (PLAN §33.1).
 *
 * The system rolls a power into a card of `.card-prop` rows ("<strong>Attack:</strong> [[d20…]] vs. AC",
 * "<strong>Hit:</strong> [[2d8]] fire damage", "<strong>Miss:</strong> …", trigger rows such as
 * "Natural even hit:"), then marks it up: crits / natural 1s as classes on the inline rolls (`dc-crit`,
 * `dc-fail`), trigger rows as `trigger-active` / `trigger-inactive`, condition and ongoing-damage text as
 * `a.effect-link[data-type]`. The targeted tokens' uuids are in `flags.archmage.targets`, one per attack
 * roll (repeated when there are more rolls than targets). Hit / miss itself is not stored, so it is worked
 * out again here the same way the system does (total ≥ defense, crit always hits, natural 1 always misses).
 */

import { MODULE_ID, error, localize } from "../../core/constants.js";

export const DAMAGE_TYPES = ["acid", "cold", "fire", "force", "holy", "lightning", "necro", "negative energy", "poison", "psychic", "thunder"];

const sysL = (key, fallback) => (game.i18n.has(key) ? game.i18n.localize(key) : fallback);
const labels = () => ({
  attack: sysL("ARCHMAGE.CHAT.attack", "Attack").toLowerCase(),
  hit: sysL("ARCHMAGE.CHAT.hit", "Hit").toLowerCase(),
  miss: sysL("ARCHMAGE.CHAT.miss", "Miss").toLowerCase()
});
const defenseKeys = () => ["ac", "pd", "md"].map(k => ({ k, label: sysL(`ARCHMAGE.${k}.key`, k.toUpperCase()) }));

/** Whether 2e rules are on in this world. */
export function is2e() {
  if (typeof CONFIG.ARCHMAGE?.is2e === "boolean") return CONFIG.ARCHMAGE.is2e;
  try {
    return !!game.settings.get("archmage", "secondEdition");
  } catch {
    return false;
  }
}

/** A row's label, lowercased, without the colon ("natural even hit"). */
export function rowLabel(row) {
  const strong = row.querySelector("strong");
  return (strong?.textContent ?? "").replace(/:\s*$/, "").trim().toLowerCase();
}

function rollOf(a) {
  try {
    const raw = a.dataset.roll;
    if (!raw) return null;
    return Roll.fromJSON(decodeURIComponent(raw));
  } catch {
    return null;
  }
}

/** The d20 terms' kept results (the natural roll) of a roll. */
function naturalOf(roll) {
  for (const term of roll?.terms ?? []) {
    if (term.faces !== 20) continue;
    const kept = (term.results ?? []).filter(r => r.active !== false && !r.discarded);
    if (kept.length) return Math.max(...kept.map(r => r.result));
  }
  return null;
}

/** Non-d20 inline rolls of a row: [{ roll, damage: the words after it (up to the next roll) say it is damage }]. */
function damageRolls(row) {
  const out = [];
  for (const a of row.querySelectorAll("a.inline-result")) {
    if (a.closest("a.effect-link")) continue;
    const roll = rollOf(a);
    if (!roll || naturalOf(roll) !== null) continue;
    let after = "";
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    walker.currentNode = a;
    while (walker.nextNode()) {
      const n = walker.currentNode;
      if (a.contains(n)) continue;
      if (n.nodeType === Node.ELEMENT_NODE) {
        if (n.matches("a.inline-result, a.effect-link")) break;
      } else after += n.textContent;
    }
    const words = after.match(/^[^.;:]{0,60}?\bdamage\b/i)?.[0] ?? "";
    out.push({ roll, damage: !!words && !/ongoing/i.test(words), joined: /^\s*(?:or|and|plus|\+|,)?\s*$/i.test(after) });
  }
  // "[[A]] or [[B]] damage": both are damage.
  for (let i = out.length - 2; i >= 0; i--) if (out[i].joined && out[i + 1].damage) out[i].damage = true;
  return out;
}

/**
 * Damage formulas 13th Age Chat Cards held back at attack time (its damage step): `span.lucd20-dmg[data-formula]`
 * until "Roll damage" turns them into inline rolls.
 */
export const HELD_SELECTOR = "span.lucd20-dmg";
export const rowPending = row => !!row?.querySelector(HELD_SELECTOR);

/** The damage on a row: its first roll that is called damage (else its first roll), or "N damage" written out; null when none (or not rolled yet). */
export function rowDamage(row) {
  if (rowPending(row)) return null;
  const rolls = damageRolls(row);
  if (rolls.length) {
    // Rolls that belong to an ongoing-damage clause are links already; the first remaining roll is the damage.
    return Number((rolls.find(r => r.damage) ?? rolls[0]).roll.total) || 0;
  }
  const text = row.textContent ?? "";
  const m = text.match(/(?:^|[^\w])(\d+)\s+(?:[a-z ]+\s)?damage/i);
  if (m && !/ongoing/i.test(text.slice(Math.max(0, m.index - 12), m.index + m[0].length))) return Number(m[1]);
  return null;
}

/** The damage type a row names ("fire damage", "negative energy damage"); null for untyped. */
export function rowDamageType(row) {
  const text = (row.textContent ?? "").toLowerCase().replace(/ongoing [a-z ]*damage/g, "");
  return DAMAGE_TYPES.find(t => new RegExp(`\\b${t}\\b[^.;]*?damage`).test(text) || new RegExp(`\\b${t} damage`).test(text)) ?? null;
}

/** Effect links on a row: { type: "condition"|"ongoing-damage"|"ActiveEffect"|"effect", data }. */
export function rowEffects(row) {
  return [...row.querySelectorAll("a.effect-link")].map(a => ({ type: a.dataset.type, data: { ...a.dataset, name: a.dataset.name ?? a.textContent.trim() } }));
}

/**
 * Everything needed to apply an attack card, or null when the card has no attack against targets.
 * { attackerUuid, itemUuid, rolls: [{ targetUuid, natural, total, crit, fumble, defense, hit }],
 *   hit: { damage, type, effects }, miss: { damage, type, effects, half }, triggers: [{ label, effects, active }] }
 */
export function readAttackCard(message) {
  const flags = message?.flags?.archmage;
  const targets = flags?.targets ?? [];
  if (!targets.length || !message.content) return null;
  const root = document.createElement("div");
  root.innerHTML = message.content;
  const rows = [...root.querySelectorAll(".card-prop")];
  const L = labels();
  const attackRow = rows.find(r => rowLabel(r) === L.attack);
  if (!attackRow) return null;

  const attackText = (attackRow.textContent ?? "").toUpperCase();
  const defenses = defenseKeys().filter(d => new RegExp(`\\b${d.label.toUpperCase()}\\b`).test(attackText)).map(d => d.k);

  const rolls = [];
  let i = 0;
  for (const a of attackRow.querySelectorAll("a.inline-result")) {
    const roll = rollOf(a);
    const natural = naturalOf(roll);
    if (natural === null) continue;
    const targetUuid = targets[i % targets.length];
    i++;
    rolls.push({
      targetUuid,
      natural,
      total: Number(roll.total) || 0,
      crit: a.classList.contains("dc-crit"),
      fumble: a.classList.contains("dc-fail"),
      twoWeaponTwo: a.classList.contains("dc-reroll")
    });
  }
  if (!rolls.length) return null;

  const hitRow = rows.find(r => rowLabel(r) === L.hit);
  const missRow = rows.find(r => rowLabel(r) === L.miss);
  const side = row => row ? { damage: rowDamage(row), type: rowDamageType(row), effects: rowEffects(row), pending: rowPending(row) }
    : { damage: null, type: null, effects: [], pending: false };
  const hit = side(hitRow);
  const miss = side(missRow);
  if (!miss.type) miss.type = hit.type;
  // "Miss: Half damage": half of the Hit row's damage.
  const missText = (missRow?.textContent ?? "").slice((missRow?.querySelector("strong")?.textContent ?? "").length);
  miss.half = /^[\s:]*half (?:the )?damage\b/i.test(missText);

  // Trigger rows ("Natural even hit:", "Natural 16+:", "Miss:"-style riders) with conditions / ongoing damage.
  // The system lights a row up for the card as a whole; each is checked again per attack roll (triggerFires).
  const triggers = [];
  for (const row of rows) {
    if (row === hitRow || row === missRow || row === attackRow) continue;
    const effects = rowEffects(row);
    const pending = rowPending(row);
    if (!effects.length && !pending) continue;
    const label = rowLabel(row);
    if (!/natural|even|odd|crit|hit|miss|escalation/.test(label)) continue;
    triggers.push({ label, effects, active: row.classList.contains("trigger-active"), pending });
  }

  return {
    attackerUuid: flags.actor ?? null,
    itemUuid: flags.item ?? null,
    defenses,
    rolls,
    hit,
    miss,
    triggers
  };
}

/**
 * Does a trigger row fire for one attack roll? outcome: "hit" | "crit" | "miss". Natural-roll parts
 * (even, odd, N+, N–M, exact N) and hit / miss / crit are checked here; anything else (escalation die)
 * follows the system's mark on the row.
 */
export function triggerFires(trigger, natural, outcome) {
  const label = trigger.label;
  const L = labels();
  let known = false;
  if (/\beven\b/.test(label)) { known = true; if (natural % 2 !== 0) return false; }
  if (/\bodd\b/.test(label)) { known = true; if (natural % 2 !== 1) return false; }
  const range = label.match(/natural\s+(\d+)\s*[-–]\s*(\d+)/);
  const plus = label.match(/natural\s+(\d+)\s*\+/);
  const exact = label.match(/natural\s+(\d+)\b(?!\s*[-–+])/);
  if (range) { known = true; if (natural < Number(range[1]) || natural > Number(range[2])) return false; }
  else if (plus) { known = true; if (natural < Number(plus[1])) return false; }
  else if (exact) { known = true; if (natural !== Number(exact[1])) return false; }
  if (/\bcrit/.test(label)) { known = true; if (outcome !== "crit") return false; }
  if (label.includes(L.miss)) { known = true; if (outcome !== "miss") return false; }
  else if (label.includes(L.hit)) { known = true; if (outcome === "miss") return false; }
  if (/escalation/.test(label)) return trigger.active;
  return known ? true : trigger.active;
}

/** A token document or actor's defense value (lowest of several, as the system does). */
export function defenseOf(actor, defenses) {
  const values = (defenses.length ? defenses : ["ac"])
    .map(d => Number(actor?.system?.attributes?.[d]?.value))
    .filter(v => Number.isFinite(v));
  return values.length ? Math.min(...values) : null;
}

/** One name for a damage type: 2e's "necro" is the older "negative energy". */
export const canonType = type => (/^(?:necro|necrotic|negative)$/.test(type ?? "") ? "negative energy" : type);

/** The damage types a list names ("fire, cold and holy damage"); "all" for plain "damage". */
function typeList(text) {
  return text.split(/,|;|&|\/|\band\b|\bor\b/).map(s => {
    const name = s.replace(/\b(?:resist(?:s|ance|ances)?|vulnerab(?:le|ility)(?: to)?|to|against)\b/g, " ").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
    if (name === "damage") return "all";
    return name.replace(/\s*damage$/, "");
  }).filter(Boolean);
}

/** Vulnerabilities of an actor: lowercased damage types (`canonType`), "vulnerable" for the plain condition. */
export function vulnerabilitiesOf(actor) {
  const list = String(actor?.system?.details?.vulnerability?.value ?? "").toLowerCase().split(/,|;|\band\b/)
    .map(s => s.replace(/\s*damage$/, "").trim()).filter(Boolean).map(s => canonType(s.replace(/\s*damage$/, "")));
  for (const effect of actor?.effects ?? []) {
    if (!effect.active || !effect.statuses?.has?.("vulnerable")) continue;
    const m = String(effect.name ?? "").match(/vulnerable\s+to\s+([a-z ]+)/i);
    list.push(m ? canonType(m[1].trim().toLowerCase().replace(/\s*damage$/, "")) : "vulnerable");
  }
  return list;
}

/**
 * Resistances written as "fire 16+, cold 12+" (also "resist fire 16+", "weapons 18+", "energy 16+",
 * "all 12+", "damage 14+" for all; lists: "fire and cold 16+", "damage 16+ to fire, holy, and necro").
 * Returns [{ type, min }].
 */
export function resistancesOf(actor) {
  const text = String(actor?.system?.details?.resistance?.value ?? "").toLowerCase();
  const out = [];
  for (const part of text.replace(/\bvs\.\s*/g, "vs ").split(/[;.\n]/)) {
    const numbers = [...part.matchAll(/(\d+)\s*\+/g)];
    let from = 0;
    numbers.forEach((m, i) => {
      let names = part.slice(from, m.index);
      from = m.index + m[0].length;
      // "damage 16+ to fire, holy": the types follow; the last name before another number belongs to that one.
      const after = part.slice(from, numbers[i + 1]?.index ?? part.length);
      if (/^\s*(?:to|against|vs)\s/.test(after)) {
        const cut = numbers[i + 1] ? after.search(/(?:,|\band\b)[^,]*$/) : after.length;
        names = after.slice(0, cut < 0 ? after.length : cut).replace(/^\s*vs\b/, "");
        from += names.length;
      }
      for (const type of typeList(names)) out.push({ type, min: Number(m[1]) });
    });
  }
  return out;
}

/** The resistance that applies to this damage type, or null. */
export function resistanceFor(actor, type) {
  const list = resistancesOf(actor);
  const energy = type && type !== "force" ? true : false;
  return list.find(r => type && canonType(r.type) === canonType(type))
    ?? list.find(r => r.type === "all")
    ?? (energy ? list.find(r => r.type === "energy") : null)
    ?? (!type ? list.find(r => r.type === "weapons" || r.type === "weapon") : null)
    ?? null;
}

/** Conditions' 50% check for an invisible target: { roll, missed }, or null. A list: uuids can't be flag keys. */
export function invisibleResult(message, targetUuid) {
  const list = message?.getFlag?.(MODULE_ID, "amInvisible");
  return Array.isArray(list) ? list.find(x => x.target === targetUuid) ?? null : null;
}

/** The attacking actor: the speaker's token's (an unlinked monster has its own), else the one the system stored. */
export function attackerActor(message) {
  const stored = message?.flags?.archmage?.actor ? fromUuidSync(message.flags.archmage.actor) : null;
  const sp = message?.speaker ?? {};
  const actor = sp.scene && sp.token ? game.scenes?.get?.(sp.scene)?.tokens?.get?.(sp.token)?.actor : null;
  return actor && (!stored || actor.id === stored.id) ? actor : stored;
}

/*
 * Checks the roller's client makes when its card appears (invisible targets, no-trigger attacks), each writing a
 * flag. Automatic mode waits for them.
 */
const checks = new Map(); // message id → promises
export function addCheck(message, promise) {
  const open = checks.get(message.id) ?? new Set();
  checks.set(message.id, open.add(promise));
  promise.finally(() => {
    open.delete(promise);
    if (!open.size) checks.delete(message.id);
  });
  return promise;
}
export async function settleChecks(message) {
  await Promise.resolve(); // every feature's createChatMessage handler has run by then
  await Promise.allSettled(checks.get(message.id) ?? []);
}

/** Mooks and weaklings add only their level for vulnerability (2e). */
export function isMookOrWeakling(actor) {
  const d = actor?.system?.details ?? {};
  const words = [d.role?.value, d.roleB?.value, d.size?.value, d.sizeB?.value, d.strength?.value].map(v => String(v ?? "").toLowerCase());
  return words.some(w => w.includes("mook") || w.includes("weakling"));
}

export function levelOf(actor) {
  return Number(actor?.system?.attributes?.level?.value) || 0;
}

/*
 * No-trigger attacks (2e): an opportunity attack rolled from our card ignores natural-roll riders and
 * talents. The roller's client marks the actor just before rolling; its next attack card takes the mark
 * (flag `noTrigger`), which Apply Attack Results reads.
 */
const noTrigger = new Map(); // actor uuid → time
const taken = new Set(); // actor uuids whose mark went onto a card
export function markNoTrigger(actor) {
  if (!actor?.uuid) return;
  noTrigger.set(actor.uuid, Date.now());
  taken.delete(actor.uuid);
}
export function takeNoTrigger(actorUuid) {
  const t = noTrigger.get(actorUuid);
  noTrigger.delete(actorUuid);
  return !!t && Date.now() - t < 60000;
}

/** After a marked roll: drops the mark if no card has taken it within `wait` (called off), so the next attack doesn't get it. */
export function dropNoTrigger(actorUuid, wait = 1000) {
  const t = noTrigger.get(actorUuid);
  if (t) setTimeout(() => { if (noTrigger.get(actorUuid) === t) noTrigger.delete(actorUuid); }, wait);
}

/** The roller's client puts the mark on its next attack card. Opportunity attacks and Hindered both use it. */
export function mountNoTrigger(feature) {
  feature.on("createChatMessage", message => {
    if (!message.isAuthor || !message.flags?.archmage?.actor) return;
    // An unlinked monster's card can name its base actor.
    const marked = [message.flags.archmage.actor, attackerActor(message)?.uuid].filter(uuid => uuid && takeNoTrigger(uuid));
    for (const uuid of marked) taken.add(uuid);
    if (marked.length) addCheck(message, message.setFlag(MODULE_ID, "noTrigger", true).catch(() => {}));
  });
}

/** After a marked roll: false when no card took the mark (the attack was called off); the mark is dropped then. */
export async function cardTookMark(actor, wait = 1000) {
  for (const end = Date.now() + wait; !taken.has(actor.uuid) && Date.now() < end;) await new Promise(res => setTimeout(res, 50));
  noTrigger.delete(actor.uuid);
  return taken.delete(actor.uuid);
}

/* -------------------------------------------- */
/*  Names players may not see                    */
/* -------------------------------------------- */

const esc = v => Handlebars.escapeExpression(String(v ?? ""));
const unknown = () => localize("LUCD20.Archmage.Cards.Unknown");

/** Do players see this token's name? (Foundry's token name display, as PF2e's playersCanSeeName; PCs always.) */
export function nameShown(token, actor = token?.actor) {
  if (actor?.hasPlayerOwner) return true;
  if (typeof token?.playersCanSeeName === "boolean") return token.playersCanSeeName;
  const modes = globalThis.CONST?.TOKEN_DISPLAY_MODES ?? { HOVER: 30, ALWAYS: 50 };
  return token?.displayName === modes.ALWAYS || token?.displayName === modes.HOVER;
}

/** A token's name for a speaker line, which can't be told apart by viewer. */
export const publicName = token => (nameShown(token) ? token.name : unknown());

/**
 * A token's name for a card players can read: when it is hidden from them, "Unknown creature", with the token's uuid
 * for `showNames` to put the name back for the GM (and the creature's owner) at render time.
 */
export function nameHTML(token) {
  return nameShown(token) ? esc(token.name) : `<span data-lucd20-name="${esc(token?.uuid)}">${esc(unknown())}</span>`;
}

/** An escaped lang text whose named parts are tokens: textWithNames(marks => L("Moved", marks), { mover: token }). */
export function textWithNames(text, tokens) {
  const keys = Object.keys(tokens);
  let html = esc(text(Object.fromEntries(keys.map((k, i) => [k, `\uE000${i}\uE001`]))));
  keys.forEach((k, i) => { html = html.replaceAll(`\uE000${i}\uE001`, () => nameHTML(tokens[k])); });
  return html;
}

/** At render: the hidden names, for whoever may read them. */
export function mountNames(feature) {
  feature.on("renderChatMessageHTML", (message, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    for (const span of root?.querySelectorAll?.("[data-lucd20-name]") ?? []) {
      const token = fromUuidSync(span.dataset.lucd20Name);
      if (token && (game.user.isGM || token.actor?.isOwner)) span.textContent = token.name;
    }
  });
}

/* -------------------------------------------- */
/*  Encounters, owners, death                    */
/* -------------------------------------------- */

/** The running encounter this actor fights in (the one being viewed first); the viewed one when it is in none. */
export function combatFor(actor) {
  const holds = c => !!c?.started && [...(c.combatants ?? [])].some(x => x.actor && (x.actor === actor || x.actor.uuid === actor?.uuid));
  if (!actor || holds(game.combat)) return game.combat;
  return [...(game.combats ?? [])].find(holds) ?? game.combat;
}

/** GM side of a request: is the sender the GM or an owner of this actor? */
export function mayActFor(senderId, actor) {
  const user = senderId ? game.users.get(senderId) : null;
  return !!user && (user.isGM || !!actor?.testUserPermission?.(user, "OWNER"));
}

/** The share of its hit points below 0 at which a PC dies: half, or what an active feat says (two-thirds, 75%). */
export function deathShare(actor) {
  let share = 0.5;
  for (const item of actor?.items ?? []) {
    for (const feat of Object.values(item.system?.feats ?? {})) {
      if (!feat?.isActive?.value) continue;
      const text = String(feat.description?.value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
      for (const m of text.matchAll(/\bdie at[^.;]{0,40}?\bnegative (?:hit points equal to |hp equal to )?(two[- ]thirds|three[- ]quarters|\d+ ?%)/gi)) {
        const v = m[1].toLowerCase();
        share = Math.max(share, v.startsWith("two") ? 2 / 3 : v.startsWith("three") ? 0.75 : parseInt(v, 10) / 100);
      }
    }
  }
  return share;
}

/* -------------------------------------------- */
/*  Drawing the log again                        */
/* -------------------------------------------- */

let redrawTimer = null;
/** Re-draw the system's cards (and ours) that are in the chat log, e.g. when a feature is switched on or off. */
export function redrawCards() {
  clearTimeout(redrawTimer);
  redrawTimer = setTimeout(() => {
    if (!game.messages || !ui.chat?.updateMessage) return;
    // Only messages with an element: Foundry draws a long log in batches, and would add the others out of order.
    const drawn = new Set([...document.querySelectorAll("[data-message-id]")].map(el => el.dataset.messageId));
    for (const message of game.messages) {
      const c = message.content ?? "";
      if (!drawn.has(message.id) || (!c.includes("chat-card") && !c.includes("lucd20-am-"))) continue;
      try {
        ui.chat.updateMessage(message);
      } catch (err) {
        error("13th Age: card not drawn again.", err);
      }
    }
  }, 0);
}
