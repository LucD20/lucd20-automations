import { MODULE_ID, localize } from "../../core/constants.js";
import { readHP } from "../../core/hp.js";
import { watchDOM } from "../../core/dom-watch.js";
import { trackerAdapters } from "../../core/tracker-adapters.js";

/**
 * Combat Tracker Window, docked style (the default). Modelled on PF2e HUD's
 * tracker (reonZ/pf2e-hud, `src/hud/tracker.ts`), but generic: it works in
 * every system, and systems add what only they know through
 * `core/tracker-adapters.js`.
 *
 * - Not a window: a panel on the screen at the bottom right, against the left
 *   edge of the sidebar (PF2e HUD's place, its right column), above any bottom
 *   band of ours (the 4e HUD). Shown while the viewed combat has combatants
 *   (players: one they can see); gone when it ends. It can be dragged by the
 *   round label; a double-click there puts it back in its place.
 * - Two sizes, per player: full (every combatant, scrolls to keep the current
 *   one in view) and collapsed (the current combatant and the next 1–3).
 * - GM: turn and round buttons, Begin / End, roll all / NPCs, reset; on each
 *   row (on hover) hide, defeated, target, ping. Players: roll their own
 *   initiative, End Turn on their turn, target and ping.
 * - Hidden information: players never get hidden combatants, and HP only for
 *   actors they can observe (adapters can say more, e.g. PF2e hidden names).
 */

const ROOT_ID = "lucd20-tracker";
const GAP = 8;
const STORE = `${MODULE_ID}.tracker`; // localStorage: { collapsed, left, top }

const st = {
  feature: null,
  root: null,
  timer: null,
  stopWatch: null,
  placed: "",
  hoverToken: null,
  drag: null
};

/* -------------------------------------------- */
/*  Small helpers                               */
/* -------------------------------------------- */

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const L = (key, data) => localize(`LUCD20.Tracker.${key}`, data);

function store() {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

function saveStore(changes) {
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...store(), ...changes }));
  } catch {
    /* private mode: not remembered */
  }
}

/** The combat this client's tracker shows. */
function viewedCombat() {
  return ui.combat?.viewed ?? game.combat ?? null;
}

/** Players only get combatants that aren't hidden (and their own). */
function isVisible(combatant) {
  if (game.user.isGM) return true;
  return combatant.visible ?? (!combatant.hidden || combatant.isOwner);
}

function turnsOf(combat) {
  const turns = combat?.turns?.length ? combat.turns : [...(combat?.combatants ?? [])];
  return turns.filter(isVisible);
}

function yielding() {
  return trackerAdapters().some(a => {
    try {
      return !!a.yield?.();
    } catch {
      return false;
    }
  });
}

function shouldShow(combat) {
  return !!combat && turnsOf(combat).length > 0 && !yielding();
}

function canObserve(actor) {
  if (game.user.isGM) return true;
  return !!actor?.testUserPermission?.(game.user, "OBSERVER");
}

function isDefeated(combatant) {
  return !!(combatant.isDefeated ?? combatant.defeated);
}

function hasRolled(combatant) {
  return Number.isFinite(combatant.initiative);
}

/** The first adapter answer that isn't undefined. */
function ask(method, ...args) {
  for (const a of trackerAdapters()) {
    if (typeof a[method] !== "function") continue;
    try {
      const out = a[method](...args);
      if (out !== undefined) return out;
    } catch (err) {
      console.error(`${MODULE_ID} | tracker adapter "${a.id}" (${method}) failed.`, err);
    }
  }
  return undefined;
}

/** Every adapter's HTML, joined. */
function collect(method, ...args) {
  let html = "";
  for (const a of trackerAdapters()) {
    if (typeof a[method] !== "function") continue;
    try {
      html += a[method](...args) ?? "";
    } catch (err) {
      console.error(`${MODULE_ID} | tracker adapter "${a.id}" (${method}) failed.`, err);
    }
  }
  return html;
}

function dispositionColor(combatant) {
  const colors = CONFIG.Canvas?.dispositionColors ?? {};
  const token = combatant.token;
  let value;
  if (combatant.actor?.hasPlayerOwner && colors.PARTY !== undefined) value = colors.PARTY;
  else {
    const d = token?.disposition ?? CONST.TOKEN_DISPOSITIONS?.NEUTRAL ?? 0;
    const name = Object.entries(CONST.TOKEN_DISPOSITIONS ?? {}).find(([, v]) => v === d)?.[0];
    value = colors[name];
  }
  if (value === undefined || value === null) return "#888888";
  const n = Number(value);
  return Number.isFinite(n) ? `#${n.toString(16).padStart(6, "0")}` : String(value);
}

