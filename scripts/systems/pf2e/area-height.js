/**
 * Rule 20c (docs/pf2e-rules.md): the height of a PF2e effect area. Pure geometry and the side view's HTML, ported
 * from the owner's 2d12 system (areageom.mjs, areaplace.mjs) and adapted: PF2e's distance counting, cones, lines
 * aimed up or down, cylinders and cubes, feet instead of squares. No canvas here: `area-place.js` reads the map.
 *
 * Heights are in squares ("layers"): layer 0 is 0–5 ft, a creature at 15 ft stands in layer 3.
 * An area's flat shape always stays what PF2e says it is; height only ever takes squares away from it. So on its own
 * level an area covers exactly PF2e's squares: a burst's two middle layers, an emanation's creature's layers, a level
 * cone's or line's own layer.
 *
 * The state ("st"): { type, r (squares), z (the origin's layer), tall (layers; null = no limit), slope (layers per
 * square, cones and lines aimed up or down), x, y (the origin on the map, px), size (px), dir, base (an emanation's
 * space: { x, y, w, h }, px), w (a cube's side, squares) }.
 */

export const AIMED = new Set(["cone", "line"]);
const EPS = 1e-6;
const steps = (px, size) => Math.max(0, Math.ceil(Math.abs(px) / size - EPS));

/** PF2e's distance in squares (its measureDistanceOnGrid): diagonals 5-10-5, a diagonal in all three directions 1.75. */
export function count(a, b, c = 0) {
	const [lo, mid, hi] = [a, b, c].map(Math.abs).sort((p, q) => p - q);
	return Math.floor(lo * 1.75 + (mid - lo) * 1.5 + (hi - mid));
}

/** "40-foot-tall cylinder" in a description → 40; null when it doesn't say. */
export function tallInText(text) {
	const m = String(text ?? "").match(/(\d+)[-\s]*(?:foot|feet|ft\.?)[-\s]*(?:tall|high)/i);
	return m ? Number(m[1]) : null;
}

/** The layers a creature takes: its height, never less than its footprint says (PF2e leaves a Huge token's depth at 1). */
export function layersOf(doc) {
	return Math.max(1, Math.round(Math.max(Number(doc.depth) || 0, Math.min(Number(doc.width) || 1, Number(doc.height) || 1))));
}

/** Where PF2e starts a cone or line set down inside a square: at its edge or corner, a cone's forward, a line's back. */
function edgeOrigin(shape, size) {
	const a = (Number(shape.rotation) || 0) * Math.PI / 180, half = (shape.type === "line" ? -1 : 1) * size / 2;
	const shift = (v, dir) => (Math.abs(v % size) > EPS ? v + Math.sign(Math.round(dir * 100)) * half : v);
	return { x: shift(shape.x, Math.cos(a)), y: shift(shape.y, Math.sin(a)) };
}

/** The state of an area: its shape (a Region's), PF2e's area type, and its height { z, tall, slope }. null = no height. */
export function areaState(shape, type, height, size) {
	if (!shape || !height || !size) return null;
	const z = Math.round(Number(height.z) || 0), tall = height.tall ?? null, slope = Number(height.slope) || 0;
	const base = { z, tall, slope, size, r: 0, x: shape.x, y: shape.y };
	if (shape.type === "circle") return { ...base, type: type === "cylinder" ? "cylinder" : "burst", r: shape.radius / size };
	if (shape.type === "cone" || shape.type === "line") {
		const a = (Number(shape.rotation) || 0) * Math.PI / 180;
		return { ...base, ...edgeOrigin(shape, size), type: shape.type, tall: shape.type === "line" ? Math.max(1, Math.round((shape.width || size) / size)) : 1,
			r: (shape.type === "line" ? shape.length : shape.radius) / size, dir: { x: Math.cos(a), y: Math.sin(a) } };
	}
	if (shape.type === "emanation" && shape.base) {
		const b = shape.base, w = Math.max(1, Math.round(b.width || 1)), h = Math.max(1, Math.round(b.height || 1));
		return { ...base, type: "emanation", r: shape.radius / size, tall: Math.max(1, tall ?? 1), base: { x: b.x, y: b.y, w, h }, x: b.x + w * size / 2, y: b.y + h * size / 2 };
	}
	if (shape.type === "rectangle" && type === "cube") return { ...base, type: "cube", tall: Math.max(1, Math.round(shape.width / size)), w: shape.width / size };
	return null; // a flat square or a ring has no height of its own: as before
}

