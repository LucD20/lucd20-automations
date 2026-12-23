import { MODULE_ID, error, localize } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
import { executeAsGM, onGMRequest } from "../../core/socket.js";
import { shing } from "../../core/sound.js";
import { markNoTrigger, takeNoTrigger, mountNoTrigger, cardTookMark, mayActFor, publicName, textWithNames, mountNames } from "./card.js";

/**
 * 13th Age: Engagement and Opportunity Attacks (PLAN §33.3 item 6). On a square grid, hostile tokens
 * next to each other are engaged; elevation counts like the map distance (one square up or down is still next to
 * it, two aren't; a creature is as tall as it is wide). In combat:
 * - Moving away (a step that leaves the squares next to an engaged enemy) provokes an opportunity attack
 *   from that enemy, unless the mover teleports or disengaged from it this turn.
 * - A ranged attack or ranged spell (not close-quarters) provokes from every engaged enemy (2e).
 * - An enemy can't take one while stunned, helpless, unconscious, grabbed, charmed, confused or dead, on its own turn, or
 *   twice against the same creature in one turn.
 * - While a token is dragged, the enemies the planned move would provoke get a "!" and an arrow (as the
 *   D&D 4e warning; players only see marks for enemies they can see).
 * - The GM's client posts a card to whoever controls the enemy: "Attack" rolls its melee attack against
 *   the mover as a no-trigger attack (Apply Attack Results then skips the natural-roll riders), "Pass"
 *   closes it.
 * - Disengage: the system's check gets a reminder of how many enemies are engaged (−1 for each beyond the
 *   first); a success frees the mover from those enemies for the rest of its turn.
 */

const L = (key, data) => localize(`LUCD20.Archmage.Engagement.${key}`, data);
const esc = v => Handlebars.escapeExpression(String(v ?? ""));
const COLOR = 0xff5a3d;
const SAFE_ACTIONS = ["blink", "teleport", "displace"];
const NO_OA = ["dead", "unconscious", "helpless", "stunned", "grabbed", "charmed", "confused"];
const FLAG_CARD = "amOpportunity";
const state = { feature: null, layer: null, serial: 0, marked: new Set() };

/* -------------------------------------------- */
/*  Geometry                                    */
/* -------------------------------------------- */

/** An elevation in grid squares. */
const levelOf = elevation => (Number(elevation) || 0) / (Number(canvas.grid.distance) || 1);
/** The squares a token fills, and the levels: it is taken to be as tall as it is wide. */
function footprintAt(x, y, width, height, elevation) {
  const size = canvas.grid.size;
  const z0 = Math.round(levelOf(elevation));
  const x0 = Math.round(x / size), y0 = Math.round(y / size);
  return { x0, y0, x1: x0 + Math.max(1, Math.round(width)) - 1, y1: y0 + Math.max(1, Math.round(height)) - 1,
    z0, z1: z0 + Math.max(1, Math.round(width), Math.round(height)) - 1 };
}
const fpOf = doc => footprintAt(doc.x, doc.y, doc.width, doc.height, doc.elevation);
function adjacent(a, b) {
  const dx = Math.max(0, b.x0 - a.x1, a.x0 - b.x1);
  const dy = Math.max(0, b.y0 - a.y1, a.y0 - b.y1);
  const dz = Math.max(0, b.z0 - a.z1, a.z0 - b.z1);
  return Math.max(dx, dy, dz) <= 1; // in the same square too
}
/** The path square by square. A waypoint without an elevation keeps the one before. */
function gridSteps(origin, waypoints) {
  const size = canvas.grid.size;
  const steps = [];
  let prev = origin;
  for (const wp of waypoints) {
    const ax = Math.round(prev.x / size), ay = Math.round(prev.y / size);
    const bx = Math.round(wp.x / size), by = Math.round(wp.y / size);
    const from = Number(prev.elevation) || 0, to = Number(wp.elevation ?? from) || 0;
    const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay), Math.ceil(Math.abs(levelOf(to - from))));
    for (let i = 1; i <= n; i++) steps.push({ x: (ax + Math.round(((bx - ax) * i) / n)) * size, y: (ay + Math.round(((by - ay) * i) / n)) * size,
      elevation: from + ((to - from) * i) / n, action: wp.action });
    prev = { x: wp.x, y: wp.y, elevation: to };
  }
  return steps;
}