function thumbnail(combatant) {
  const src = combatant.token?.texture?.src;
  const isVideo = src && /\.(webm|mp4|m4v|ogv)$/i.test(src);
  return (!isVideo && src) || combatant.img || combatant.actor?.img || "icons/svg/mystery-man.svg";
}

function healthOf(combatant) {
  const observe = canObserve(combatant.actor);
  const custom = ask("health", combatant, { canObserve: observe });
  if (custom !== undefined) return custom;
  if (!observe) return null;
  const hp = readHP(combatant.actor);
  if (!hp || !hp.max) return null;
  const total = hp.value + (hp.temp || 0);
  const pct = Math.max(0, Math.min(1, hp.value / hp.max));
  return {
    value: total,
    hue: Math.round(pct * 120),
    temp: hp.temp || 0,
    tooltip: `${L("HP")}: ${hp.value}/${hp.max}${hp.temp ? ` (+${hp.temp} ${L("Temp")})` : ""}`
  };
}

/* -------------------------------------------- */
/*  Drawing                                     */
/* -------------------------------------------- */

function button(action, icon, tooltip, extra = "") {
  return `<button type="button" class="lt-btn ${extra}" data-action="${action}" data-tooltip="${esc(tooltip)}" aria-label="${esc(tooltip)}"><i class="${icon}"></i></button>`;
}

/** Rows shown in the collapsed size: the current combatant and the next n. */
function collapsedIds(combat, turns, n) {
  const alive = turns.filter(c => !isDefeated(c) || c.id === combat.combatant?.id);
  if (!combat.started || !combat.combatant) return { ids: alive.slice(0, n + 1).map(c => c.id), wrap: null };
  let start = alive.findIndex(c => c.id === combat.combatant.id);
  if (start < 0) {
    // The current combatant is hidden from this player: start from the next one they see.
    const all = combat.turns ?? [];
    const cur = all.findIndex(c => c.id === combat.combatant.id);
    start = alive.findIndex(c => all.indexOf(c) > cur);
    if (start < 0) start = 0;
  }
  const ids = [];
  let wrap = null;
  for (let i = 0; i <= n && i < alive.length; i++) {
    const idx = (start + i) % alive.length;
    if (i > 0 && idx <= start && wrap === null) wrap = alive[idx].id;
    ids.push(alive[idx].id);
  }
  return { ids, wrap };
}

function rowHTML(combat, combatant, { isGM, collapsed, wrapId, nextIds }) {
  const isCurrent = !!combat.started && combat.combatant?.id === combatant.id;
  const defeated = isDefeated(combatant);
  const token = combatant.token;
  const name = (!isGM && ask("name", combatant)) || combatant.name;
  const rolled = hasRolled(combatant);
  const health = healthOf(combatant);
  const targeted = !!token && [...(game.user.targets ?? [])].some(t => (t.document ?? t)?.id === token.id);
  const others = [...(token?.object?.targeted ?? [])].filter(u => u !== game.user && u.id !== game.user.id);

  const css = ["lt-row"];
  if (isCurrent) css.push("active");
  if (defeated) css.push("defeated");
  if (combatant.hidden) css.push("lt-hidden");
  if (combatant.isOwner) css.push("mine");
  if (collapsed && nextIds.has(combatant.id)) css.push("next");
  if (wrapId === combatant.id) css.push("lt-wrap");

  let side = "";
  if (rolled) side += `<span class="lt-init" data-tooltip="${esc(L("Initiative"))}">${Math.floor(combatant.initiative)}</span>`;
  else if (combatant.isOwner) side += `<button type="button" class="lt-roll" data-action="roll" data-tooltip="${esc(L("Roll"))}" aria-label="${esc(L("Roll"))}"></button>`;
  else side += `<span class="lt-roll lt-roll-off"></span>`;
  if (health) {
    const hue = Number.isFinite(health.hue) ? health.hue : 120;
    side += `<span class="lt-hp${health.temp ? " temp" : ""}" style="--lt-hue:${hue}" data-tooltip="${esc(health.tooltip ?? "")}">${esc(health.value)}<i class="fa-solid fa-heart"></i></span>`;
  }

  const canPing = !!token && token.parent?.id === canvas?.scene?.id;
  let controls = "";
  if (isGM) {
    controls += button("toggleHidden", "fa-solid fa-eye-slash", combatant.hidden ? L("Show") : L("Hide"), combatant.hidden ? "on" : "");
    controls += button("toggleDefeated", "fa-solid fa-skull", defeated ? L("Undefeat") : L("Defeat"), defeated ? "on" : "");
  }
  if (token) controls += button("toggleTarget", "fa-solid fa-crosshairs", L("Target"), targeted ? "on" : "");
  if (canPing) controls += button("ping", "fa-solid fa-signal-stream", L("Ping"));

  const extras = collect("row", combatant, { isGM, isCurrent });
  const dots = others.map(u => `<span class="lt-dot" style="--lt-user:${esc(u.color?.css ?? u.color ?? "#fff")}" data-tooltip="${esc(u.name)}"></span>`).join("");

  return `<li class="${css.join(" ")}" data-combatant-id="${esc(combatant.id)}" style="--lt-color:${esc(dispositionColor(combatant))}">
    <div class="lt-avatar"><img src="${esc(thumbnail(combatant))}" alt="">${defeated ? `<i class="lt-dead fa-solid fa-skull"></i>` : ""}<span class="lt-dots">${dots}</span></div>
    <div class="lt-main">
      <div class="lt-name">${esc(name)}</div>
      <div class="lt-sub"><span class="lt-extras">${extras}</span><span class="lt-controls">${controls}</span></div>
    </div>
    <div class="lt-side">${side}</div>
  </li>`;
}

