import { MODULE_ID, error, localize } from "../../core/constants.js";
import { inShape } from "./cover.js";
import { AIMED, along, areaState, count, covers, layersOf, sideOpens, sideViewHtml, slopeTo, tallInText, verdict } from "./area-height.js";
import { sysId } from "./sys.js";

/**
 * Rule 20c (docs/pf2e-rules.md; owner, 2026-12-23: "2d12 did an amazing area height placement, get from it, and adapt
 * for 2e"): height while a PF2e effect area is placed (part of pf2eAreas; the geometry is `area-height.js`).
 * - Q lowers and E raises: a burst's, cylinder's or cube's origin; for a cone or line, the point it is aimed at (it
 *   starts at the caster's height). A cone or line pointed at a creature you see aims at that creature by itself until
 *   Q or E is pressed. An emanation over a creature is at that creature's height, and doesn't move.
 * - The squares PF2e fills are those the area covers on the ground at that height; a dashed edge shows its widest reach.
 * - A small bar over the hotbar has the height and who is in it; when anything is off the ground, a side view beside it
 *   shows who is hit, above or below, and the distance to the origin with height.
 * - The height stays on the region (flags.lucd20-automations.height: { z, tall, slope }, in squares), so targeting,
 *   hover and lasting effects (area.js) leave out creatures it doesn't reach. An area without the flag (placed before,
 *   or drawn with the Regions tool) has no height: as before.
 * Only creatures this user sees are drawn, named or aimed at. Square grids only.
 */

const L = (key, data) => localize(`LUCD20.PF2eRules.Area.Height.${key}`, data);
const SPARE = 20; // how far above the ground the origin goes (squares), more when a creature you see is higher
const GOLD = 0xffc107;
const TYPES = new Set(["burst", "cylinder", "cube", "cone", "line", "emanation"]);

const docOf = (t) => t?.document ?? t;
const unit = () => Number(canvas.scene?.grid?.distance ?? canvas.grid?.distance ?? canvas.dimensions?.distance) || 5;
const layerOf = (doc) => Math.round((Number(doc?.elevation) || 0) / unit());
const typeOf = (region) => region?.flags?.[sysId()]?.areaShape ?? null;
const square = () => !!canvas.grid?.size && canvas.grid.type === (globalThis.CONST?.GRID_TYPES?.SQUARE ?? 1);
let feature = null, session = null;

/** The ground: the bottom of the Scene Level being viewed (Foundry V14), else 0. */
export function groundLayer() {
	const bottom = canvas.level?.elevation?.bottom;
	return bottom === null || bottom === undefined || !Number.isFinite(Number(bottom)) ? 0 : Math.round(Number(bottom) / unit());
}

/** The grid squares a token occupies. */
export function offsetsOf(doc) {
	const size = canvas.grid.size, out = [];
	for (let i = 0; i < Math.max(1, Math.round(doc.width ?? 1)); i++) for (let j = 0; j < Math.max(1, Math.round(doc.height ?? 1)); j++) {
		out.push(canvas.grid.getOffset({ x: doc.x + (i + 0.5) * size, y: doc.y + (j + 0.5) * size }));
	}
	return out;
}
const centerOf = (offset) => { const p = canvas.grid.getTopLeftPoint(offset), s = canvas.grid.size; return { x: p.x + s / 2, y: p.y + s / 2 }; };

/* -------------------------------------------- */
/*  An area's height                            */
/* -------------------------------------------- */

/** The height state of an area being placed or on the map; null = it has none (height off, no flag, a flat shape). */
export function stateOf(region) {
	if (!feature?.active || !feature.get("height") || !square() || !region?.shapes?.length) return null;
	const height = session && region === session.doc ? session.height() : region.flags?.[MODULE_ID]?.height;
	return areaState(region.shapes[0], typeOf(region), height, canvas.grid.size);
}