/* -------------------------------------------- */
/*  Who may take an opportunity attack          */
/* -------------------------------------------- */

export const areEnemies = (a, b) => {
  const da = a?.document?.disposition ?? a?.disposition, db = b?.document?.disposition ?? b?.disposition;
  return (da === 1 && db === -1) || (da === -1 && db === 1);
};
const combatantOf = token => game.combat?.combatants?.find?.(c => c.tokenId === (token.document?.id ?? token.id)) ?? token.document?.combatant ?? null;
const turnKey = () => `${game.combat?.round ?? 0}:${game.combat?.turn ?? 0}`;

/** Pairs "threat:mover" that already had a card this turn. */
function usedPairs() {
  const data = game.combat?.getFlag?.(MODULE_ID, "amOA");
  return data?.turn === turnKey() ? new Set(data.pairs ?? []) : new Set();
}
/** Enemies the mover disengaged from this turn. */
function disengagedFrom(mover) {
  const data = combatantOf(mover)?.getFlag?.(MODULE_ID, "amDisengaged");
  return data?.turn === turnKey() ? new Set(data.from ?? []) : new Set();
}

/** Did this creature disengage from someone this turn? */
export const hasDisengaged = token => disengagedFrom(token).size > 0;

export function canTakeOpportunity(threat, mover) {
  const actor = threat?.actor;
  if (!actor || threat.document?.hidden && !game.user.isGM) return false;
  if (NO_OA.some(s => actor.statuses?.has?.(s))) return false;
  if ((Number(actor.system?.attributes?.hp?.value) || 0) <= 0) return false;
  const combatant = combatantOf(threat);
  if (!combatant || combatant.defeated) return false;
  if (game.combat?.combatant?.id === combatant.id) return false;
  return !usedPairs().has(`${threat.id}:${mover.id}`);
}

/** Living enemies next to a token. */
export function engagedWith(token) {
  const fp = fpOf(token.document);
  return canvas.tokens.placeables.filter(t => t !== token && t.actor && areEnemies(token, t)
    && (Number(t.actor.system?.attributes?.hp?.value) || 0) > 0 && !t.actor.statuses?.has?.("dead") && adjacent(fp, fpOf(t.document)));
}

/**
 * Who a path provokes, and from which square: Map(threat token → {x, y}). A step provokes an engaged
 * enemy when it takes the mover out of the squares next to it (not by teleport).
 */
export function provokedAlong(mover, origin, waypoints, { visibleOnly = false } = {}) {
  const provoked = new Map();
  if (!mover || !origin || !waypoints?.length || !canvas.grid) return provoked;
  const w = mover.document.width, h = mover.document.height;
  const free = disengagedFrom(mover);
  const threats = canvas.tokens.placeables.filter(t => t !== mover && areEnemies(mover, t) && !free.has(t.id)
    && canTakeOpportunity(t, mover) && (!visibleOnly || t.visible));
  if (!threats.length) return provoked;
  let from = { x: origin.x, y: origin.y, elevation: origin.elevation ?? mover.document.elevation };
  for (const step of gridSteps(from, waypoints)) {
    const fpFrom = footprintAt(from.x, from.y, w, h, from.elevation), fpTo = footprintAt(step.x, step.y, w, h, step.elevation);
    if (!SAFE_ACTIONS.includes(step.action)) {
      for (const t of threats) {
        if (provoked.has(t)) continue;
        const fpT = fpOf(t.document);
        if (adjacent(fpFrom, fpT) && !adjacent(fpTo, fpT)) provoked.set(t, { x: from.x, y: from.y });
      }
    }
    from = step;
  }
  return provoked;
}

/** A ranged attack or spell (not close-quarters)? Powers by their Range; monster actions by "R:". */
export function isRanged(item) {
  if (!item) return false;
  const range = String(item.system?.range?.value ?? "").toLowerCase();
  if (/close|cq\b/.test(range)) return false;
  if (range.includes("ranged")) return true;
  return item.type === "action" && /^R:\s/.test(item.name ?? "");
}
/** A close-quarters attack, by its range or a monster's "CQ:" / "C:" name. */
const isClose = item => /close|cq\b/i.test(String(item?.system?.range?.value ?? "")) || /^CQ?:\s/.test(item?.name ?? "");

