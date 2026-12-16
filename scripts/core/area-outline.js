/*
 * The "Outline" look for squares on the map (owner's pick, docs/PLAN.md §32.6, mockup
 * docs/mockups/movement-squares-4e.html row A): one faint tint for a whole set of squares and a
 * single thin outline round its edge (no box per square); white corner brackets on the square
 * under the pointer; a white route ending in a ring. A dark edge sits under every line so it reads
 * on light and dark maps alike. Plain PIXI.Graphics calls, scene pixels.
 */

/** The softer colours of the mockup, by kind of move. */
export const AREA_COLORS = { shift: 0x74b9f5, push: 0xf5ab5c, pull: 0xf5ab5c, slide: 0xf5ab5c, charge: 0xf27a68, move: 0xf3efe4 };

const DARK = 0x000000;
const key = (i, j) => `${i},${j}`;

/** The outer edges of a set of grid squares ({i, j}), as segments in scene pixels. */
export function areaEdges(cells, size) {
  const has = new Set(cells.map((c) => key(c.i, c.j)));
  const out = [];
  for (const { i, j } of cells) {
    const x = j * size, y = i * size;
    if (!has.has(key(i - 1, j))) out.push([x, y, x + size, y]);
    if (!has.has(key(i + 1, j))) out.push([x, y + size, x + size, y + size]);
    if (!has.has(key(i, j - 1))) out.push([x, y, x, y + size]);
    if (!has.has(key(i, j + 1))) out.push([x + size, y, x + size, y + size]);
  }
  return out;
}

function style(g, width, color, alpha) {
  g.lineStyle({ width, color, alpha, cap: "round", join: "round" });
}

/** Little dots along a segment (a dotted line PIXI can't draw itself). */
function dots(g, [x0, y0, x1, y1], gap, r, color, alpha) {
  const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(len / gap));
  g.lineStyle(0);
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    g.beginFill(color, alpha).drawCircle(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r).endFill();
  }
}

/**
 * A set of squares: the tint, then the outline.
 * @param {PIXI.Graphics} g
 * @param {{i:number, j:number}[]} cells
 * @param {object} o  { size, color, fill = 0.16, alpha = 1, dotted = false, outline = true,
 *                      skip: cells whose own outline is drawn already (their edges are left out) }
 */
export function drawArea(g, cells, { size, color, fill = 0.16, alpha = 1, dotted = false, outline = true, skip = null } = {}) {
  if (!cells.length) return;
  g.lineStyle(0);
  for (const { i, j } of cells) g.beginFill(color, fill * alpha).drawRect(j * size, i * size, size, size).endFill();
  if (!outline) return;
  let edges = areaEdges(cells, size);
  if (skip?.length) {
    const drawn = new Set(areaEdges(skip, size).map((e) => e.join()));
    edges = edges.filter((e) => !drawn.has(e.join()));
  }
  const w = Math.max(1.5, size * 0.02);
  if (dotted) {
    const gap = Math.max(6, size * 0.14);
    for (const e of edges) dots(g, e, gap, w * 1.1 + 1, DARK, 0.45 * alpha);
    for (const e of edges) dots(g, e, gap, w * 0.8, color, 0.95 * alpha);
    return;
  }
  style(g, w + 2.5, DARK, 0.45 * alpha);
  for (const [x0, y0, x1, y1] of edges) g.moveTo(x0, y0).lineTo(x1, y1);
  style(g, w, color, 0.95 * alpha);
  for (const [x0, y0, x1, y1] of edges) g.moveTo(x0, y0).lineTo(x1, y1);
}

/** A polyline drawn as dashes. */
function dashed(g, pts, dash, gapLen) {
  let on = true, left = dash;
  g.moveTo(pts[0].x, pts[0].y);
  for (let k = 1; k < pts.length; k++) {
    let { x, y } = pts[k - 1];
    const tx = pts[k].x, ty = pts[k].y;
    let len = Math.hypot(tx - x, ty - y);
    while (len > 0) {
      const step = Math.min(left, len), f = step / len;
      x += (tx - x) * f; y += (ty - y) * f; len -= step; left -= step;
      if (on) g.lineTo(x, y); else g.moveTo(x, y);
      if (left <= 0) { on = !on; left = on ? dash : gapLen; }
    }
  }
}

/**
 * The route: a white line with a dark edge; from `dashFrom` (a point index) on it is dashed (a second
 * move action). The last leg stops short of the end ring.
 * @param {{x, y}[]} points  centres, start first
 */