/** A creature (token document) against the area: { status: "hit" | "above" | "below" | "out", center }. */
export function heightVerdict(region, doc, st = stateOf(region)) {
	const all = offsetsOf(doc), coverage = region.getCoverage?.();
	const flat = all.filter((o) => (coverage ? coverage.covers(o) : inShape(region, centerOf(o))));
	// Foundry counts a creature in an emanation or a cube by its own rule: its squares then all stand for it.
	const cells = (flat.length || coverage ? flat : all).map(centerOf);
	return st ? verdict(st, { z: layerOf(doc), size: layersOf(doc), centers: cells }) : { status: "hit", center: cells[0] ?? null };
}

/** Of these squares (offsets), those the area covers on the ground. */
export function groundSquares(region, cells, st = stateOf(region)) {
	if (!st) return cells;
	const ground = groundLayer();
	return cells.filter((o) => covers(st, centerOf(o), ground));
}

/** The area's squares seen from above, when PF2e doesn't count them itself (an emanation, a cube). */
function flatSquares(region) {
	const coverage = region.getCoverage?.();
	if (coverage) return coverage.covered;
	const s = region.shapes[0], size = canvas.grid.size;
	const box = s.base ? { x: s.base.x - s.radius, y: s.base.y - s.radius, w: (s.base.width || 1) * size + 2 * s.radius, h: (s.base.height || 1) * size + 2 * s.radius }
		: { x: s.x, y: s.y, w: s.width ?? 0, h: s.height ?? 0 };
	const out = [];
	for (let x = box.x + size / 2; x < box.x + box.w; x += size) for (let y = box.y + size / 2; y < box.y + box.h; y += size) {
		const o = canvas.grid.getOffset({ x, y });
		if (inShape(region, centerOf(o))) out.push(o);
	}
	return out;
}

/* -------------------------------------------- */
/*  Who is there                                */
/* -------------------------------------------- */

/** A creature this user sees, alive and not hidden: the only ones shown (never a hint of another). */
function known(token) {
	const doc = docOf(token), actor = doc?.actor;
	if (!actor || doc.hidden || actor.isDead || token.visible === false) return false;
	return actor.isOfType ? actor.isOfType("creature", "hazard", "vehicle") : true;
}
const knownDocs = () => (canvas.tokens?.placeables ?? []).filter(known).map(docOf);
const nameOf = (doc) => (!game.user.isGM && doc.playersCanSeeName === false ? L("ACreature") : (doc.name ?? doc.actor?.name ?? ""));

/** The token of the creature whose area it is: the selected one of its tokens, else the first. */
function casterOf(data) {
	const uuid = data.flags?.[sysId()]?.origin?.actor;
	const mine = (t) => !!uuid && docOf(t).actor?.uuid === uuid;
	const selected = canvas.tokens?.controlled ?? [];
	const token = selected.find(mine) ?? (canvas.tokens?.placeables ?? []).find(mine) ?? (uuid ? null : selected[0]);
	return token ? docOf(token) : null;
}
function itemOf(data) {
	const uuid = data.flags?.[sysId()]?.origin?.uuid;
	try { return uuid ? fromUuidSync(uuid) : null; } catch { return null; }
}

/* -------------------------------------------- */
/*  Placing                                     */
/* -------------------------------------------- */

class Placement {
	constructor(data) {
		this.type = typeOf(data);
		this.aims = AIMED.has(this.type);
		this.title = data.name ?? "";
		this.caster = casterOf(data);
		const item = itemOf(data);
		this.range = Number(String(item?.system?.range?.value ?? "").match(/(\d+)\s*(?:feet|foot|ft)/i)?.[1]) || null;
		const feet = this.type === "cylinder" ? tallInText(item?.system?.description?.value) : null;
		this.tall = feet ? Math.max(1, Math.round(feet / unit())) : null;
		this.ground = groundLayer();
		this.z = this.ground;
		this.aim = null;   // a cone's or line's aimed layer, once Q or E set it
		const docs = knownDocs(), all = [...docs, ...(this.caster ? [this.caster] : [])];
		this.min = Math.min(this.ground, ...all.map(layerOf));
		this.max = Math.max(this.ground + SPARE, ...all.map((d) => layerOf(d) + layersOf(d) + 1));
		this.doc = null;
		this.preview = null;
		this.drawn = "";
		this.frame = null;
		this.onMove = (event) => { this.at = { x: event.clientX, y: event.clientY }; this.later(); };
		this.onKey = (event) => this.key(event);
		canvas.app?.view?.addEventListener?.("pointermove", this.onMove, { passive: true });
		window.addEventListener("keydown", this.onKey, true);
	}