/* -------------------------------------------- */
/*  Warning while dragging                      */
/* -------------------------------------------- */

function clear() {
  state.serial++;
  state.layer?.destroy({ children: true });
  state.layer = null;
  state.marked = new Set();
}

function centre(x, y, w, h) {
  const s = canvas.grid.size;
  return { x: x + (w * s) / 2, y: y + (h * s) / 2 };
}

function draw(mover, provoked) {
  state.layer?.destroy({ children: true });
  state.layer = null;
  const before = state.marked;
  state.marked = new Set(provoked.keys());
  if (state.feature?.get("sound") && [...state.marked].some(t => !before.has(t)) && shing()) state.shings = (state.shings ?? 0) + 1;
  if (!provoked.size) return;
  const size = canvas.grid.size;
  const layer = new PIXI.Container();
  layer.eventMode = "none";
  for (const [threat, from] of provoked) {
    const a = centre(threat.document.x, threat.document.y, threat.document.width, threat.document.height);
    const b = centre(from.x, from.y, mover.document.width, mover.document.height);
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const head = size * 0.22;
    const tip = { x: b.x - Math.cos(angle) * size * 0.3, y: b.y - Math.sin(angle) * size * 0.3 };
    const arrow = new PIXI.Graphics();
    arrow.lineStyle(Math.max(4, size / 14), 0x000000, 0.55).moveTo(a.x, a.y).lineTo(tip.x, tip.y);
    arrow.lineStyle(Math.max(2, size / 22), COLOR, 1).moveTo(a.x, a.y).lineTo(tip.x, tip.y);
    arrow.lineStyle(1, 0x000000, 0.6).beginFill(COLOR, 1)
      .moveTo(tip.x + Math.cos(angle) * head * 0.6, tip.y + Math.sin(angle) * head * 0.6)
      .lineTo(tip.x - Math.cos(angle - 0.5) * head, tip.y - Math.sin(angle - 0.5) * head)
      .lineTo(tip.x - Math.cos(angle + 0.5) * head, tip.y - Math.sin(angle + 0.5) * head)
      .closePath().endFill();
    const r = size * 0.17;
    const corner = { x: threat.document.x + threat.document.width * size - r, y: threat.document.y + r };
    const badge = new PIXI.Graphics();
    badge.lineStyle(2, 0x000000, 0.8).beginFill(COLOR, 1).drawCircle(corner.x, corner.y, r).endFill();
    const mark = new PIXI.Text("!", { fontFamily: "Signika, sans-serif", fontSize: r * 1.7, fontWeight: "900", fill: 0xffffff, stroke: 0x000000, strokeThickness: 3 });
    mark.anchor.set(0.5);
    mark.position.set(corner.x, corner.y);
    layer.addChild(arrow, badge, mark);
  }
  const parent = canvas.controls ?? canvas.interface ?? canvas.stage;
  layer.zIndex = 10000;
  parent.addChild(layer);
  if (parent.sortableChildren) parent.sortChildren?.();
  state.layer = layer;
}

async function onPath(token, search) {
  const serial = ++state.serial;
  if (!game.combat?.started || !combatantOf(token) || canvas.grid?.type !== CONST.GRID_TYPES.SQUARE) return draw(token, new Map());
  let path = search?.result;
  if (!Array.isArray(path)) {
    try {
      path = await search?.promise;
    } catch {
      path = null;
    }
  }
  if (serial !== state.serial) return;
  if (!Array.isArray(path) || path.length < 2) return draw(token, new Map());
  draw(token, provokedAlong(token, path[0], path.slice(1), { visibleOnly: !game.user.isGM }));
}

/* -------------------------------------------- */
/*  Cards                                       */
/* -------------------------------------------- */

const ownersOf = actor => game.users.filter(u => u.isGM || actor?.testUserPermission?.(u, "OWNER")).map(u => u.id);

