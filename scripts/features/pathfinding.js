import { MODULE_ID, localize } from "../core/constants.js";
import { defineFeature } from "../core/registry.js";

/**
 * Pathfinding (replaces Wayfinder). Square grids only (Q27).
 *
 * While dragging a token, Foundry's ruler shows the cheapest route around
 * walls and closed doors instead of a straight line; your own waypoints are
 * kept and each leg is routed. One wrap: `findMovementPath` on the token
 * class (V14's async { result, promise, cancel } contract, as Wayfinder uses).
 *
 * Cost of a route (owner's rules, Q29):
 * - steps per the scene's diagonal rule (PF2e 5/10/5 included);
 * - difficult terrain (regions with a movement-cost behaviour) costs what it
 *   costs, so a route around it wins when it's better — hold **T** while
 *   dragging to ignore terrain;
 * - squares next to a visible enemy count as threatened (no reach or
 *   reaction checks, on purpose): while **Ctrl** is held (was Q), passing through them
 *   costs extra, so a route around them wins when there is one (v0.39.0, the
 *   owner: dodging is the exception, so it is the one that needs the key;
 *   before, Q switched it off). The destination itself is never penalised.
 * - v0.99.0 (owner: "pathfinding in 4e is very awkward, zigzagging"): of routes that cost the same, the
 *   one with the fewest turns wins (few straight legs instead of a staircase). With 4e's diagonals (each costs 1) many routes
 *   tie, and the search used to keep whichever it met first. Ctrl is also read from mouse / key events (not
 *   only Foundry's keyboard list), and while it is held the hint says when no route avoids the enemies.
 * - squares an enemy stands on are closed (PF2e and D&D 4e do not let you walk through enemies);
 *   passing diagonally between two enemies stays possible;
 * - Players only route through explored or currently visible areas (Q28),
 *   so a route can't reveal unexplored corridors. The GM routes anywhere.
 *
 * Off on gridless/hex scenes and when Foundry asks to ignore walls. When it
 * asks to ignore cost (it does for the GM), walls still count, terrain doesn't.
 * Per-player toggle in Token controls (Q26), on by default.
 * Plain JavaScript A* (binary heap); walls in a bucket grid rebuilt when
 * walls change. Wayfinder (MIT) was the reference for the contract.
 */

const ACTIVE_KEY = "pathfindingActive";
const THREAT_COST = 4; // extra squares for stepping through a threatened square
// v0.47.3 (owner): even without Q, of two routes of the same length take the one that leaves fewer squares
// next to an enemy (leaving one is what provokes). Far below any real difference in length.
const LEAVE_COST = 0.01;
// v0.99.0: each change of direction costs this much. Only breaks ties (a route's turns stay far below
// LEAVE_COST): of routes that cost the same, the one with the fewest turns, drawn as few straight legs.
const TURN_COST = 1e-4;
const NO_DIR = 8; // the start: no direction yet
const MAX_NODES = 400000;
const state = { feature: null, versions: 0, context: null, logged: new Set(), provokes: 0 };

/* -------------------------------------------- */
/*  Small helpers                               */
/* -------------------------------------------- */

const keyDown = code => !!game.keyboard?.downKeys?.has?.(code);
/** v0.75.1 (owner): Ctrl (Cmd on a Mac) held while dragging keeps away from enemies (was Q). */
const AVOID_KEYS = ["ControlLeft", "ControlRight", "MetaLeft", "MetaRight"];
/** v0.99.0: Ctrl as the last mouse / key event saw it (owner: Ctrl did nothing in Foundry, hint or not). */
const modifier = { ctrl: false };
const avoidDown = () => modifier.ctrl || AVOID_KEYS.some(keyDown);

/** Tell other features which path a token is about to take (hook `lucd20MovementPath`: token, search). */
function announce(token, search) {
  Hooks.callAll("lucd20MovementPath", token, search);
  showHint();
  return search;
}

/**
 * "Hold Ctrl to go around enemies", just above the macro bar while a token is being dragged. Shown by
 * each path search of a drag and taken away when the drag ends (or a few seconds after the last one).
 */