	/** Foundry moved, turned or drew the preview. */
	change({ preview, document } = {}) {
		this.preview = preview ?? this.preview;
		this.doc = document ?? preview?.document ?? this.doc;
		this.later();
	}

	later() {
		if (this.frame || this.ended) return;
		this.frame = requestAnimationFrame(() => {
			this.frame = null;
			if (this.ended) return;
			try { this.draw(); } catch (err) { error("Area height failed.", err); }
		});
	}

	/** The creature an emanation is around (the token on its base). */
	around() {
		const b = this.type === "emanation" ? this.doc?.shapes?.[0]?.base : null;
		if (!b) return null;
		const near = canvas.grid.size / 4, on = (d) => Math.abs(d.x - b.x) < near && Math.abs(d.y - b.y) < near && Math.round(d.width || 1) === Math.round(b.width || 1);
		return this.caster && on(this.caster) ? this.caster : (knownDocs().find(on) ?? null);
	}

	/** The creature you see under the pointer. */
	pointed() {
		const p = canvas.mousePosition, s = canvas.grid.size;
		return p ? (knownDocs().find((d) => d !== this.caster && p.x >= d.x && p.x < d.x + (d.width || 1) * s && p.y >= d.y && p.y < d.y + (d.height || 1) * s) ?? null) : null;
	}

	/** The height to keep: { z, tall, slope }, in squares. */
	height() {
		if (this.type === "emanation") {
			const on = this.around();
			return on ? { z: layerOf(on), tall: layersOf(on), slope: 0 } : { z: this.z, tall: this.caster ? layersOf(this.caster) : 1, slope: 0 };
		}
		if (!this.aims) return { z: this.z, tall: this.tall, slope: 0 };
		const bottom = this.caster ? layerOf(this.caster) : this.ground, top = bottom + (this.caster ? layersOf(this.caster) : 1) - 1;
		const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
		const target = this.aim === null ? this.pointed() : null;
		const aim = this.aim ?? (target ? clamp(bottom, layerOf(target), layerOf(target) + layersOf(target) - 1) : bottom);
		const z = clamp(aim, bottom, top);
		this.aimed = aim;
		if (aim === z || !canvas.mousePosition || !this.doc?.shapes?.length) return { z, tall: null, slope: 0 };
		const st = areaState(this.doc.shapes[0], this.type, { z }, canvas.grid.size);
		const p = along(st, centerOf(canvas.grid.getOffset(canvas.mousePosition)));
		// Before it is aimed (the pointer still on the origin) there is no direction to tilt.
		return { z, tall: null, slope: p < 0.4 ? 0 : slopeTo(z, aim, p) };
	}

	/** Q and E, and the bar's buttons. */
	raise(by) {
		if (this.around()) return;
		const now = this.aims ? (this.aim ?? (this.height(), this.aimed)) : this.z;
		const to = Math.max(this.min, Math.min(this.max, now + by));
		if (this.aims) this.aim = to; else this.z = to;
		this.later();
	}