async function postCard(threat, mover, reason) {
  const pairs = usedPairs();
  const pair = `${threat.id}:${mover.id}`;
  if (pairs.has(pair)) return;
  pairs.add(pair);
  await game.combat?.setFlag?.(MODULE_ID, "amOA", { turn: turnKey(), pairs: [...pairs] });
  // The enemy's players see the card, unless the mover is a hidden token (then the GM only); names as Chat Cards.
  const whisper = mover.document.hidden ? game.users.filter(u => u.isGM).map(u => u.id) : ownersOf(threat.actor);
  await ChatMessage.create({
    speaker: { alias: publicName(threat.document) },
    whisper,
    content: `<div class="lucd20-am-turn lucd20-am-oa"><header><i class="fa-solid fa-triangle-exclamation"></i> ${esc(L("Title"))}</header>
      <p>${textWithNames(marks => L(reason === "ranged" ? "Ranged" : "Moved", marks), { threat: threat.document, mover: mover.document })}</p>
      <div class="lucd20-am-oa-buttons"><button type="button" data-lucd20-oa="attack"><i class="fa-solid fa-sword"></i> ${esc(L("Attack"))}</button>
      <button type="button" data-lucd20-oa="pass">${esc(L("Pass"))}</button></div></div>`,
    flags: { [MODULE_ID]: { [FLAG_CARD]: { threat: threat.document.uuid, mover: mover.document.uuid, done: false } } }
  });
}

/**
 * The melee attack an opportunity attack uses: a monster's first melee action (else its first close-quarters one),
 * a PC's basic melee attack (else an at-will melee power: limited-use ones can't be used).
 */
export function opportunityItem(actor) {
  const items = [...(actor?.items ?? [])];
  if (actor?.type === "npc") {
    const actions = items.filter(i => i.type === "action" && !isRanged(i));
    return actions.find(i => !isClose(i)) ?? actions[0] ?? null;
  }
  const powers = items.filter(i => i.type === "power");
  return powers.find(i => /melee/i.test(i.name) && /basic/i.test(i.name))
    ?? powers.find(i => /melee/i.test(String(i.system?.range?.value ?? "")) && !isRanged(i) && ["", "at-will"].includes(i.system?.powerUsage?.value ?? ""))
    ?? null;
}

/** false when nothing came of it (no attack, or the attack was called off): the card stays open. */
async function onCardButton(message, action) {
  const data = message.getFlag(MODULE_ID, FLAG_CARD);
  if (!data || data.done) return true;
  if (action === "attack") {
    const threat = fromUuidSync(data.threat);
    const mover = fromUuidSync(data.mover);
    const item = opportunityItem(threat?.actor);
    if (!item) {
      ui.notifications.warn(L("NoAttack", { name: threat?.name ?? "" }));
      return false;
    }
    mover?.object?.setTarget?.(true, { releaseOthers: true, groupSelection: false });
    markNoTrigger(threat.actor);
    try {
      await item.roll();
    } catch (err) {
      takeNoTrigger(threat.actor.uuid);
      throw err;
    }
    if (!(await cardTookMark(threat.actor))) return false;
  }
  await executeAsGM("archmageOADone", { id: message.id, used: action === "attack" });
  return true;
}

/* -------------------------------------------- */
/*  Triggers                                    */
/* -------------------------------------------- */

function onMoveToken(doc, movement, operation) {
  if (!game.user.isActiveGM || !game.combat?.started || doc.parent !== canvas.scene) return;
  if (canvas.grid?.type !== CONST.GRID_TYPES.SQUARE) return;
  if (operation?.[MODULE_ID]?.forced || ["undo", "config"].includes(movement?.method)) return;
  const mover = doc.object;
  if (!mover) return;
  const origin = movement?.origin ?? movement?.passed?.waypoints?.[0];
  (async () => {
    for (const [threat] of provokedAlong(mover, origin, movement?.passed?.waypoints ?? [])) await postCard(threat, mover, "move");
  })().catch(err => error("archmageEngagement: move failed.", err));
}

const disengageWord = () => (game.i18n.has("ARCHMAGE.disengage") ? game.i18n.localize("ARCHMAGE.disengage") : "Disengage").toLowerCase();

