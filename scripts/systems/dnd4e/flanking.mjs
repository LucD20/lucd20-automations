import { MODULE_ID } from "./constants.mjs";
import { defineFeature } from "../../core/registry.js";
import { isShowing, registerOverlay, show } from "../../core/tactical-overlay.js";
import { areAllies, isDefeated } from "./utils.mjs";
import { NO_OPPORTUNITY } from "./reactions/opportunity.mjs";

/*
 * D&D 4e flanking overlay (owner, PLAN §32 D8, v0.99.0), the 4e counterpart of PF2e's rule 24.
 * Flanking (4e): you and an ally are both adjacent to the enemy, on opposite sides or corners of its space; a
 * creature that can't take opportunity actions (dazed, stunned, unconscious…) or can't see the enemy doesn't
 * flank. Flanking gives combat advantage (+2).
 * - Shown with the cover lines for the Cover card's seconds (core/tactical-overlay.js) when you select your
 *   token, target a creature or your token moves: a line to each ally you flank the target with, a broken
 *   shield over the target, and every free square next to it you could flank it from.
 * - While you drag your token: the squares stay shown; the one under it is filled stronger and the target gets
 *   the shield when you would flank it from there.
 * - Option "Combat advantage in the attack window" (on): attacking a target you flank ticks Combat Advantage.
 *   (verify) whether dnd4e 0.9.3 already ticks it for flanking; ticking it twice changes nothing.
 * Only tokens this user can see. Square grids only.
 */

let layer = null;
let timer = null;
let feature = null;

function ensureLayer() {
	if (layer && !layer.destroyed && layer.parent) return layer;
	layer = new PIXI.Container();
	layer.name = `${MODULE_ID}-flanking-4e`;
	layer.eventMode = "none";
	(canvas.controls ?? canvas.interface ?? canvas.stage).addChild(layer);
	return layer;
}

function clear() {
	if (layer && !layer.destroyed) layer.removeChildren().forEach((c) => c.destroy({ children: true }));
}

/* -------------------------------------------- */
/*  Geometry (grid squares)                     */
/* -------------------------------------------- */

const size = () => canvas.grid?.size ?? 100;
/** Footprint in squares: { x0, y0, x1, y1 } inclusive, from a document-like { x, y, width, height }. */
function footprint(doc) {
	const s = size();
	const x0 = Math.round(doc.x / s), y0 = Math.round(doc.y / s);
	return { x0, y0, x1: x0 + Math.max(1, Math.round(doc.width ?? 1)) - 1, y1: y0 + Math.max(1, Math.round(doc.height ?? 1)) - 1 };
}
const gap = (a, b) => Math.max(0, b.x0 - a.x1 - 1, a.x0 - b.x1 - 1, b.y0 - a.y1 - 1, a.y0 - b.y1 - 1);
/** Adjacent: touching, not overlapping. */
const adjacent = (a, b) => gap(a, b) === 0 && !(a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1);
const centre = (f) => ({ x: (f.x0 + f.x1 + 1) / 2, y: (f.y0 + f.y1 + 1) / 2 });

/**
 * Opposite sides or corners of the target's space: the line between the two centres passes through two
 * opposite edges of the target (corners included), as in the rules' diagram.
 */
export function oppositeSides(a, b, t) {
	const p = centre(a), q = centre(b);
	const left = t.x0, right = t.x1 + 1, top = t.y0, bottom = t.y1 + 1;
	const eps = 1e-9;
	const crossesX = (x) => (p.x - x) * (q.x - x) <= eps && (() => { const k = (x - p.x) / ((q.x - p.x) || eps); const y = p.y + k * (q.y - p.y); return y >= top - eps && y <= bottom + eps; })();
	const crossesY = (y) => (p.y - y) * (q.y - y) <= eps && (() => { const k = (y - p.y) / ((q.y - p.y) || eps); const x = p.x + k * (q.x - p.x); return x >= left - eps && x <= right + eps; })();
	return (crossesX(left) && crossesX(right)) || (crossesY(top) && crossesY(bottom));
}

/** Can this creature flank (alive, can take opportunity actions)? */
function canFlank(token) {
	if (!token?.actor || token.document?.hidden || isDefeated(token)) return false;
	return !NO_OPPORTUNITY.some((s) => token.actor.statuses?.has(s));
}

/** Visible allies of `token` adjacent to `target` that can flank it. */
function flankers(token, target) {
	const tf = footprint(target.document);
	return canvas.tokens.placeables.filter((t) => t !== token && t.id !== token.id && !t.isPreview && t.visible
		&& areAllies(token, t) && canFlank(t) && adjacent(footprint(t.document), tf));
}

/** The allies `token` (or a document-like position `at`) flanks `target` with; empty = not flanking. */
export function flankingAllies(token, target, at = null) {
	if (!token?.actor || !target?.actor || token === target || !canFlank(token) || !target.visible) return [];
	const mine = footprint(at ?? token.document), tf = footprint(target.document);
	if (!adjacent(mine, tf)) return [];
	return flankers(token, target).filter((a) => oppositeSides(mine, footprint(a.document), tf));
}