function html(combat, collapsed) {
  const isGM = game.user.isGM;
  const turns = turnsOf(combat);
  const n = Math.max(1, Math.min(3, Number(st.feature?.get("collapsedNext")) || 2));
  let shown = turns;
  let wrapId = null;
  const nextIds = new Set();
  if (collapsed) {
    const { ids, wrap } = collapsedIds(combat, turns, n);
    wrapId = wrap;
    const order = new Map(ids.map((id, i) => [id, i]));
    shown = turns.filter(c => order.has(c.id)).sort((a, b) => order.get(a.id) - order.get(b.id));
    for (const id of ids) if (id !== combat.combatant?.id || !combat.started) nextIds.add(id);
    if (!combat.started && ids.length) nextIds.delete(ids[0]);
  }
  const started = !!combat.started;
  const round = started ? L("Round", { round: combat.round }) : L("NotStarted");
  const mine = combat.combatant?.isOwner;
  const canRollMine = turns.some(c => c.isOwner && !hasRolled(c));
  const canRollNPC = turns.some(c => !hasRolled(c) && !c.actor?.hasPlayerOwner);

  let head = "";
  if (isGM && !collapsed) {
    head = started
      ? `<header class="lt-head">${button("previousRound", "fa-solid fa-backward-step", L("PrevRound"))}${button("previousTurn", "fa-solid fa-arrow-left", L("PrevTurn"))}<button type="button" class="lt-title-btn" data-action="endCombat">${esc(L("End"))}</button>${button("nextTurn", "fa-solid fa-arrow-right", L("NextTurn"))}${button("nextRound", "fa-solid fa-forward-step", L("NextRound"))}</header>`
      : `<header class="lt-head"><button type="button" class="lt-title-btn begin" data-action="startCombat">${esc(L("Begin"))}</button></header>`;
  }

  let left = "";
  let right = "";
  if (isGM && !collapsed) {
    left += button("rollAll", "fa-solid fa-users", L("RollAll"), turns.some(c => !hasRolled(c)) ? "" : "off");
    left += button("rollNPC", "fa-solid fa-users-gear", L("RollNPC"), canRollNPC ? "" : "off");
    left += button("resetAll", "fa-solid fa-rotate-left", L("Reset"));
  } else if (isGM) {
    left += started ? button("previousTurn", "fa-solid fa-arrow-left", L("PrevTurn")) : button("startCombat", "fa-solid fa-play", L("Begin"));
  } else if (canRollMine) {
    left += button("rollMine", "fa-solid fa-dice-d20", L("RollMine"));
  }
  if (isGM && collapsed && started) right += button("nextTurn", "fa-solid fa-arrow-right", L("NextTurn"));
  if (!isGM && started && mine) right += button("nextTurn", "fa-solid fa-hourglass-end", L("EndTurn"), "end-turn");
  right += `<span class="encounter-controls lt-ext"></span>`;
  right += button("toggleCollapsed", collapsed ? "fa-solid fa-up-right-and-down-left-from-center" : "fa-solid fa-down-left-and-up-right-to-center", collapsed ? L("Expand") : L("Collapse"), "lt-size");

  const footer = collect("footer", combat, { isGM });
  return `${head}<ol class="lt-list">${shown.map(c => rowHTML(combat, c, { isGM, collapsed, wrapId, nextIds })).join("")}</ol>
    <footer class="lt-foot"><span class="lt-group">${left}</span><span class="lt-round" data-tooltip="${esc(L("DragHint"))}">${footer}<span class="lt-round-text">${esc(round)}</span></span><span class="lt-group lt-right">${right}</span></footer>`;
}

