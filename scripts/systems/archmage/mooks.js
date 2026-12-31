import { MODULE_ID, error, localize } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
import { watchDOM } from "../../core/dom-watch.js";
import { nameHTML, publicName, mountNames } from "./card.js";

/**
 * 13th Age: Mooks (PLAN §33.3 item 4). A mob is every visible, unlinked token of the same mook actor
 * (role "Mook") on a scene. The mob shares its damage: when a mook drops below 0 HP, the damage beyond
 * what killed it carries on to the next mook (the most hurt first, then the nearest), and on, so one hit
 * can fell several, even out of reach. On the active GM's client, whatever applied the damage (our Apply
 * Attack Results, the system's damage menu, the token HUD).
 * - The mob is staggered when half its mooks are down: every living mook gets Staggered then, and none
 *   before (the system would mark a single hurt mook staggered by its own HP).
 *   Bodies count although Defeat at 0 HP hid them, or (in a started combat, kept on it) their token was deleted.
 * - A card names the mooks that fell to the overflow.
 * - The combat tracker shows "living / all" next to each mook of a mob of two or more.
 * Mooks take no ongoing damage: that part is in Turn Automation.
 */

const L = (key, data) => localize(`LUCD20.Archmage.Mooks.${key}`, data);
const esc = v => Handlebars.escapeExpression(String(v ?? ""));
const hpOf = actor => Number(actor?.system?.attributes?.hp?.value) || 0;
const cache = new Map(); // token uuid → last known HP
const ours = new Map(); // token uuid → our own HP write under way (not damage)
let active = null;

export function isMook(actor) {
  return [actor?.system?.details?.role?.value, actor?.system?.details?.roleB?.value].some(v => String(v ?? "").toLowerCase().includes("mook"));
}
const isDown = doc => hpOf(doc.actor) <= 0 || !!doc.actor?.statuses?.has?.("dead");
const hasStatus = (actor, id) => !!actor?.statuses?.has?.(id);

/** The mob a mook token belongs to: visible unlinked tokens of the same actor, same scene (with itself). */
export function mobOf(tokenDoc) {
  const scene = tokenDoc?.parent;
  if (!scene || tokenDoc.actorLink || !isMook(tokenDoc.actor)) return [];
  return [...(scene.tokens ?? [])].filter(t => t.actorId === tokenDoc.actorId && !t.actorLink && !t.hidden && t.actor && isMook(t.actor));
}

const FLAG_GONE = "amMookGone"; // on the combat: [{ id, scene, actor }], dead mooks whose token was deleted

/** The size of a token's mob: { alive, total }, bodies hidden by Defeat at 0 HP or deleted in this combat included. */
function countOf(tokenDoc) {
  const scene = tokenDoc?.parent;
  if (!scene || tokenDoc.actorLink || !isMook(tokenDoc.actor)) return { alive: 0, total: 0 };
  const mob = mobOf(tokenDoc);
  const all = [...(scene.tokens ?? [])];
  const hidden = all.filter(t => t.hidden && t.actorId === tokenDoc.actorId && !t.actorLink && t.flags?.[MODULE_ID]?.hiddenAtZero && isDown(t));
  const gone = (game.combat?.getFlag?.(MODULE_ID, FLAG_GONE) ?? [])
    .filter(g => g.scene === scene.id && g.actor === tokenDoc.actorId && !all.some(t => t.id === g.id));
  return { alive: mob.filter(t => !isDown(t)).length, total: mob.length + hidden.length + gone.length };
}

/** The mob of an actor: its own token's; for the actor in the sidebar, the one on the viewed scene. { alive, total } */
export function mobCount(actor) {
  const doc = actor?.isToken ? actor.token : [...(canvas?.scene?.tokens ?? [])].find(t => t.actorId === actor?.id && !t.actorLink && !t.hidden);
  return doc ? countOf(doc) : { alive: 0, total: 0 };
}

function prime(scene) {
  for (const t of scene?.tokens ?? []) if (t.actor && !t.actorLink && isMook(t.actor)) cache.set(t.uuid, hpOf(t.actor));
}

