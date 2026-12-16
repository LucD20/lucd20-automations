import { MODULE_ID } from "../constants.mjs";
import { setting } from "../utils.mjs";
import { reachable, offsetOf } from "./reach.mjs";
import { getState, isCombatantsTurn } from "../actions/state.mjs";
import { speedFor } from "../actions/movement.mjs";
import { AREA_COLORS, drawArea, drawTarget } from "../../../core/area-outline.js";

/*
 * D11 (PLAN §32, look §32.6 "Outline"): while you drag your own token in a started combat, the squares
 * it can reach with this move action (what is left of the current one on its turn, else its walk speed)
 * are outlined, and those a second move action adds are dotted and fainter; white brackets on the
 * square under the dragged token. Only creatures this user can see block the squares (nothing hidden
 * shows through), and difficult terrain is not counted (owner: "regions are enough").
 * Option "While dragging, show where you can go" on Click-to-move & charge (per player).
 */

let layer = null;
let cache = null; // { id, at, first, second }

function ensureLayer() {
	if (layer && !layer.destroyed && layer.parent) return layer;
	layer = new PIXI.Container();
	layer.name = `${MODULE_ID}-drag-reach`;
	layer.eventMode = "none";
	layer.area = layer.addChild(new PIXI.Graphics()); // drawn once per drag
	layer.mark = layer.addChild(new PIXI.Graphics()); // the square under the token, as it moves
	(canvas.controls ?? canvas.interface ?? canvas.stage).addChild(layer);
	return layer;
}

export function clearDragReach() {
	cache = null;
	if (layer && !layer.destroyed) { layer.area.clear(); layer.mark.clear(); }
}

/** How far this move action goes, and the speed of a further one. */
export function moveBudget(token) {
	const combatant = token.combatant ?? token.document?.combatant;
	const speed = speedFor(token.actor, "walk");
	if (!combatant || !isCombatantsTurn(combatant)) return { first: speed, speed };
	const block = getState(combatant).movement;
	const left = block && ["walk", "run"].includes(block.mode) ? block.budget - block.used : 0;
	return { first: left > 0 ? left : speed, speed };
}

/** The squares of this move action and of a second one ({i, j}; the start square in the first). */
export function reachSets(token) {
	const { first, speed } = moveBudget(token);
	const all = reachable(token, { mode: "shift", squares: first + speed });
	const start = offsetOf(token.document);
	const a = [start], b = [];
	for (const d of all.values()) (d.steps <= first ? a : b).push(d.pos);
	return { first: a, second: b, budget: first };
}

function dragged() {
	const previews = canvas.tokens?.preview?.children ?? [];
	if (previews.length !== 1) return null;
	const preview = previews[0];
	const token = canvas.tokens.get?.(preview.id) ?? canvas.tokens.placeables.find((t) => t.id === preview.id);
	if (!token?.actor || !token.isOwner) return null;
	const combat = token.combatant?.combat ?? token.document?.combatant?.combat;
	if (!combat?.started) return null;
	return { token, preview };
}

/** Called while a token preview refreshes (dragging). */
export function drawDragReach() {
	const d = canvas?.ready && canvas.tokens ? dragged() : null;
	if (!d || !setting("dragReach") || canvas.grid?.type !== (CONST.GRID_TYPES?.SQUARE ?? 1)) return clearDragReach();
	const { token, preview } = d;
	const at = `${token.document.x},${token.document.y}`;
	const size = canvas.grid.size, color = AREA_COLORS.move;
	const c = ensureLayer();
	if (cache?.id !== token.id || cache.at !== at) {
		cache = { id: token.id, at, ...reachSets(token) };
		c.area.clear();
		drawArea(c.area, cache.second, { size, color, fill: 0.07, outline: false });
		drawArea(c.area, [...cache.first, ...cache.second], { size, color, fill: 0, dotted: true, alpha: 0.85, skip: cache.first });
		drawArea(c.area, cache.first, { size, color, fill: 0.2 });
	}
	c.mark.clear();
	const w = Math.max(1, Math.round(token.document.width)) * size, h = Math.max(1, Math.round(token.document.height)) * size;
	const x = Math.round(preview.document.x / size) * size, y = Math.round(preview.document.y / size) * size;
	drawTarget(c.mark, { x, y, w, h }, { size, color, ring: false });
}