function showHint() {
  if (!isActive() || !state.feature.get("avoidThreats") || !state.feature.get("dragHint")) return hideHint();
  let hint = document.querySelector(".lucd20-drag-hint");
  if (!hint) {
    hint = document.createElement("div");
    hint.className = "lucd20-drag-hint";
    hint.innerHTML = `<kbd>Ctrl</kbd><span>${localize("LUCD20.Pathfinding.HintQ")}</span>`;
    document.body.append(hint);
  }
  const bar = (document.getElementById("lucd20-hud4e") ?? document.getElementById("hotbar"))?.getBoundingClientRect();
  hint.style.bottom = `${bar?.height ? Math.max(8, window.innerHeight - bar.top + 8) : 90}px`;
  const on = avoidDown();
  hint.classList.toggle("is-on", on);
  // While Ctrl is held: say so when the route found still leaves squares next to an enemy.
  const stuck = on && state.provokes > 0;
  hint.classList.toggle("is-stuck", stuck);
  let note = hint.querySelector(".lucd20-drag-hint-note");
  if (stuck) {
    if (!note) hint.append(note = Object.assign(document.createElement("span"), { className: "lucd20-drag-hint-note" }));
    note.textContent = localize("LUCD20.Pathfinding.NoWayAround", { n: state.provokes });
  } else note?.remove();
  clearTimeout(state.hintTimer);
  state.hintTimer = setTimeout(hideHint, 6000);
}

function hideHint() {
  clearTimeout(state.hintTimer);
  document.querySelector(".lucd20-drag-hint")?.remove();
}

function isActive() {
  return state.feature?.active && game.settings.get(MODULE_ID, ACTIVE_KEY);
}

function squareGrid() {
  const grid = canvas?.grid;
  if (!grid || grid.isGridless) return false;
  if (grid.isSquare !== undefined) return grid.isSquare;
  return grid.type === CONST.GRID_TYPES?.SQUARE;
}

class Heap {
  constructor() {
    this.items = [];
  }
  get size() {
    return this.items.length;
  }
  push(item) {
    const a = this.items;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

/**
 * Does the move p→q touch wall c = [x0, y0, x1, y1] at all? Inclusive on
 * purpose (v0.28.6): a wall running exactly through a square's centre, or
 * along the move, blocks too. Used when Foundry's own test isn't available.
 */
function segmentsCross(p, q, c) {
  const a = { x: c[0], y: c[1] };
  const b = { x: c[2], y: c[3] };
  const o = (p1, p2, p3) => {
    const v = (p2.x - p1.x) * (p3.y - p1.y) - (p2.y - p1.y) * (p3.x - p1.x);
    return Math.abs(v) < 1e-9 ? 0 : Math.sign(v);
  };
  const on = (p1, p2, r) => Math.min(p1.x, p2.x) - 1e-9 <= r.x && r.x <= Math.max(p1.x, p2.x) + 1e-9 && Math.min(p1.y, p2.y) - 1e-9 <= r.y && r.y <= Math.max(p1.y, p2.y) + 1e-9;
  const d1 = o(a, b, p);
  const d2 = o(a, b, q);
  const d3 = o(p, q, a);
  const d4 = o(p, q, b);
  if (d1 !== d2 && d3 !== d4) return true;
  return (d1 === 0 && on(a, b, p)) || (d2 === 0 && on(a, b, q)) || (d3 === 0 && on(p, q, a)) || (d4 === 0 && on(p, q, b));
}

/* -------------------------------------------- */
/*  What the search needs (cached per drag)     */
/* -------------------------------------------- */

function wallIndex(size) {
  const buckets = new Map();
  const M = CONST.WALL_MOVEMENT_TYPES ?? { NONE: 0 };
  const S = CONST.WALL_DOOR_STATES ?? { OPEN: 1 };
  for (const wall of canvas.walls?.placeables ?? []) {
    const d = wall.document;
    if (d.move === M.NONE) continue;
    if (d.door && d.ds === S.OPEN) continue;
    const c = d.c;
    const [i0, i1] = [Math.floor(Math.min(c[0], c[2]) / size), Math.floor(Math.max(c[0], c[2]) / size)];
    const [j0, j1] = [Math.floor(Math.min(c[1], c[3]) / size), Math.floor(Math.max(c[1], c[3]) / size)];
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = `${i},${j}`;
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push(c);
    }
  }
  // Foundry's own collision test, when there is one: then the route agrees
  // exactly with what Foundry blocks (doors, levels, one-way walls …).
  const backend = CONFIG.Canvas?.polygonBackends?.move;
  const foundryTest = typeof backend?.testCollision === "function"
    ? (p, q) => {
        try {
          return !!backend.testCollision(p, q, { type: "move", mode: "any" });
        } catch {
          return null;
        }
      }
    : null;
  return (p, q) => {
    // Only ask when a wall is near: most moves have none, which keeps it fast.
    const [i0, i1] = [Math.floor(Math.min(p.x, q.x) / size) - 1, Math.floor(Math.max(p.x, q.x) / size) + 1];
    const [j0, j1] = [Math.floor(Math.min(p.y, q.y) / size) - 1, Math.floor(Math.max(p.y, q.y) / size) + 1];
    const near = [];
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const c of buckets.get(`${i},${j}`) ?? []) near.push(c);
    if (!near.length) return false;
    const mine = near.some(c => segmentsCross(p, q, c));
    const theirs = foundryTest?.(p, q);
    return theirs === null || theirs === undefined ? mine : theirs || mine;
  };
}