/** How far along a cone or line a map point is, in squares. */
export const along = (st, c) => ((c.x - st.x) * st.dir.x + (c.y - st.y) * st.dir.y) / st.size;

/** Where a square stands to the area: { nx, ny (squares away, each way), p (along a cone or line) }. c: its center, px. */
function place(st, c) {
	if (st.type === "emanation") {
		const gap = (v, from, n) => (v < from ? steps(from - v, st.size) : v > from + n * st.size ? steps(v - from - n * st.size, st.size) : 0);
		return { nx: gap(c.x, st.base.x, st.base.w), ny: gap(c.y, st.base.y, st.base.h) };
	}
	return { nx: steps(c.x - st.x, st.size), ny: steps(c.y - st.y, st.size), ...(st.dir ? { p: along(st, c) } : {}) };
}

/** Is layer k of a square (one of the area's own) in the area? */
function inLayer(st, { nx, ny, p }, k) {
	switch (st.type) {
		case "burst": {
			const up = k >= st.z ? k - st.z + 1 : st.z - k;
			return up === 1 || count(nx, ny, up) <= st.r + EPS;
		}
		case "cylinder": case "cube": return k >= st.z && (st.tall === null || k < st.z + st.tall);
		case "emanation": {
			const up = k < st.z ? st.z - k : Math.max(0, k - st.z - st.tall + 1);
			return !up || count(nx, ny, up) <= st.r + EPS;
		}
		case "cone": {
			// A quarter circle, as wide up and down as it is to the sides: 45° around the way it points.
			const up = k - st.z;
			if (Math.abs(Math.atan2(up, Math.max(p, EPS)) - Math.atan(st.slope)) > Math.PI / 4 + 1e-4) return false;
			return !up || count(nx, ny, up) <= st.r + EPS;
		}
		case "line": {
			const a = st.z + 0.5 + st.slope * Math.max(0, p - 0.5), b = st.z + 0.5 + st.slope * (p + 0.5);
			if (k < Math.floor(Math.min(a, b) + EPS) || k > Math.ceil(Math.max(a, b) - EPS) - 1 + (st.tall - 1)) return false;
			return !st.slope || k === st.z || count(nx, ny, k - st.z) <= st.r + EPS;
		}
	}
	return true;
}

/** Is layer k of the square with this center (one of the area's flat squares) in it? */
export const covers = (st, c, k) => inLayer(st, place(st, c), k);

/** The height the area is at over a square: what a creature it misses is above or below of. */
const middle = (st, c) => (AIMED.has(st.type) ? st.z + st.slope * Math.max(0, along(st, c)) : st.z);

/**
 * A creature against the area. c: { z (its lowest layer), size (its layers), centers (the centers of its squares that
 * are in the area's flat squares) }. → { status: "hit" | "above" | "below" | "out", center }.
 */
export function verdict(st, c) {
	if (!c.centers.length) return { status: "out", center: null };
	for (const center of c.centers) for (let k = c.z; k < c.z + c.size; k++) if (covers(st, center, k)) return { status: "hit", center };
	const center = c.centers.reduce((a, b) => (Math.hypot(b.x - st.x, b.y - st.y) < Math.hypot(a.x - st.x, a.y - st.y) ? b : a));
	return { status: c.z + c.size / 2 > middle(st, center) ? "above" : "below", center };
}

/** The slope that aims a cone or line from layer z at layer `aim`, `p` squares along. */
export const slopeTo = (z, aim, p) => (aim - z) / Math.max(0.5, p);

/* -------------------------------------------- */
/*  The side view                               */
/* -------------------------------------------- */

/** The side view's column of a creature: the area seen from the side, PF2e's distances as columns (see `slice`). */
function columnOf(st, c, center) {
	const { nx, ny, p } = place(st, center);
	if (AIMED.has(st.type)) return { x: Math.max(0, Math.floor(p + EPS)), right: true };
	if (st.type === "cube") return { x: Math.floor((center.x - st.x) / st.size + EPS), right: true };
	if (st.type === "emanation") {
		const d = count(nx, ny);
		if (!d) return { x: Math.floor((center.x - st.base.x) / st.size + EPS), right: true, inside: true };
		return center.x >= st.x ? { x: st.base.w - 1 + d, right: true } : { x: -d, right: false };
	}
	const d = Math.max(1, count(nx, ny));
	return center.x >= st.x ? { x: d - 1, right: true } : { x: -d, right: false };
}