export function drawRoute(g, points, { size, alpha = 1, dashFrom = null, ring = true } = {}) {
  if (points.length < 2) return;
  const r = Math.max(7, size * 0.16);
  const pts = points.map((p) => ({ ...p }));
  if (ring) {
    const a = pts.at(-2), b = pts.at(-1), len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > r) pts[pts.length - 1] = { x: b.x - (b.x - a.x) * (r + 1) / len, y: b.y - (b.y - a.y) * (r + 1) / len };
  }
  const split = dashFrom != null && dashFrom > 0 && dashFrom < pts.length - 1 ? dashFrom : null;
  const solid = split == null ? pts : pts.slice(0, split + 1), rest = split == null ? null : pts.slice(split);
  const w = Math.max(2.5, size * 0.05);
  const run = (list, dash) => {
    for (const [width, color, a] of [[w + 3, DARK, 0.55], [w, 0xffffff, 0.97]]) {
      style(g, width, color, a * alpha);
      if (dash) dashed(g, list, size * 0.14, size * 0.14);
      else { g.moveTo(list[0].x, list[0].y); for (const p of list.slice(1)) g.lineTo(p.x, p.y); }
    }
  };
  run(solid, false);
  if (rest) {
    run(rest, true);
    const p = pts[split];
    g.lineStyle(1.5, DARK, 0.6 * alpha).beginFill(0xffffff, alpha).drawCircle(p.x, p.y, Math.max(3.5, size * 0.09)).endFill();
  }
}

/** The square (or squares) under the pointer: white corner brackets, and a ring at its centre. */
export function drawTarget(g, { x, y, w, h }, { size, color, alpha = 1, ring = true } = {}) {
  const inset = Math.max(3, size * 0.1), len = Math.max(8, size * 0.23);
  const x0 = x + inset, y0 = y + inset, x1 = x + w - inset, y1 = y + h - inset;
  const brackets = () => {
    g.moveTo(x0, y0 + len).lineTo(x0, y0).lineTo(x0 + len, y0);
    g.moveTo(x1 - len, y0).lineTo(x1, y0).lineTo(x1, y0 + len);
    g.moveTo(x1, y1 - len).lineTo(x1, y1).lineTo(x1 - len, y1);
    g.moveTo(x0 + len, y1).lineTo(x0, y1).lineTo(x0, y1 - len);
  };
  const bw = Math.max(2, size * 0.045);
  style(g, bw + 3, DARK, 0.55 * alpha); brackets();
  style(g, bw, 0xffffff, alpha); brackets();
  if (!ring) return;
  const cx = x + w / 2, cy = y + h / 2, r = Math.max(7, size * 0.16);
  g.lineStyle(bw + 3, DARK, 0.55 * alpha).beginFill(color, 0.35 * alpha).drawCircle(cx, cy, r).endFill();
  g.lineStyle(bw, 0xffffff, alpha).drawCircle(cx, cy, r);
  g.lineStyle(0).beginFill(0xffffff, alpha).drawCircle(cx, cy, Math.max(2.5, size * 0.05)).endFill();
}

/*
 * The same as plain data (what shared-pick sends to the other clients):
 *   { size, areas: [{ cells: [[i, j]], color, fill?, dotted?, outline?, skip?: [[i, j]] }],
 *     route: { points: [{x, y}], committed?, color?, dashFrom? } | null, target: { x, y, w, h, color } | null }
 */

/** The areas of a shapes state. */
export function drawAreas(g, state, alpha = 1) {
  for (const a of state?.areas ?? []) {
    drawArea(g, a.cells.map(([i, j]) => ({ i, j })), { size: state.size, color: a.color, fill: a.fill, dotted: a.dotted, outline: a.outline !== false, alpha, skip: a.skip?.map(([i, j]) => ({ i, j })) });
  }
}

/** The route and the target of a shapes state. */
export function drawRouteShapes(g, state, alpha = 1) {
  const s = state?.size;
  if (!s) return;
  if (state.route?.points?.length > 1) {
    drawRoute(g, state.route.points, { size: s, alpha, dashFrom: state.route.dashFrom ?? null });
    // Stretches already planned (step by step), in the move's colour
    const n = state.route.committed ?? 0;
    if (n > 0) {
      const pts = state.route.points.slice(0, n + 1);
      style(g, Math.max(2, s * 0.035), state.route.color ?? 0xffffff, alpha);
      g.moveTo(pts[0].x, pts[0].y);
      for (const p of pts.slice(1)) g.lineTo(p.x, p.y);
    }
  }
  if (state.target) drawTarget(g, state.target, { size: s, color: state.target.color, alpha });
}