/** Movement cost multiplier of a region behaviour, or 1. */
function behaviourCost(behaviour, action) {
  if (behaviour.disabled) return 1;
  const sys = behaviour.system ?? {};
  if (/movementcost/i.test(behaviour.type ?? "")) {
    const d = sys.difficulties ?? {};
    const v = Number(d[action] ?? d.walk ?? Math.max(1, ...Object.values(d).map(Number).filter(Number.isFinite)));
    return Number.isFinite(v) && v > 1 ? v : 1;
  }
  // System behaviours (e.g. PF2e environments) that mark difficult terrain.
  if (sys.difficult === true || sys.difficultTerrain === true) return sys.greater ? 3 : 2;
  if (typeof sys.terrain === "string" && /difficult/i.test(sys.terrain)) return /greater/i.test(sys.terrain) ? 3 : 2;
  return 1;
}

function terrainGrid(doc, size) {
  const costs = new Map();
  const action = doc.movementAction ?? "walk";
  for (const region of canvas.regions?.placeables ?? canvas.scene?.regions ?? []) {
    const rdoc = region.document ?? region;
    const mult = Math.max(1, ...[...(rdoc.behaviors ?? [])].map(b => behaviourCost(b, action)));
    if (mult <= 1) continue;
    const bounds = region.bounds ?? rdoc.bounds;
    if (!bounds) continue;
    const elevation = doc.elevation ?? 0;
    for (let x = Math.floor(bounds.x / size) * size; x < bounds.x + bounds.width; x += size) {
      for (let y = Math.floor(bounds.y / size) * size; y < bounds.y + bounds.height; y += size) {
        const point = { x: x + size / 2, y: y + size / 2, elevation };
        let inside = false;
        try {
          inside = region.testPoint?.(point, elevation) ?? rdoc.testPoint?.(point) ?? false;
        } catch {
          inside = false;
        }
        if (!inside) continue;
        const o = gridOrigin();
        const k = `${Math.floor((x + size / 2 - o.x) / size)},${Math.floor((y + size / 2 - o.y) / size)}`;
        costs.set(k, Math.max(costs.get(k) ?? 1, mult));
      }
    }
  }
  return costs;
}

function isDown(token) {
  const statuses = token.actor?.statuses;
  return !!(statuses?.has?.("dead") || statuses?.has?.("unconscious") || token.combatant?.isDefeated);
}

/**
 * Squares of visible enemies, grown by `margin` squares (only tokens this user can see: nothing
 * leaks). margin 1 = the squares next to them (threatened); margin 0 = the squares they stand on.
 */