/** Is the picture's box (column, layer) in the area? The cut goes through the origin, along a cone's or line's aim. */
export function slice(st, col, k) {
	const r = st.r + EPS;
	if (AIMED.has(st.type)) return col >= 0 && col + 1 <= r && inLayer(st, { nx: col + 1, ny: 0, p: col + 0.5 }, k);
	if (st.type === "cube") return col >= 0 && col < st.w - EPS && inLayer(st, {}, k);
	if (st.type === "emanation") {
		const nx = col < 0 ? -col : Math.max(0, col - st.base.w + 1);
		return nx <= r && inLayer(st, { nx, ny: 0 }, k);
	}
	const nx = col >= 0 ? col + 1 : -col;
	return nx <= r && inLayer(st, { nx, ny: 1 }, k);
}

/**
 * The boxes of the side view: each creature at its height and distance. Distances are drawn on one line though the
 * creatures stand anywhere around the origin, so a box moves a column or two until the picture says what the rules do
 * (a hit touches the area, a miss doesn't). Creatures at one place with one result share a box; one that would cover
 * another goes to the other side, else a little farther out.
 * list: [{ name, z, size, w (its width, squares), status, center }].
 */
export function sideBoxes(st, list) {
	const out = [];
	const touches = (x, c) => { for (let i = 0; i < c.w; i++) for (let k = c.z; k < c.z + c.size; k++) if (slice(st, x + i, k)) return true; return false; };
	const clash = (x, c) => out.find((b) => x < b.x + b.w - 0.1 && b.x < x + c.w - 0.1 && c.z < b.z + b.size && b.z < c.z + c.size);
	const same = (b, c) => b.z === c.z && b.w === c.w && b.size === c.size && b.status === c.status;
	const items = list.map((c) => {
		const col = columnOf(st, c, c.center), left = (x) => (col.right ? x : x - c.w + 1);
		let x = left(col.x);
		for (let n = 0; n < 6 && !col.inside && touches(x, c) !== (c.status === "hit"); n++) x += (c.status === "hit") === col.right ? -1 : 1;
		if (touches(x, c) !== (c.status === "hit")) x = left(col.x);
		return { c, x, right: col.right, inside: !!col.inside };
	});
	for (const { c, x: at, right, inside } of items.sort((a, b) => Math.abs(a.x) - Math.abs(b.x) || a.c.z - b.c.z)) {
		let x = at, hit = clash(x, c);
		if (hit && !same(hit, c)) {
			const span = st.type === "emanation" ? st.base.w : 0, mirror = span - x - c.w;
			if (!AIMED.has(st.type) && st.type !== "cube" && !inside && !clash(mirror, c)) { x = mirror; hit = null; }
			else for (; hit && !same(hit, c); hit = clash(x, c)) x += right ? 0.25 : -0.25;
		}
		if (hit) { hit.names.push(c.name); continue; }
		out.push({ x, w: c.w, z: c.z, size: c.size, status: c.status, names: [c.name] });
	}
	return out.sort((a, b) => a.x - b.x || a.z - b.z).map((b, i) => ({ num: i + 1, ...b }));
}

const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const MARK = { hit: '<rect x="1" y="1" width="7" height="7"/>', above: '<path d="M4.5 1 8.5 8H.5Z"/>', below: '<path d="M.5 1h8L4.5 8Z"/>' };
const ROWS = 8;

/** Does the side view have something to show: the origin or a creature off the ground, or an area aimed up or down. */
export const sideOpens = (st, ground, list) => !!st && (st.z !== ground || !!st.slope || list.some((c) => c.z !== ground));

/**
 * The side view (HTML). words: { title, up(z) ("ground", "10 ft up"), hit, above, below, more(n) }, unit: a square's
 * feet, note: { text, warn } | null (the distance). Colors are the stylesheet's.
 */