async function onMessage(message) {
  if (!game.user.isActiveGM || !game.combat?.started) return;
  const tokenId = message.speaker?.token;
  const token = tokenId ? canvas.tokens.get(tokenId) : null;
  if (!token) return;
  // A ranged attack.
  const itemUuid = message.flags?.archmage?.item;
  if (itemUuid && state.feature?.get("ranged")) {
    const item = fromUuidSync(itemUuid);
    if (isRanged(item)) {
      for (const threat of engagedWith(token)) if (canTakeOpportunity(threat, token)) await postCard(threat, token, "ranged");
    }
    return;
  }
  // A successful disengage check: free from the enemies engaged now, for this turn.
  const roll = message.rolls?.[0];
  if (roll && (message.content ?? "").toLowerCase().includes(disengageWord()) && Number(roll.total) >= 11) {
    const combatant = combatantOf(token);
    if (combatant) await combatant.setFlag(MODULE_ID, "amDisengaged", { turn: turnKey(), from: engagedWith(token).map(t => t.id) });
  }
}

defineFeature({
  id: "archmageEngagement",
  category: "archmage",
  systems: ["archmage"],
  scope: "world",
  defaultEnabled: true,
  settings: {
    ranged: { kind: "boolean", default: true },
    disengageHint: { kind: "boolean", default: true },
    sound: { kind: "boolean", default: true, scope: "client" }
  },

  init() {
    onGMRequest("archmageOADone", async ({ id, used }, senderId) => {
      const message = game.messages.get(id);
      const data = message?.getFlag(MODULE_ID, FLAG_CARD);
      if (!data || data.done || !mayActFor(senderId, fromUuidSync(data.threat)?.actor)) return false;
      await message.setFlag(MODULE_ID, FLAG_CARD, { ...data, done: true, used });
      return true;
    });
  },

  enable(feature) {
    state.feature = feature;
    feature.on("moveToken", onMoveToken);
    mountNoTrigger(feature);
    mountNames(feature);
    feature.on("createChatMessage", message => {
      onMessage(message).catch(err => error("archmageEngagement failed.", err));
    });
    feature.on("renderChatMessageHTML", (message, html) => {
      const data = message.getFlag?.(MODULE_ID, FLAG_CARD);
      if (!data) return;
      const root = html instanceof HTMLElement ? html : html?.[0];
      for (const button of root?.querySelectorAll?.("[data-lucd20-oa]") ?? []) {
        if (data.done) {
          button.disabled = true;
          continue;
        }
        button.addEventListener("click", event => {
          event.preventDefault();
          button.disabled = true;
          onCardButton(message, button.dataset.lucd20Oa).then(done => { if (!done) button.disabled = false; }).catch(err => {
            button.disabled = false;
            error("archmageEngagement: card failed.", err);
          });
        });
      }
      if (data.done) root?.querySelector(".lucd20-am-oa")?.classList.add(data.used ? "lucd20-am-oa-used" : "lucd20-am-oa-passed");
    });
    // The warning while a token is dragged.
    feature.on("lucd20MovementPath", onPath);
    const TokenClass = CONFIG.Token?.objectClass;
    if (typeof TokenClass?.prototype?.findMovementPath === "function") {
      feature.wrap(TokenClass.prototype, "findMovementPath", function (original, waypoints, options) {
        const search = original(waypoints, options);
        onPath(this, search);
        return search;
      });
    }
    // Disengage: how many enemies are engaged.
    const ActorClass = CONFIG.Actor?.documentClass;
    if (typeof ActorClass?.prototype?.rollDisengage === "function") {
      feature.wrap(ActorClass.prototype, "rollDisengage", function (original, ...args) {
        if (state.feature?.get("disengageHint")) {
          const token = this.getActiveTokens?.()?.[0];
          // Players hear only of enemies they can see.
          const count = token ? engagedWith(token).filter(t => game.user.isGM || (!t.document.hidden && t.visible !== false)).length : 0;
          if (count > 0) ui.notifications.info(L("DisengageHint", { count, penalty: Math.max(0, count - 1) }));
        }
        return original(...args);
      });
    }
    for (const hook of ["moveToken", "combatTurnChange", "canvasTearDown"]) feature.on(hook, clear);
    const onKey = event => { if (event.key === "Escape") clear(); };
    window.addEventListener("pointerup", clear, true);
    window.addEventListener("contextmenu", clear, true);
    window.addEventListener("keydown", onKey, true);
    feature.onCleanup(() => {
      window.removeEventListener("pointerup", clear, true);
      window.removeEventListener("contextmenu", clear, true);
      window.removeEventListener("keydown", onKey, true);
      clear();
      state.feature = null;
    });
  }
});

export const _test = { onPath, onMoveToken, onMessage, onCardButton, state, clear };