function enemyGrid(mover, size, margin) {
  const set = new Set();
  const D = CONST.TOKEN_DISPOSITIONS ?? { FRIENDLY: 1, HOSTILE: -1 };
  const mine = mover.document.disposition;
  const enemy = mine === D.FRIENDLY ? D.HOSTILE : mine === D.HOSTILE ? D.FRIENDLY : null;
  if (enemy === null) return set;
  for (const t of canvas.tokens?.placeables ?? []) {
    if (t === mover || !t.visible || t.document.disposition !== enemy || isDown(t)) continue;
    const o = gridOrigin();
    const i0 = Math.round((t.document.x - o.x) / size);
    const j0 = Math.round((t.document.y - o.y) / size);
    const w = Math.max(1, Math.round(t.document.width));
    const h = Math.max(1, Math.round(t.document.height));
    for (let i = i0 - margin; i < i0 + w + margin; i++) for (let j = j0 - margin; j < j0 + h + margin; j++) set.add(`${i},${j}`);
  }
  return set;
}

const threatGrid = (mover, size) => enemyGrid(mover, size, 1);

/** Players: is this point explored (fog) or visible right now? */
function exploredTester() {
  const visible = p => {
    try {
      return !!canvas.visibility?.testVisibility?.(p, { tolerance: 2 });
    } catch {
      return false;
    }
  };
  if (game.user.isGM || !state.feature?.get("exploredOnly")) return () => true;
  const fog = canvas.fog;
  const exploration = fog?.fogExploration ?? canvas.scene?.fog?.exploration ?? canvas.scene?.fogExploration;
  const tokenVision = canvas.visibility?.tokenVision ?? canvas.scene?.tokenVision;
  if (!exploration || !tokenVision) return () => true;
  if (typeof fog?.isPointExplored === "function") return p => fog.isPointExplored(p) || visible(p);
  // Read the explored texture once (same approach as Wayfinder).
  try {
    const sprite = fog.sprite;
    const renderer = canvas.app.renderer;
    const Canvas = foundry.canvas?.Canvas;
    const rt = Canvas?.getRenderTexture
      ? Canvas.getRenderTexture({ clearColor: [0, 0, 0, 1], textureConfiguration: fog.textureConfiguration })
      : PIXI.RenderTexture.create({ width: sprite.width, height: sprite.height });
    renderer.render(sprite, { renderTexture: rt, transform: new PIXI.Matrix(1, 0, 0, 1, -sprite.x, -sprite.y) });
    const pixels = renderer.extract.pixels(rt);
    const width = rt.realWidth ?? Math.round(rt.width * rt.resolution);
    const height = rt.realHeight ?? Math.round(rt.height * rt.resolution);
    rt.destroy(true);
    const rect = canvas.dimensions.sceneRect;
    const res = width / rect.width;
    return p => {
      const x = Math.floor((p.x - rect.x) * res);
      const y = Math.floor((p.y - rect.y) * res);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
        if (pixels[(yy * width + xx) * 4] > 0) return true;
      }
      return visible(p);
    };
  } catch (err) {
    console.warn(`${MODULE_ID} | Pathfinding: could not read explored areas, using what's visible now.`, err);
    return visible;
  }
}

/** Where the grid's square (0, 0) starts, per Foundry (0, 0 on every scene we've seen). */
function gridOrigin() {
  try {
    const p = canvas.grid.getTopLeftPoint?.({ i: 0, j: 0 });
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) return { x: p.x, y: p.y };
  } catch {
    /* fall through */
  }
  return { x: 0, y: 0 };
}

function context(token, { ignoreCost = false } = {}) {
  const size = canvas.grid.size;
  const flags = `${avoidDown()}|${keyDown("KeyT")}|${ignoreCost}`;
  const key = `${canvas.scene?.id}|${token.id}|${state.versions}|${flags}`;
  const now = Date.now();
  if (state.context?.key === key && now - state.context.time < 1500) return state.context;
  const feature = state.feature;
  state.context = {
    key,
    time: now,
    size,
    blocked: wallIndex(size),
    wallHits: new Map(),
    terrain: feature.get("avoidTerrain") && !keyDown("KeyT") && !ignoreCost ? terrainGrid(token.document, size) : new Map(),
    threats: feature.get("avoidThreats") && avoidDown() ? threatGrid(token, size) : new Set(),
    near: threatGrid(token, size), // squares next to a visible enemy, for the tie-break
    // Squares enemies stand on cannot be walked through (PF2e, D&D 4e). Slipping diagonally between
    // two of them stays possible: only the squares themselves are closed.
    enemies: feature.get("aroundEnemies") ? enemyGrid(token, size, 0) : new Set(),
    explored: exploredTester(),
    rect: canvas.dimensions.sceneRect,
    origin: gridOrigin()
  };
  return state.context;
}

