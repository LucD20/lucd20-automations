import { MODULE_ID } from "./constants.mjs";
import { L, setting, tokenForActor } from "./utils.mjs";
import { computeCover, COVER, isSquareGrid } from "./cover.mjs";
import { distanceText, claimed, refreshRange } from "../../features/instant-range.js";
import { isShowing, registerOverlay, show } from "../../core/tactical-overlay.js";

/*
 * Client-side preview: while you target a token, draw the best set of cover lines from your
 * token to each target. Green = clear, red = blocked by a wall, orange = blocked by a creature
 * (creatures only matter for ranged attacks).
 * v0.99.0 (owner: "just like 2e, fade the cover after 5 seconds"): shown for the Cover card's "Show for
 * (seconds)" after you select your token, target a creature or your token moves (core/tactical-overlay.js,
 * shared with the flanking overlay); 0 = always, as before.
 */

let layer = null;
let redrawTimer = null;

function attackerToken() {
	return canvas.tokens.controlled[0] ?? tokenForActor(game.user.character) ?? null;
}

function ensureLayer() {
	if (layer && !layer.destroyed && layer.parent) return layer;
	layer = new PIXI.Container();
	layer.name = `${MODULE_ID}-cover-preview`;
	layer.eventMode = "none";
	// Above the tokens (owner, v0.62.0: the lines were under them).
	(canvas.controls ?? canvas.interface ?? canvas.stage).addChild(layer);
	return layer;
}

export function clearPreview() {
	if (claimed.size) { claimed.clear(); refreshRange(); }
	if (layer && !layer.destroyed) layer.removeChildren().forEach((c) => c.destroy({ children: true }));
}

function label(level, prefix) {
	const key = level === COVER.SUPERIOR ? "Cover.Superior" : level === COVER.COVER ? "Cover.Cover" : "Cover.None";
	return `${prefix}: ${L(key)}`;
}

function makeText(text, color) {
	const style = { fontFamily: "Signika", fontSize: Math.max(18, Math.round((canvas.grid?.size ?? 100) * 0.19)), fill: color, stroke: 0x000000, strokeThickness: Math.max(4, Math.round((canvas.grid?.size ?? 100) * 0.05)), align: "center" };
	const Precise = foundry.canvas?.containers?.PreciseText ?? globalThis.PreciseText;
	return Precise ? new Precise(text, new PIXI.TextStyle(style)) : new PIXI.Text(text, style);
}

export function drawPreview() {
	clearPreview();
	if (!setting("coverPreview") || !canvas?.ready || !isSquareGrid() || !isShowing()) return;
	const attacker = attackerToken();
	if (!attacker) return;
	const container = ensureLayer();
	const hadClaims = claimed.size;

	for (const target of game.user.targets) {
		if (target === attacker) continue;
		const result = computeCover(attacker, target);
		if (!result) continue;
		const shown = result.ranged;
		const g = new PIXI.Graphics();
		for (const line of shown.lines) {
			const color = line.wall ? 0xe53935 : line.creature ? 0xfb8c00 : 0x43a047;
			g.lineStyle(3, color, 0.9);
			g.moveTo(line.a.x, line.a.y);
			g.lineTo(line.b.x, line.b.y);
		}
		g.beginFill(0xffffff, 0.9).lineStyle(0).drawCircle(shown.origin.x, shown.origin.y, 4).endFill();
		container.addChild(g);

		// One line when melee and ranged agree (owner, v0.68.0: the Portuguese text was too big).
		const lines = result.ranged.level === result.walls.level ? [label(result.walls.level, L("Cover.Label"))]
			: [label(result.walls.level, L("Cover.MeleeLabel")), label(result.ranged.level, L("Cover.RangedLabel"))];
		if (shown.noLineOfEffect) lines.push(L("Cover.NoLoE"));
		const worst = Math.max(result.walls.level, result.ranged.level);
		const color = worst === COVER.SUPERIOR ? 0xff8a80 : worst === COVER.COVER ? 0xffd180 : 0xb9f6ca;
		// The distance too (owner, Q248), and Instant Range leaves this target to this label.
		const range = distanceText(attacker, target);
		if (range) { lines[0] = `${range} · ${lines[0]}`; claimed.add(target.document.id); }
		const text = makeText(lines.join("\n"), color);
		text.anchor?.set(0.5, 1);
		text.position.set(target.center.x, target.document.y - 4);
		container.addChild(text);
	}
	if (claimed.size || hadClaims) refreshRange();
}

/** Debounced redraw (token movement fires many refresh events). */
export function scheduleRedraw() {
	if (redrawTimer) clearTimeout(redrawTimer);
	redrawTimer = setTimeout(() => {
		redrawTimer = null;
		if (game.user.targets.size) drawPreview();
		else clearPreview();
	}, 60);
}

export function registerPreviewHooks() {
	registerOverlay("cover4e", scheduleRedraw);
	Hooks.on("targetToken", (user) => {
		if (user.isSelf) show();
	});
	Hooks.on("controlToken", (token, controlled) => (controlled ? show() : scheduleRedraw()));
	Hooks.on("updateToken", (doc, changes) => {
		if (("x" in changes || "y" in changes) && (canvas.tokens?.controlled ?? []).some((t) => t.id === doc.id)) show();
	});
	Hooks.on("refreshToken", (token) => {
		if (!game.user.targets.size || !isShowing()) return;
		if (token.controlled || game.user.targets.has(token)) scheduleRedraw();
	});
	Hooks.on("updateWall", () => scheduleRedraw());
	Hooks.on("canvasTearDown", () => {
		layer = null;
	});
}