function render() {
  st.timer = null;
  if (!st.feature?.active) return;
  const combat = viewedCombat();
  if (!shouldShow(combat)) {
    unmount();
    return;
  }
  mount();
  const collapsed = !!store().collapsed;
  const list = st.root.querySelector(".lt-list");
  const scroll = list?.scrollTop ?? 0;
  st.root.classList.toggle("collapsed", collapsed);
  st.root.classList.toggle("is-gm", game.user.isGM);
  st.root.dataset.combatId = combat.id;
  st.root.innerHTML = html(combat, collapsed);
  for (const a of trackerAdapters()) {
    try {
      a.bind?.(st.root, combat);
    } catch (err) {
      console.error(`${MODULE_ID} | tracker adapter "${a.id}" (bind) failed.`, err);
    }
  }
  Hooks.callAll("lucd20.renderTracker", st.root, combat);
  place(true);
  const newList = st.root.querySelector(".lt-list");
  if (newList) {
    newList.scrollTop = scroll;
    if (!collapsed) {
      const active = newList.querySelector(".lt-row.active");
      if (active && newList.scrollHeight > newList.clientHeight) {
        const top = active.offsetTop - newList.offsetTop;
        if (top < newList.scrollTop || top + active.offsetHeight > newList.scrollTop + newList.clientHeight) {
          newList.scrollTop = top - newList.clientHeight / 2 + active.offsetHeight / 2;
        }
      }
    }
  }
}

export function scheduleRender() {
  if (st.timer) return;
  st.timer = setTimeout(render, 30);
}

/* -------------------------------------------- */
/*  Placement                                   */
/* -------------------------------------------- */

function mount() {
  if (st.root?.isConnected) return;
  st.root = document.createElement("section");
  st.root.id = ROOT_ID;
  st.root.className = "lucd20-tracker";
  st.root.dataset.tooltipDirection = "LEFT";
  (document.getElementById("interface") ?? document.body).append(st.root);
  st.root.addEventListener("click", onClick);
  st.root.addEventListener("dblclick", onDblClick);
  st.root.addEventListener("pointerover", onHover);
  st.root.addEventListener("pointerleave", () => hoverToken(null));
  st.root.addEventListener("pointerdown", onDragStart);
  document.getElementById("interface")?.classList.add("lucd20-tracker-on");
  st.placed = "";
}

function unmount() {
  hoverToken(null);
  st.root?.remove();
  st.root = null;
  st.placed = "";
  document.getElementById("interface")?.classList.remove("lucd20-tracker-on");
  document.getElementById("interface")?.style.removeProperty("--lucd20-tracker-h");
}

/** Where the docked tracker goes: bottom right, left of the sidebar, above our bottom bands. */
function anchor(width, height) {
  const sidebar = document.getElementById("sidebar");
  const sideLeft = sidebar?.getBoundingClientRect().left || window.innerWidth;
  const rightEdge = Math.min(window.innerWidth, sideLeft) - GAP;
  const left = rightEdge - width;
  let bottom = window.innerHeight - GAP;
  for (const band of document.querySelectorAll("#lucd20-hud4e, [data-lucd20-band]")) {
    const r = band.getBoundingClientRect();
    if (!r.height || !r.width) continue;
    if (r.left < rightEdge && r.right > left && r.top < bottom) bottom = Math.min(bottom, r.top - GAP);
  }
  return { left, top: bottom - height, bottom };
}