/* -------------------------------------------- */
/*  A*                                          */
/* -------------------------------------------- */

function diagonalRule() {
  const D = CONST.GRID_DIAGONALS ?? {};
  const rule = canvas.grid.diagonals;
  if (rule === D.ALTERNATING_1) return (odd) => (odd ? 2 : 1);
  if (rule === D.ALTERNATING_2) return (odd) => (odd ? 1 : 2);
  if (rule === D.EXACT || rule === D.APPROXIMATE) return () => Math.SQRT2;
  if (rule === D.RECTILINEAR || rule === D.MANHATTAN) return () => 2;
  if (rule === D.ILLEGAL) return null;
  return () => 1;
}

/**
 * Cheapest route from cell `from` to cell `to` for a w×h token. Returns cells
 * or null. v0.28.4: typed arrays and per-square caches instead of string keys
 * (big older scenes ran past the old 60 000-step limit and fell back to
 * Foundry's straight line).
 */
function route(ctx, from, to, w, h, startOdd) {
  const { size, rect, origin } = ctx;
  const diag = diagonalRule();
  const minI = Math.floor((rect.x - origin.x) / size);
  const minJ = Math.floor((rect.y - origin.y) / size);
  const maxI = Math.floor((rect.x + rect.width - origin.x) / size) - w;
  const maxJ = Math.floor((rect.y + rect.height - origin.y) / size) - h;
  const inside = (i, j) => i >= minI && j >= minJ && i <= maxI && j <= maxJ;
  if (!inside(from.i, from.j) || !inside(to.i, to.j)) return null;
  const cols = maxI - minI + 1;
  const rows = maxJ - minJ + 1;
  const cellCount = cols * rows;
  const idx = (i, j) => (j - minJ) * cols + (i - minI);
  const centre = (i, j) => ({ x: origin.x + (i + w / 2) * size, y: origin.y + (j + h / 2) * size });

  // Per-square terrain multiplier and threat flag for this footprint.
  const footMult = new Float32Array(cellCount).fill(1);
  const footThreat = new Uint8Array(cellCount);
  const spread = (map, write) => {
    for (const [key, value] of map instanceof Map ? map : [...map].map(k => [k, 1])) {
      const [ci, cj] = key.split(",").map(Number);
      // Every top-left position whose footprint covers this square.
      for (let i = ci - w + 1; i <= ci; i++) for (let j = cj - h + 1; j <= cj; j++) if (inside(i, j)) write(idx(i, j), value);
    }
  };
  spread(ctx.terrain, (k, v) => (footMult[k] = Math.max(footMult[k], v)));
  spread(ctx.threats, k => (footThreat[k] = 1));
  const footNear = new Uint8Array(cellCount);
  spread(ctx.near ?? new Set(), k => (footNear[k] = 1));
  const footEnemy = new Uint8Array(cellCount);
  spread(ctx.enemies ?? new Set(), k => (footEnemy[k] = 1));

  const explored = new Uint8Array(cellCount); // 0 unknown, 1 yes, 2 no
  const isExplored = (i, j) => {
    const k = idx(i, j);
    if (!explored[k]) explored[k] = ctx.explored(centre(i, j)) ? 1 : 2;
    return explored[k] === 1;
  };
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  if (diag) dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
  const wallCache = new Uint8Array(cellCount * dirs.length); // 0 unknown, 1 open, 2 blocked

  // A state is a square, the diagonal parity (PF2e 5/10/5) and the direction it was entered by (for turns).
  const states = cellCount * 2 * 9;
  const g = new Float64Array(states).fill(Infinity);
  const parent = new Int32Array(states).fill(-1);
  // Best cost per square (and parity), any direction: a state more than one turn dearer can never win.
  const best = new Float64Array(cellCount * 2).fill(Infinity);
  const heuristic = (i, j) => Math.max(Math.abs(i - to.i), Math.abs(j - to.j));
  const start = (idx(from.i, from.j) * 2 + (startOdd ? 1 : 0)) * 9 + NO_DIR;
  g[start] = 0;
  const open = new Heap();
  open.push({ s: start, f: heuristic(from.i, from.j) });
  let expanded = 0;
  while (open.size) {
    const { s, f } = open.pop();
    const cellOdd = Math.floor(s / 9);
    const inDir = s % 9;
    const cell = cellOdd >> 1;
    const odd = cellOdd & 1;
    const ci = (cell % cols) + minI;
    const cj = Math.floor(cell / cols) + minJ;
    if (f - heuristic(ci, cj) > g[s] + 1e-9) continue; // stale entry
    if (ci === to.i && cj === to.j) {
      const out = [];
      for (let k = s; k !== -1; k = parent[k]) {
        const c = Math.floor(k / 9) >> 1;
        out.push({ i: (c % cols) + minI, j: Math.floor(c / cols) + minJ });
      }
      return out.reverse();
    }
    if (++expanded > MAX_NODES) return null;
    let p = null;
    for (let d = 0; d < dirs.length; d++) {
      const [di, dj] = dirs[d];
      const i = ci + di;
      const j = cj + dj;
      if (!inside(i, j)) continue;
      const wc = cell * dirs.length + d;
      if (!wallCache[wc]) {
        p ??= centre(ci, cj);
        const q = centre(i, j);
        // Kept for the whole drag (the context lives while nothing changes).
        const key = `${p.x},${p.y},${q.x},${q.y}`;
        let hit = ctx.wallHits.get(key);
        if (hit === undefined) {
          hit = ctx.blocked(p, q);
          ctx.wallHits.set(key, hit);
        }
        wallCache[wc] = hit ? 2 : 1;
      }
      if (wallCache[wc] === 2) continue;
      const isGoal = i === to.i && j === to.j;
      if (!isGoal && footEnemy[idx(i, j)]) continue; // an enemy stands there
      if (!isGoal && !isExplored(i, j)) continue;
      const n = idx(i, j);
      const isDiag = di !== 0 && dj !== 0;
      let step = isDiag ? diag(!!odd) : 1;
      const nOdd = isDiag ? 1 - odd : odd;
      const mult = footMult[n];
      // A little extra on difficult squares: of two equally costly routes, the one that avoids them wins.
      if (mult > 1) step = step * mult + 0.25;
      if (!isGoal && footThreat[n]) step += THREAT_COST;
      if (footNear[cell]) step += LEAVE_COST; // leaving a square next to an enemy
      if (inDir !== NO_DIR && inDir !== d) step += TURN_COST;
      const ns = (n * 2 + nOdd) * 9 + d;
      const ng = g[s] + step;
      if (ng >= g[ns]) continue;
      const nb = n * 2 + nOdd;
      if (ng >= best[nb] + TURN_COST) continue;
      if (ng < best[nb]) best[nb] = ng;
      g[ns] = ng;
      parent[ns] = s;
      open.push({ s: ns, f: ng + heuristic(i, j) });
    }
  }
  return null;
}