export function sideViewHtml(st, { ground = 0, list = [], unit = 5, words, head = "", note = null }) {
	const boxes = sideBoxes(st, list), r = Math.ceil(st.r - EPS);
	const span = AIMED.has(st.type) ? [0, r] : st.type === "cube" ? [0, Math.ceil(st.w)] : st.type === "emanation" ? [-r, st.base.w + r] : [-r, r];
	const x0 = Math.min(span[0], ...boxes.map((b) => Math.floor(b.x))) - 1, x1 = Math.max(span[1], ...boxes.map((b) => Math.ceil(b.x + b.w))) + 1;
	const endZ = AIMED.has(st.type) ? st.z + st.slope * st.r : st.z;
	const high = { burst: r, emanation: (st.tall ?? 1) + r, cylinder: st.tall ?? 4, cube: st.tall, cone: 1, line: st.tall }[st.type] ?? 1;
	const lo = Math.min(ground, st.z, ...boxes.map((b) => b.z));
	const top = Math.max(ground + 3, st.z + high, Math.min(Math.ceil(endZ) + 1, st.z + r), ...boxes.map((b) => b.z + b.size + 1));
	const U = Math.max(3, Math.min(14, 150 / (top - lo), 214 / (x1 - x0)));
	const AX = 26, PT = 8, W = AX + (x1 - x0) * U + 4, H = PT + (top - lo) * U + 7;
	const f = (v) => +v.toFixed(1), X = (x) => f(AX + (x - x0) * U), Y = (z) => f(PT + (top - z) * U);
	const step = [1, 2, 4, 5, 10, 20, 40].find((s) => s * U >= 14) ?? 40;
	let g = "", d = "";
	for (let z = lo; z <= top; z++) if ((z - ground) % step === 0) {
		g += `<path class="ah-lv" d="M${AX} ${Y(z)}H${f(W - 4)}"/><text class="ah-ax" x="${AX - 4}" y="${f(Y(z) + 4)}" text-anchor="end">${(z - ground) * unit}</text>`;
	}
	// The area: one run of boxes per layer, then its edge.
	for (let k = lo; k < top; k++) for (let x = x0; x < x1; x++) {
		if (!slice(st, x, k)) continue;
		let n = 1;
		while (x + n < x1 && slice(st, x + n, k)) n++;
		g += `<rect class="ah-area" x="${X(x)}" y="${Y(k + 1)}" width="${f(n * U)}" height="${f(U)}"/>`;
		for (let i = x; i < x + n; i++) {
			if (!slice(st, i, k + 1) && k + 1 <= top) d += `M${X(i)} ${Y(k + 1)}h${f(U)}`;
			if (!slice(st, i, k - 1)) d += `M${X(i)} ${Y(k)}h${f(U)}`;
		}
		d += `M${X(x)} ${Y(k + 1)}v${f(U)}M${X(x + n)} ${Y(k + 1)}v${f(U)}`;
		x += n;
	}
	g += `<path class="ah-edge" d="${d}"/><path class="ah-gr" d="M${AX} ${Y(ground)}H${f(W - 4)}"/>`;
	for (const b of boxes) {
		const x = X(b.x), y = Y(b.z + b.size), w = b.w * U, h = b.size * U, fs = Math.max(8, Math.min(12, Math.min(w, h)));
		if (b.z > ground) g += `<path class="ah-fly" d="M${f(x + w / 2)} ${f(y + h)}V${Y(ground)}"/>`;
		g += `<rect class="ah-box ${b.status}" x="${f(x + 0.5)}" y="${f(y + 0.5)}" width="${f(Math.max(1, w - 1))}" height="${f(Math.max(1, h - 1))}"/>`
			+ `<text class="ah-num ${b.status}" x="${f(x + w / 2)}" y="${f(y + h / 2 + fs * 0.36)}" font-size="${f(fs)}" text-anchor="middle">${b.num}</text>`;
	}
	if (st.type === "emanation") g += `<rect class="ah-src" x="${X(0)}" y="${Y(st.z + st.tall)}" width="${f(st.base.w * U)}" height="${f(st.tall * U)}"/>`;
	else { const oy = AIMED.has(st.type) ? Y(st.z + 0.5) : Y(st.z); g += `<rect class="ah-org" x="${f(X(0) - 3.5)}" y="${f(oy - 3.5)}" width="7" height="7" transform="rotate(45 ${X(0)} ${oy})"/>`; }
	const rows = boxes.slice(0, ROWS).map((b) => `<div class="ah-row ${b.status}"><i>${b.num}</i><span class="nm">${esc(b.names.join(", "))}</span><span class="at">${esc(words.up(b.z))}</span>`
		+ `<span class="st"><svg width="9" height="9" aria-hidden="true">${MARK[b.status]}</svg>${esc(words[b.status])}</span></div>`).join("");
	const more = boxes.length > ROWS ? `<div class="ah-note">${esc(words.more(boxes.length - ROWS))}</div>` : "";
	return `<div class="ah-head"><b>${esc(words.title)}</b><span>${esc(head)}</span></div><svg class="ah-pic" width="${f(W)}" height="${f(H)}" viewBox="0 0 ${f(W)} ${f(H)}" aria-hidden="true">${g}</svg>${rows}${more}`
		+ (note ? `<div class="ah-note${note.warn ? " warn" : ""}">${esc(note.text)}</div>` : "");
}