/** Every scene: damage can reach a mook on one nobody views. Only mooks are read (an unviewed token's actor is built on demand). */
function primeAll() {
  for (const scene of game.scenes ?? []) {
    if (scene === canvas?.scene) continue;
    for (const t of scene.tokens ?? []) {
      if (!t.actorLink && isMook(game.actors?.get?.(t.actorId)) && t.actor) cache.set(t.uuid, hpOf(t.actor));
    }
  }
  prime(canvas?.scene);
}

function distance(a, b) {
  return Math.hypot((a.x ?? 0) - (b.x ?? 0), (a.y ?? 0) - (b.y ?? 0));
}

/**
 * Set a mook's HP as our own update. Another client's write (the next hit of an area attack) can land between
 * reading the HP and our write arriving, which would then overwrite it: that difference is put back.
 */
async function setHP(doc, value) {
  for (let target = value, tries = 0; tries < 5; tries++) {
    const base = hpOf(doc.actor);
    const write = { target, seen: false, drift: 0, base };
    ours.set(doc.uuid, write);
    cache.set(doc.uuid, base); // the last known HP can be old (the base actor was edited): only what lands from here on counts
    try {
      await doc.actor.update({ "system.attributes.hp.value": target });
    } finally {
      if (ours.get(doc.uuid) === write) ours.delete(doc.uuid);
    }
    if (!write.drift) return;
    target += write.drift;
  }
}

/** Staggered for the whole mob once half its mooks are down; never for a single mook before that. */
async function syncStaggered(member) {
  if (!active?.get("staggered")) return;
  const { alive, total } = countOf(member);
  if (total < 2) return;
  const want = (total - alive) * 2 >= total;
  for (const doc of mobOf(member)) {
    if (isDown(doc)) continue;
    if (hasStatus(doc.actor, "staggered") === want) continue;
    try {
      await doc.actor.toggleStatusEffect("staggered", { active: want });
    } catch (err) {
      error("archmageMooks: staggered failed.", err);
    }
  }
}

/** Work on the mobs, one step after the other (an area attack changes several mooks at once). */
let queue = Promise.resolve();
function later(fn) {
  queue = queue.then(fn).catch(err => error("archmageMooks failed.", err));
  return queue;
}

/** Resolves once every overflow under way has been dealt (Apply Attack Results waits between two targets). */
export async function settleMooks() {
  let last;
  do {
    last = queue;
    await last;
  } while (last !== queue);
}

/** A mook's HP changed (active GM). The change is read at once, the mob is dealt with in turn. */
export function onHP(doc) {
  if (!active || !doc?.actor || doc.actorLink || !isMook(doc.actor)) return Promise.resolve();
  const hp = hpOf(doc.actor);
  const before = cache.get(doc.uuid);
  if (!game.user.isActiveGM) {
    cache.set(doc.uuid, hp); // kept for when this GM takes over
    return Promise.resolve();
  }
  if (before === hp) return queue; // the same change, told twice (actor and token)
  cache.set(doc.uuid, hp);
  const write = ours.get(doc.uuid);
  if (write && !write.seen && write.target === hp) {
    write.seen = true;
    if (before !== undefined) write.drift = before - write.base;
    return queue;
  }
  // A hidden mook is in no mob: its damage stays its own, and no card names it.
  const spills = before !== undefined && hp < before && hp < 0 && !doc.hidden;
  return later(() => (spills ? spill(doc) : syncStaggered(doc)));
}

/** Damage beyond what killed a mook carries on to the rest of its mob. */
async function spill(doc) {
  if (!active || !doc.actor) return;
  const mob = mobOf(doc); // without the struck mook once Defeat at 0 HP has hidden it
  let overflow = -hpOf(doc.actor);
  if (overflow <= 0 || !mob.some(t => t.uuid !== doc.uuid)) {
    await syncStaggered(doc);
    return;
  }
  await setHP(doc, 0);
  const fallen = [];
  const others = mob.filter(t => t.uuid !== doc.uuid && !isDown(t))
    .sort((a, b) => hpOf(a.actor) - hpOf(b.actor) || distance(a, doc) - distance(b, doc));
  for (const next of others) {
    if (overflow <= 0) break;
    const current = hpOf(next.actor);
    if (current <= 0) continue; // felled meanwhile by a hit of its own
    const take = Math.min(overflow, current);
    overflow -= take;
    await setHP(next, current - take);
    const left = hpOf(next.actor);
    if (left <= 0) fallen.push(next);
    if (left < 0) later(() => spill(next)); // a hit of its own landed meanwhile: its rest carries on too
  }
  await syncStaggered(doc);
  if (fallen.length && active?.get("card")) {
    const { alive, total } = countOf(doc);
    await ChatMessage.create({
      speaker: { alias: publicName(doc) },
      content: `<div class="lucd20-am-turn"><header>${esc(L("Title"))}</header><ul><li class="lucd20-am-dmg">${esc(L("Fell", { names: "\uE000", count: fallen.length })).replace("\uE000", () => fallen.map(nameHTML).join(", "))}</li><li>${esc(L("Left", { alive, total }))}</li></ul></div>`,
      flags: { [MODULE_ID]: { archmageMooks: true } }
    });
  }
}