/** Keep only the cells where the direction changes. */
function simplify(path) {
  if (path.length <= 2) return path;
  const out = [path[0]];
  for (let k = 1; k < path.length - 1; k++) {
    const a = path[k - 1];
    const b = path[k];
    const c = path[k + 1];
    if (b.i - a.i !== c.i - b.i || b.j - a.j !== c.j - b.j) out.push(b);
  }
  out.push(path.at(-1));
  return out;
}

/* -------------------------------------------- */
/*  Foundry's findMovementPath                  */
/* -------------------------------------------- */

function fullWaypoints(doc, waypoints) {
  let prev = {
    x: doc.x,
    y: doc.y,
    elevation: doc.elevation,
    width: doc.width,
    height: doc.height,
    shape: doc.shape,
    action: doc.movementAction ?? "walk",
    snapped: false,
    explicit: false,
    checkpoint: false
  };
  if (doc.level !== undefined) prev.level = doc.level;
  return waypoints.map(w => (prev = { ...prev, ...w }));
}

function solve(token, waypoints, options) {
  const doc = token.document;
  const ctx = context(token, { ignoreCost: !!options?.constrainOptions?.ignoreCost });
  const size = ctx.size;
  const full = fullWaypoints(doc, waypoints);
  const { origin } = ctx;
  const cellOf = w => ({ i: Math.round((w.x - origin.x) / size), j: Math.round((w.y - origin.y) / size) });
  let odd = false;
  try {
    const history = options?.constrainOptions?.history;
    if (history) {
      const measured = doc.measureMovementPath?.(Array.isArray(history) ? history : doc.movementHistory ?? []);
      odd = (measured?.diagonals ?? 0) % 2 === 1;
    }
  } catch {
    odd = false;
  }
  const out = [{ ...full[0], ...waypoints[0] }];
  let provokes = 0;
  for (let k = 1; k < full.length; k++) {
    const a = full[k - 1];
    const b = full[k];
    if (a.level !== b.level || a.width !== b.width || a.height !== b.height) return null;
    const cells = route(ctx, cellOf(a), cellOf(b), Math.max(1, Math.round(a.width)), Math.max(1, Math.round(a.height)), odd);
    if (!cells) return null;
    // Squares next to an enemy this leg leaves (each can provoke), for the hint while Ctrl is held.
    const fw = Math.max(1, Math.round(a.width)), fh = Math.max(1, Math.round(a.height));
    const nearEnemy = c => { for (let i = c.i; i < c.i + fw; i++) for (let j = c.j; j < c.j + fh; j++) if (ctx.near.has(`${i},${j}`)) return true; return false; };
    for (let n = 0; n < cells.length - 1; n++) if (nearEnemy(cells[n])) provokes++;
    for (const c of simplify(cells).slice(1, -1)) {
      out.push({ ...a, x: origin.x + c.i * size, y: origin.y + c.j * size, snapped: true, explicit: false, checkpoint: true });
    }
    out.push({ ...b, ...waypoints[k] });
    // Diagonal parity carries on (PF2e 5/10/5).
    for (let n = 1; n < cells.length; n++) if (cells[n].i !== cells[n - 1].i && cells[n].j !== cells[n - 1].j) odd = !odd;
  }
  state.provokes = provokes;
  return out;
}