	key(event) {
		const k = String(event.key ?? "").toLowerCase(), el = event.target;
		if ((k !== "q" && k !== "e") || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
		if (/^(input|textarea|select|prose-mirror)$/i.test(el?.tagName ?? "") || el?.isContentEditable) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		this.raise(k === "e" ? 1 : -1);
	}

	/** The distance from the caster to the origin, with height, in PF2e's count (null: from its own space). */
	distance(st) {
		if (!this.caster || this.aims || this.around() === this.caster) return null;
		const size = canvas.grid.size, from = offsetsOf(this.caster).map(centerOf), half = size / 2;
		// A corner is as near as the nearest square touching it.
		const to = st.type === "emanation" ? [{ x: st.x, y: st.y }] : [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([i, j]) => centerOf(canvas.grid.getOffset({ x: st.x + i * half / 2, y: st.y + j * half / 2 })));
		const a = layerOf(this.caster), b = a + layersOf(this.caster) - 1, lo = st.type === "burst" ? st.z - 1 : st.z;
		const up = lo > b ? lo - b : st.z < a ? a - st.z : 0;
		const n = (v) => Math.round(Math.abs(v) / size);
		const best = (h) => Math.min(...from.flatMap((p) => to.map((q) => count(n(p.x - q.x), n(p.y - q.y), h))));
		return { total: best(up) * unit(), flat: best(0) * unit(), up: up * unit(), down: st.z < a };
	}

	draw() {
		const doc = this.doc;
		if (!doc?.shapes?.length) return;
		const st = stateOf(doc);
		if (!st) return;
		// PF2e's own fill follows (`_getCoveredGridSpaceOffsets`, wrapped below), only when the height changed.
		const key = `${st.z}|${st.slope.toFixed(3)}`;
		if (key !== this.drawn) { this.drawn = key; this.preview?.renderFlags?.set?.({ refreshGeometry: true }); }
		const cells = flatSquares(doc), low = groundSquares(doc, cells, st);
		const list = [];
		for (const d of knownDocs()) {
			const v = heightVerdict(doc, d, st);
			if (v.status === "out" || !v.center || (this.type === "emanation" && d === this.around())) continue;
			list.push({ doc: d, name: nameOf(d), z: layerOf(d), size: layersOf(d), w: Math.max(1, Math.round(d.width || 1)), status: v.status, center: v.center });
		}
		drawMap(cells, low, list.filter((c) => c.status === "hit"));
		this.panel(st, list, low);
	}

	panel(st, list, low) {
		const el = (this.el ??= panelEl(this));
		const { ground } = this, units = canvas.scene?.grid?.units || "ft", u = unit();
		const up = (z) => (z === ground ? L("Ground") : L(z > ground ? "Up" : "Down", { n: Math.abs(z - ground) * u, units }));
		const on = this.around();
		el.querySelector(".ah-lbl").textContent = L(this.aims ? "Aim" : "Height");
		const now = this.aims ? this.aimed : st.z;
		el.querySelector(".ah-z").textContent = on ? L("Of", { name: nameOf(on), height: up(now) }) : up(now);
		el.querySelector("[data-ah='-1']").disabled = !!on || now <= this.min;
		el.querySelector("[data-ah='1']").disabled = !!on || now >= this.max;
		const n = (s) => list.filter((c) => c.status === s).length;
		const words = [L("In", { n: n("hit") }), ...(n("above") ? [L("CountAbove", { n: n("above") })] : []), ...(n("below") ? [L("CountBelow", { n: n("below") })] : []), ...(low.length ? [] : [L("NoGround")])];
		el.querySelector(".ah-count").textContent = words.join(" · ");
		const side = el.querySelector(".ah-side"), far = this.distance(st);
		let html = "";
		if (sideOpens(st, ground, list)) {
			const parts = far ? [L("Across", { n: far.flat }), ...(far.up ? [L(far.down ? "PartDown" : "PartUp", { n: far.up })] : [])].join(", ") : "";
			html = sideViewHtml(st, {
				ground, list, unit: u,
				words: { title: L("SideView"), up, hit: L("Hit"), above: L("Above"), below: L("Below"), more: (k) => L("More", { n: k }) },
				head: L(this.aims ? "From" : "Origin", { height: up(st.z) }),
				note: far ? { text: L(this.range ? "DistanceOf" : "Distance", { n: far.total, range: this.range, units, parts }), warn: !!this.range && far.total > this.range } : null
			});
		}
		if (html !== this.html) { this.html = html; side.innerHTML = html; side.hidden = !html; }
		this.position(el.querySelector(".ah-bar"), side);
	}

	/** The bar over the hotbar; the side view to its right, off the middle of the map, faint while the pointer is on it. */
	position(bar, side) {
		const hot = document.getElementById("hotbar")?.getBoundingClientRect(), wide = window.innerWidth;
		const shown = hot && hot.width > 0 && hot.top > window.innerHeight / 2;
		const w = bar.offsetWidth, x = Math.max(4, (shown ? hot.left + hot.width / 2 : wide / 2) - w / 2), bottom = shown ? window.innerHeight - hot.top + 8 : 16;
		Object.assign(bar.style, { left: `${Math.round(x)}px`, bottom: `${Math.round(bottom)}px` });
		if (side.hidden) return;
		// The sidebar, open or closed, is Foundry's on the right.
		const sidebar = document.getElementById("sidebar")?.getBoundingClientRect(), edge = sidebar && sidebar.width > 0 && sidebar.left > wide / 2 ? sidebar.left : wide;
		const left = Math.max(4, Math.min(Math.max(x + w, shown ? hot.right : 0) + 8, edge - side.offsetWidth - 8));
		const over = left < x + w && left + side.offsetWidth > x; // no room beside the bar: above it
		Object.assign(side.style, { left: `${Math.round(left)}px`, bottom: `${Math.round(over ? bottom + bar.offsetHeight + 4 : 16)}px` });
		const box = side.getBoundingClientRect(), at = this.at;
		side.classList.toggle("faint", !!at && at.x > box.left - 20 && at.x < box.right + 20 && at.y > box.top - 20);
	}

	end() {
		if (this.ended) return;
		this.ended = true;
		if (this.frame) cancelAnimationFrame(this.frame);
		canvas.app?.view?.removeEventListener?.("pointermove", this.onMove);
		window.removeEventListener("keydown", this.onKey, true);
		this.el?.remove();
		clearMap();
		if (session === this) session = null;
	}
}

/** The bar and the side view. It takes no clicks but its two buttons': the map under it still works. */
function panelEl(placement) {
	const el = document.createElement("div");
	el.className = "lucd20-areaheight";
	el.innerHTML = `<div class="ah-side" hidden></div><div class="ah-bar"><b class="ah-title"></b><span class="ah-ctl"><span class="ah-lbl"></span><button type="button" data-ah="-1">Q −</button><span class="ah-z"></span><button type="button" data-ah="1">+ E</button></span><span class="ah-count"></span></div>`;
	el.querySelector(".ah-title").textContent = placement.title;
	for (const b of el.querySelectorAll("[data-ah]")) {
		b.setAttribute("aria-label", L(b.dataset.ah === "1" ? "Raise" : "Lower"));
		b.addEventListener("pointerdown", (event) => event.preventDefault()); // the map keeps the keyboard
		b.addEventListener("click", (event) => { event.preventDefault(); event.stopPropagation(); placement.raise(Number(b.dataset.ah)); });
	}
	document.body.append(el);
	return el;
}

/* -------------------------------------------- */
/*  On the map                                  */
/* -------------------------------------------- */

let layer = null;
function clearMap() {
	if (layer && !layer.destroyed) layer.destroy({ children: true });
	layer = null;
}

/** The edges of a group of squares: [x, y, dx, dy] per side with no neighbour. */
export function edgesOf(cells) {
	const s = canvas.grid.size, at = new Set(cells.map((o) => { const p = canvas.grid.getTopLeftPoint(o); return `${Math.round(p.x)},${Math.round(p.y)}`; }));
	const out = [];
	for (const o of cells) {
		const { x, y } = canvas.grid.getTopLeftPoint(o), free = (i, j) => !at.has(`${Math.round(x + i * s)},${Math.round(y + j * s)}`);
		if (free(0, -1)) out.push([x, y, 1, 0]);
		if (free(0, 1)) out.push([x, y + s, 1, 0]);
		if (free(-1, 0)) out.push([x, y, 0, 1]);
		if (free(1, 0)) out.push([x + s, y, 0, 1]);
	}
	return out;
}

/** An edge around squares on this Graphics: solid, or dashed (the widest reach of an area in the air). */
export function outline(g, cells, { color = GOLD, width = 3, alpha = 0.95, dashed = false } = {}) {
	const s = canvas.grid.size, d = s / 8;
	g.lineStyle(width, color, alpha);
	for (const [x, y, dx, dy] of edgesOf(cells)) {
		if (!dashed) { g.moveTo(x, y); g.lineTo(x + dx * s, y + dy * s); continue; }
		for (let k = 0; k < s; k += 2 * d) { g.moveTo(x + dx * k, y + dy * k); g.lineTo(x + dx * (k + d), y + dy * (k + d)); }
	}
	return g;
}

function drawMap(cells, low, hits) {
	clearMap();
	const parent = canvas.controls ?? canvas.interface;
	if (typeof parent?.addChild !== "function") return;
	layer = new PIXI.Container();
	layer.eventMode = "none";
	parent.addChild(layer);
	const g = new PIXI.Graphics();
	if (low.length < cells.length) outline(g, cells, { dashed: true, width: 2.5 });
	outline(g, low);
	const s = canvas.grid.size;
	for (const { doc } of hits) {
		const w = (doc.width || 1) * s, h = (doc.height || 1) * s;
		g.lineStyle(3, GOLD, 0.95).drawCircle(doc.x + w / 2, doc.y + h / 2, Math.max(w, h) * 0.54);
	}
	layer.addChild(g);
}

/* -------------------------------------------- */
/*  Wiring (from pf2eAreas)                     */
/* -------------------------------------------- */

export function enableAreaHeight(f) {
	feature = f;
	const layerProto = CONFIG.Canvas?.layers?.regions?.layerClass?.prototype ?? null;
	const target = typeof layerProto?.placeRegion === "function" ? layerProto : typeof canvas?.regions?.placeRegion === "function" ? canvas.regions : null;
	if (target) {
		f.wrap(target, "placeRegion", function (original, data, options = {}) {
			if (!f.get("height") || !square() || !TYPES.has(typeOf(data)) || data.shapes?.length !== 1) return original(data, options);
			session?.end();
			let mine;
			try { mine = session = new Placement(data); } catch (err) { error("Area height failed.", err); return original(data, options); }
			const onChange = (args) => { mine.change(args); return options.onChange?.(args); };
			let placed;
			try { placed = Promise.resolve(original(data, { ...options, onChange })); } catch (err) { mine.end(); throw err; }
			return placed.finally(() => mine.end());
		});
	}
	// PF2e's fill: the squares the area covers on the ground at its height, while placing and once placed.
	const regionProto = CONFIG.Region?.objectClass?.prototype;
	if (typeof regionProto?._getCoveredGridSpaceOffsets === "function") {
		f.wrap(regionProto, "_getCoveredGridSpaceOffsets", function (original) {
			const cells = original();
			try { return groundSquares(this.document, cells); } catch (err) { error("Area height failed.", err); return cells; }
		});
	}
	f.on("preCreateRegion", (region) => {
		if (!session || session.type !== typeOf(region) || region.shapes?.length !== 1) return;
		session.doc = region;
		const height = session.height();
		if (areaState(region.shapes[0], session.type, height, canvas.grid.size)) region.updateSource({ [`flags.${MODULE_ID}.height`]: height });
	});
	f.on("canvasTearDown", () => session?.end());
	f.onCleanup(() => { session?.end(); });
}

export const _test = { session: () => session, marks: () => layer, flatSquares };