/** Free squares (top-left, in pixels) next to `target` from which `token` would flank it: [{ x, y, w, h }]. */
export function flankSquares(token, target) {
	if (!token?.actor || !target?.actor || token === target || !canFlank(token)) return [];
	const allies = flankers(token, target);
	if (!allies.length) return [];
	const s = size();
	const w = Math.max(1, Math.round(token.document.width ?? 1)), h = Math.max(1, Math.round(token.document.height ?? 1));
	const tf = footprint(target.document);
	const others = canvas.tokens.placeables.filter((t) => t.id !== token.id && !t.isPreview && t.visible && t.actor && !isDefeated(t)).map((t) => footprint(t.document));
	const out = [];
	for (let x = tf.x0 - w; x <= tf.x1 + 1; x++) {
		for (let y = tf.y0 - h; y <= tf.y1 + 1; y++) {
			const f = { x0: x, y0: y, x1: x + w - 1, y1: y + h - 1 };
			if (!adjacent(f, tf)) continue;
			if (others.some((o) => o.x0 <= f.x1 && f.x0 <= o.x1 && o.y0 <= f.y1 && f.y0 <= o.y1)) continue;
			if (allies.some((a) => oppositeSides(f, footprint(a.document), tf))) out.push({ x: x * s, y: y * s, w: w * s, h: h * s });
		}
	}
	return out;
}

/* -------------------------------------------- */
/*  Combat advantage in the attack window       */
/* -------------------------------------------- */

/** dnd4e.evaluateCommonAttackBonuses: flanking the target ticks Combat Advantage. */
export function onEvaluateCommonAttackBonuses(item, attacker, target, { bonuses } = {}) {
	if (!feature?.active || !feature.get("combatAdvantage") || !bonuses?.comAdv) return;
	const a = attacker?.object ?? attacker, t = target?.object ?? target;
	if (!a?.document || !t?.document) return;
	if (flankingAllies(a, t).length) bonuses.comAdv.shouldApply = true;
}

/* -------------------------------------------- */
/*  Drawing                                     */
/* -------------------------------------------- */

function brokenShield(x, y, s, color) {
	const g = new PIXI.Graphics();
	const w = s, h = s * 1.15;
	const crack = [[0.05 * w, -h / 2], [-0.08 * w, -h / 4], [0.08 * w, 0], [-0.05 * w, h / 4], [0, h / 2]];
	for (const side of [-1, 1]) {
		const pts = [[side * w / 2, -h / 2], ...crack, [side * w / 2, 0]];
		const shift = side * s * 0.08;
		g.lineStyle(Math.max(2, s * 0.06), 0x000000, 0.9);
		g.beginFill(color, 0.95);
		g.drawPolygon(pts.flatMap(([px, py]) => [x + px + shift, y + py]));
		g.endFill();
	}
	return g;
}

function sources() {
	const controlled = (canvas.tokens?.controlled ?? []).filter((t) => t.isOwner !== false && t.actor);
	const previews = (canvas.tokens?.preview?.children ?? []).filter((p) => p.isPreview && controlled.some((c) => c.id === p.id));
	return { controlled, previews };
}

export function draw() {
	clear();
	if (!feature?.active || !canvas?.ready || !game.user.targets?.size) return;
	const { controlled, previews } = sources();
	const dragging = previews.length > 0;
	if (!dragging && !isShowing()) return;
	const container = ensureLayer();
	const s = size();
	const color = 0xe0a040;
	const shields = new Set();
	for (const token of controlled) {
		const preview = previews.find((p) => p.id === token.id);
		for (const target of game.user.targets ?? []) {
			if (!target.visible || target === token) continue;
			const g = new PIXI.Graphics();
			for (const sq of flankSquares(token, target)) {
				const under = preview && Math.round(preview.document.x) === Math.round(sq.x) && Math.round(preview.document.y) === Math.round(sq.y);
				g.lineStyle(2, color, under ? 1 : 0.7);
				g.beginFill(color, under ? 0.45 : 0.16);
				g.drawRect(sq.x + 2, sq.y + 2, sq.w - 4, sq.h - 4);
				g.endFill();
				if (under) shields.add(target);
			}
			if (!dragging) {
				const allies = flankingAllies(token, target);
				for (const ally of allies) {
					g.lineStyle(Math.max(3, s * 0.04), 0x000000, 0.6);
					g.moveTo(token.center.x, token.center.y).lineTo(ally.center.x, ally.center.y);
					g.lineStyle(Math.max(2, s * 0.025), color, 0.95);
					g.moveTo(token.center.x, token.center.y).lineTo(ally.center.x, ally.center.y);
				}
				if (allies.length) shields.add(target);
			}
			container.addChild(g);
		}
	}
	const icon = Math.max(18, s * 0.32);
	for (const target of shields) container.addChild(brokenShield(target.center.x, target.document.y + icon * 0.15, icon, color));
}

function schedule() {
	if (timer) clearTimeout(timer);
	timer = setTimeout(() => { timer = null; draw(); }, 40);
}

defineFeature({
	id: "dnd4eFlanking",
	category: "dnd4e",
	systems: ["dnd4e"],
	scope: "client",
	defaultEnabled: true,
	settings: {
		combatAdvantage: { kind: "boolean", default: true, scope: "client" }
	},
	enable(f) {
		feature = f;
		f.onCleanup(registerOverlay("flanking4e", schedule));
		f.on("targetToken", (user) => { if (user.isSelf) show(); });
		f.on("controlToken", (token, controlled) => { if (controlled) show(); else schedule(); });
		f.on("updateToken", (doc, changes) => {
			if (("x" in changes || "y" in changes) && (canvas.tokens?.controlled ?? []).some((t) => t.id === doc.id)) show();
			else if (isShowing()) schedule();
		});
		f.on("refreshToken", (token) => {
			if (!game.user.targets?.size) return;
			if (token.isPreview || isShowing()) schedule();
		});
		f.on("deleteToken", schedule);
		f.on("canvasReady", schedule);
		f.on("canvasTearDown", () => { layer = null; });
		const up = () => setTimeout(schedule, 120);
		document.addEventListener("pointerup", up);
		f.onCleanup(() => {
			document.removeEventListener("pointerup", up);
			clearTimeout(timer);
			clear();
			layer?.destroy?.({ children: true });
			layer = null;
			feature = null;
		});
		schedule();
	}
});