defineFeature({
  id: "pathfinding",
  category: "tokens",
  scope: "world",
  defaultEnabled: false,
  settings: {
    avoidTerrain: { kind: "boolean", default: true },
    avoidThreats: { kind: "boolean", default: true },
    aroundEnemies: { kind: "boolean", default: true },
    dragHint: { kind: "boolean", default: true, scope: "client" },
    exploredOnly: { kind: "boolean", default: true }
  },

  init() {
    game.settings.register(MODULE_ID, ACTIVE_KEY, { scope: "client", config: false, type: Boolean, default: true });
    // Per-player toggle in Token controls (V13+ object shape).
    Hooks.on("getSceneControlButtons", controls => {
      if (!state.feature?.active) return;
      const tokens = controls.tokens ?? controls.token;
      if (!tokens?.tools || Array.isArray(tokens.tools)) return;
      tokens.tools.lucd20Pathfinding = {
        name: "lucd20Pathfinding",
        order: 50,
        title: "LUCD20.Pathfinding.Tool",
        icon: "fa-solid fa-route",
        toggle: true,
        active: game.settings.get(MODULE_ID, ACTIVE_KEY),
        onChange: (event, active) => {
          if (active !== undefined) game.settings.set(MODULE_ID, ACTIVE_KEY, active);
        }
      };
    });
  },

  enable(feature) {
    state.feature = feature;
    const TokenClass = CONFIG.Token.objectClass;
    if (typeof TokenClass?.prototype?.findMovementPath !== "function") {
      console.warn(`${MODULE_ID} | Pathfinding: Token#findMovementPath not found.`);
      return;
    }
    feature.wrap(TokenClass.prototype, "findMovementPath", function (original, waypoints, options) {
      const c = options?.constrainOptions;
      // Debug (owner, v0.28.2): CONFIG.debug.lucd20Pathfinding = true logs every call.
      const debug = CONFIG.debug?.lucd20Pathfinding;
      if (debug) {
        // Only constrainOptions: reading the old top-level option names logs V14 deprecation warnings.
        console.log(`${MODULE_ID} | Pathfinding call`, JSON.stringify({
          token: this.document?.name,
          at: [this.document?.x, this.document?.y],
          waypoints: (waypoints ?? []).map(w => [w.x, w.y, w.level ?? null]),
          constrainOptions: { ignoreWalls: c?.ignoreWalls, ignoreCost: c?.ignoreCost },
          active: isActive(),
          squareGrid: squareGrid(),
          walls: (canvas.walls?.placeables ?? []).length,
          blockingWalls: (canvas.walls?.placeables ?? []).filter(w => w.document.move !== (CONST.WALL_MOVEMENT_TYPES?.NONE ?? 0) && !(w.document.door && w.document.ds === CONST.WALL_DOOR_STATES?.OPEN)).length
        }));
      }
      // ignoreCost (Foundry sets it for the GM): still route around walls, just without terrain costs.
      const skip = !isActive() ? "off" : !squareGrid() ? "not a square grid" : c?.ignoreWalls ? "Foundry asked to ignore walls" : !Array.isArray(waypoints) || waypoints.length < 2 ? "fewer than two waypoints" : "";
      if (skip !== "") {
        if (skip && !state.logged.has(skip)) {
          state.logged.add(skip);
          console.log(`${MODULE_ID} | Pathfinding skipped: ${skip}.`);
        }
        state.provokes = 0;
        return announce(this, original(waypoints, options));
      }
      // v0.28.3: computed right away and returned as `result` (fast: ~50 ms on a big
      // maze). v0.28.2 only returned a promise and V14 kept its straight path.
      let path = null;
      try {
        path = solve(this, waypoints, options);
      } catch (err) {
        console.error(`${MODULE_ID} | Pathfinding failed.`, err);
      }
      if (CONFIG.debug?.lucd20Pathfinding) console.log(`${MODULE_ID} | Pathfinding result`, path ? path.map(w => `${w.x},${w.y}`).join(" → ") : "no route (Foundry's own path used)");
      if (!path) {
        state.provokes = 0;
        if (avoidDown()) console.log(`${MODULE_ID} | Pathfinding: no route found, Foundry's own path used.`);
        return announce(this, original(waypoints, options)); // no route found: Foundry's own
      }
      return announce(this, { result: path, promise: Promise.resolve(path), cancel: () => {} });
    });
    const bump = () => (state.versions++, (state.context = null));
    for (const hook of ["createWall", "updateWall", "deleteWall", "createRegion", "updateRegion", "deleteRegion",
      "createRegionBehavior", "updateRegionBehavior", "deleteRegionBehavior", "createToken", "updateToken", "deleteToken", "canvasReady", "sightRefresh"]) {
      feature.on(hook, bump);
    }
    ui.controls?.render?.();
    const onKey = event => { if (event.key === "Escape") hideHint(); };
    // Ctrl as the browser reports it on every key / pointer event (Foundry's own key list may miss it mid-drag).
    const readCtrl = event => {
      const ctrl = !!(event.ctrlKey || event.metaKey);
      if (ctrl === modifier.ctrl) return;
      modifier.ctrl = ctrl;
      state.context = null;
      if (document.querySelector(".lucd20-drag-hint")) showHint();
    };
    const clearCtrl = () => { modifier.ctrl = false; };
    for (const type of ["keydown", "keyup", "pointermove", "pointerdown"]) window.addEventListener(type, readCtrl, true);
    window.addEventListener("blur", clearCtrl);
    feature.onCleanup(() => {
      for (const type of ["keydown", "keyup", "pointermove", "pointerdown"]) window.removeEventListener(type, readCtrl, true);
      window.removeEventListener("blur", clearCtrl);
      modifier.ctrl = false;
    });
    window.addEventListener("pointerup", hideHint, true);
    window.addEventListener("contextmenu", hideHint, true);
    window.addEventListener("keydown", onKey, true);
    feature.on("moveToken", hideHint);
    feature.onCleanup(() => {
      window.removeEventListener("pointerup", hideHint, true);
      window.removeEventListener("contextmenu", hideHint, true);
      window.removeEventListener("keydown", onKey, true);
      hideHint();
      state.context = null;
      ui.controls?.render?.();
    });
  },

  onSettingChange() {
    state.context = null;
  }
});

export { solve as _solveForTests, route as _routeForTests };