function place(force = false) {
  const root = st.root;
  if (!root?.isConnected) return;
  const width = root.offsetWidth;
  const height = root.offsetHeight;
  const saved = store();
  let pos;
  if (Number.isFinite(saved.left) && Number.isFinite(saved.top)) {
    pos = {
      left: Math.max(0, Math.min(window.innerWidth - width, saved.left)),
      top: Math.max(0, Math.min(window.innerHeight - height, saved.top))
    };
    root.classList.add("moved");
    // Grows downward from where it was put.
    const key = `m${pos.left},${pos.top}`;
    if (!force && key === st.placed) return;
    st.placed = key;
    Object.assign(root.style, { left: `${Math.round(pos.left)}px`, top: `${Math.round(pos.top)}px`, bottom: "", maxHeight: `${Math.max(120, window.innerHeight - pos.top - GAP)}px` });
  } else {
    pos = anchor(width, height);
    root.classList.remove("moved");
    const key = `a${pos.left},${pos.bottom}`;
    if (!force && key === st.placed) return;
    st.placed = key;
    // Anchored by its bottom: grows upward as rows are added.
    Object.assign(root.style, { left: `${Math.round(pos.left)}px`, top: "", bottom: `${Math.round(window.innerHeight - pos.bottom)}px`, maxHeight: `${Math.max(120, pos.bottom - GAP)}px` });
  }
  document.getElementById("interface")?.style.setProperty("--lucd20-tracker-h", `${height + GAP}px`);
}