/** A mook's token was deleted (active GM): a body still counts for its mob until the combat ends. */
async function onDeleted(doc) {
  const { id, actorId, parent: scene } = doc;
  const combat = game.combat;
  if (isDown(doc) && combat?.started) {
    const list = combat.getFlag(MODULE_ID, FLAG_GONE) ?? [];
    if (!list.some(g => g.id === id)) await combat.setFlag(MODULE_ID, FLAG_GONE, [...list, { id, scene: scene.id, actor: actorId }]);
  }
  const left = [...(scene.tokens ?? [])].find(t => t.id !== id && t.actorId === actorId && !t.actorLink && !t.hidden);
  if (left) await syncStaggered(left);
}

/** "living / all" next to each mook of a mob in the combat tracker. */
function markTracker() {
  const combat = game.combat;
  for (const li of document.querySelectorAll("#combat [data-combatant-id], #combat-popout [data-combatant-id], .combat-sidebar [data-combatant-id]")) {
    const combatant = combat?.combatants?.get?.(li.dataset.combatantId);
    let mark = li.querySelector(".lucd20-am-mob");
    const doc = combatant?.token;
    const { alive, total } = active && active.get("tracker") && doc ? countOf(doc) : { alive: 0, total: 0 };
    if (total < 2) { mark?.remove(); continue; }
    const text = `${alive}/${total}`;
    if (mark?.textContent === text) continue;
    if (!mark) {
      mark = document.createElement("span");
      mark.className = "lucd20-am-mob";
      mark.dataset.tooltip = L("Tracker");
      (li.querySelector(".token-name") ?? li.querySelector("h4")?.parentElement ?? li).append(mark);
    }
    mark.textContent = text;
  }
}

defineFeature({
  id: "archmageMooks",
  category: "archmage",
  systems: ["archmage"],
  scope: "world",
  gmOnly: true,
  defaultEnabled: true,
  settings: {
    staggered: { kind: "boolean", default: true },
    card: { kind: "boolean", default: true },
    tracker: { kind: "boolean", default: true }
  },

  enable(feature) {
    active = feature;
    primeAll();
    mountNames(feature);
    feature.on("canvasReady", () => prime(canvas.scene));
    feature.on("createToken", doc => { if (doc.actor && isMook(doc.actor)) cache.set(doc.uuid, hpOf(doc.actor)); });
    feature.on("deleteToken", doc => {
      if (!game.user.isActiveGM || doc.actorLink || !doc.parent || !isMook(doc.actor)) return;
      cache.delete(doc.uuid);
      later(() => onDeleted(doc));
    });
    const changed = change => foundry.utils.getProperty(change, "system.attributes.hp.value") !== undefined
      || foundry.utils.getProperty(change, "delta.system.attributes.hp.value") !== undefined;
    feature.on("updateActor", (actor, change) => {
      if (!changed(change) || !actor.isToken) return;
      onHP(actor.token).catch(err => error("archmageMooks failed.", err));
    });
    // Unlinked tokens' changes may arrive as token (delta) updates only.
    feature.on("updateToken", (doc, change) => {
      if (!changed(change)) return;
      onHP(doc).catch(err => error("archmageMooks failed.", err));
    });
    feature.onCleanup(watchDOM("archmageMooks", markTracker));
    feature.onCleanup(() => {
      active = null;
      cache.clear();
      ours.clear();
      markTracker();
    });
  }
});