function onDragStart(event) {
  const handle = event.target.closest(".lt-round");
  if (!handle || event.button !== 0) return;
  const rect = st.root.getBoundingClientRect();
  st.drag = { dx: event.clientX - rect.left, dy: event.clientY - rect.top, moved: false };
  const move = ev => {
    if (!st.drag) return;
    const left = ev.clientX - st.drag.dx;
    const top = ev.clientY - st.drag.dy;
    if (!st.drag.moved && Math.hypot(left - rect.left, top - rect.top) < 4) return;
    st.drag.moved = true;
    Object.assign(st.root.style, { left: `${left}px`, top: `${top}px`, bottom: "" });
  };
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    if (st.drag?.moved) {
      const r = st.root.getBoundingClientRect();
      saveStore({ left: Math.round(r.left), top: Math.round(r.top) });
      place(true);
    }
    st.drag = null;
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

/* -------------------------------------------- */
/*  Actions                                     */
/* -------------------------------------------- */

function combatantOf(el) {
  const id = el.closest("[data-combatant-id]")?.dataset.combatantId;
  return id ? viewedCombat()?.combatants?.get(id) ?? null : null;
}

function tokenObject(combatant) {
  const t = combatant?.token?.object;
  return t && t.visible !== false && combatant.token.parent?.id === canvas?.scene?.id ? t : null;
}

function hoverToken(token) {
  if (st.hoverToken === token) return;
  try {
    if (st.hoverToken && st.hoverToken.hover !== false) st.hoverToken._onHoverOut?.(new PointerEvent("pointerleave"));
  } catch {
    /* token gone */
  }
  st.hoverToken = token;
  try {
    token?._onHoverIn?.(new PointerEvent("pointerenter"), { hoverOutOthers: true });
  } catch {
    /* not drawn */
  }
}

function onHover(event) {
  const row = event.target.closest(".lt-row");
  hoverToken(row ? tokenObject(combatantOf(row)) : null);
}

async function toggleDefeated(combatant) {
  const defeated = !isDefeated(combatant);
  await combatant.update({ defeated });
  const id = CONFIG.specialStatusEffects?.DEFEATED;
  if (id && combatant.actor?.toggleStatusEffect) await combatant.actor.toggleStatusEffect(id, { overlay: true, active: defeated });
}

async function onClick(event) {
  const btn = event.target.closest("[data-action]");
  const combat = viewedCombat();
  if (!combat) return;
  if (!btn) {
    // A click on a row: select its token and look at it.
    const row = event.target.closest(".lt-row");
    if (!row || event.target.closest(".lt-extras")) return;
    const combatant = combatantOf(row);
    const token = tokenObject(combatant);
    if (!token) return;
    if (combatant.isOwner) token.control?.({ releaseOthers: !event.shiftKey });
    canvas.animatePan?.(token.center);
    return;
  }
  if (btn.closest(".lt-extras")) return; // adapters handle their own buttons
  event.preventDefault();
  event.stopPropagation();
  const action = btn.dataset.action;
  const combatant = combatantOf(btn);
  try {
    switch (action) {
      case "toggleCollapsed":
        saveStore({ collapsed: !store().collapsed });
        return render();
      case "startCombat": return await combat.startCombat();
      case "endCombat": return await combat.endCombat();
      case "previousRound": return await combat.previousRound();
      case "previousTurn": return await combat.previousTurn();
      case "nextTurn": return await combat.nextTurn();
      case "nextRound": return await combat.nextRound();
      case "rollAll": return await combat.rollAll();
      case "rollNPC": return await combat.rollNPC();
      case "resetAll": return await combat.resetAll();
      case "rollMine": {
        const ids = turnsOf(combat).filter(c => c.isOwner && !hasRolled(c)).map(c => c.id);
        return ids.length ? await combat.rollInitiative(ids) : undefined;
      }
      case "roll": return combatant ? await combat.rollInitiative([combatant.id]) : undefined;
      case "toggleHidden": return combatant ? await combatant.update({ hidden: !combatant.hidden }) : undefined;
      case "toggleDefeated": return combatant ? await toggleDefeated(combatant) : undefined;
      case "toggleTarget": {
        const token = tokenObject(combatant);
        if (!token) return ui.notifications?.warn(L("NotVisible"));
        const targeted = [...(game.user.targets ?? [])].includes(token);
        return token.setTarget?.(!targeted, { releaseOthers: !event.shiftKey });
      }
      case "ping": {
        const token = tokenObject(combatant);
        if (!token) return ui.notifications?.warn(L("NotVisible"));
        return canvas.ping?.(token.center);
      }
    }
  } catch (err) {
    console.error(`${MODULE_ID} | Combat tracker: "${action}" failed.`, err);
  }
}

function onDblClick(event) {
  if (event.target.closest(".lt-round")) {
    // Back to its docked place.
    saveStore({ left: null, top: null });
    return place(true);
  }
  if (event.target.closest("[data-action], .lt-extras")) return;
  const combatant = combatantOf(event.target);
  const actor = combatant?.actor;
  if (actor && canObserve(actor)) actor.sheet?.render(true);
}

/* -------------------------------------------- */
/*  Start / stop                                */
/* -------------------------------------------- */

const HOOKS = [
  "createCombat", "updateCombat", "deleteCombat", "combatStart", "combatTurn", "combatRound",
  "createCombatant", "updateCombatant", "deleteCombatant",
  "targetToken", "canvasReady", "renderEncounterTracker", "renderCombatTracker"
];

function involves(doc) {
  const combat = viewedCombat();
  if (!combat || !st.root) return false;
  const id = doc?.id;
  return [...(combat.combatants ?? [])].some(c => c.actorId === id || c.tokenId === id || c.actor?.id === id);
}

export function startHud(feature) {
  st.feature = feature;
  for (const hook of HOOKS) feature.on(hook, scheduleRender);
  for (const a of trackerAdapters()) for (const hook of a.hooks ?? []) feature.on(hook, scheduleRender);
  feature.on("updateActor", actor => involves(actor) && scheduleRender());
  feature.on("updateToken", token => involves(token) && scheduleRender());
  for (const hook of ["createActiveEffect", "deleteActiveEffect", "createItem", "deleteItem"]) {
    feature.on(hook, doc => involves(doc?.parent) && scheduleRender());
  }
  feature.on("hoverToken", (token, hovered) => {
    const id = token?.combatant?.id ?? token?.document?.combatant?.id;
    for (const row of st.root?.querySelectorAll(".lt-row") ?? []) row.classList.toggle("hovered", !!hovered && row.dataset.combatantId === id);
  });
  const onResize = () => place();
  window.addEventListener("resize", onResize);
  // Foundry and other modules move things around (sidebar collapse, the 4e HUD,
  // PF2e HUD's tracker appearing): re-check the place and whether to yield.
  st.stopWatch = watchDOM("lucd20-tracker", () => {
    const show = shouldShow(viewedCombat());
    if (!!st.root !== show) return scheduleRender();
    if (st.root && !st.drag) place();
  });
  feature.onCleanup(() => {
    window.removeEventListener("resize", onResize);
    st.stopWatch?.();
    st.stopWatch = null;
    clearTimeout(st.timer);
    st.timer = null;
    unmount();
  });
  scheduleRender();
}
