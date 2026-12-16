import { MODULE_ID, KIND } from "./constants.mjs";
import { setting } from "./utils.mjs";

/*
 * Badges on a token for quarry / curse / mark. v0.100.0 (owner's pick, PLAN §32.6, mockup
 * docs/mockups/mark-badges-4e.html row A, "Pennants"): a small pennant per mark hanging from a gold rod
 * just above the token's top edge, right to left: the kind's colour and symbol on the cloth, the face of
 * whoever applied it as the pin. While badges are on, the effect's usual status icon on the left is
 * hidden (showIcon: NEVER) so each mark shows once.
 */

export const BADGE_KINDS = {
	[KIND.QUARRY]: { color: 0x2e7d32, light: 0x7ccf82, deep: 0x1d5a28, glyph: "quarry", icon: `modules/${MODULE_ID}/assets/dnd4e/quarry.svg` },
	[KIND.CURSE]: { color: 0x7b1fa2, light: 0xc08df0, deep: 0x4b1f78, glyph: "curse", icon: `modules/${MODULE_ID}/assets/dnd4e/curse.svg` },
	[KIND.MARK]: { color: 0xc62828, light: 0xf2796b, deep: 0x8a1f1c, glyph: "mark", icon: `modules/${MODULE_ID}/assets/dnd4e/mark.svg` },
};

const ROD = 0xd9c48d, TRIM = 0xf1dfa8, PIN = 0xe9d7a0;

/** The kind's symbol in white, drawn in a ±10 box scaled by `k`, centred on (x, y). */
function drawGlyph(g, kind, x, y, k) {
	const w = Math.max(1, 2 * k);
	const P = (px, py) => [x + px * k, y + py * k];
	g.lineStyle({ width: w, color: 0xffffff, alpha: 1, cap: "round", join: "round" });
	if (kind === "quarry") {
		g.drawCircle(x, y, 5.6 * k);
		for (const [a, b] of [[[0, -10], [0, -4.5]], [[0, 4.5], [0, 10]], [[-10, 0], [-4.5, 0]], [[4.5, 0], [10, 0]]]) g.moveTo(...P(...a)).lineTo(...P(...b));
		g.lineStyle(0).beginFill(0xffffff).drawCircle(x, y, 1.5 * k).endFill();
	} else if (kind === "curse") {
		// An eye: two arcs, and the slit
		g.moveTo(...P(-9.5, 0)).quadraticCurveTo(...P(0, -8.5), ...P(9.5, 0)).quadraticCurveTo(...P(0, 8.5), ...P(-9.5, 0));
		g.lineStyle(0).beginFill(0xffffff).drawEllipse(x, y, 1.8 * k, 4.2 * k).endFill();
	} else {
		// A shield with a cross
		g.moveTo(...P(0, -9.5)).lineTo(...P(8, -6.5)).lineTo(...P(8, -0.5)).bezierCurveTo(...P(8, 5), ...P(4.5, 8.2), ...P(0, 10))
			.bezierCurveTo(...P(-4.5, 8.2), ...P(-8, 5), ...P(-8, -0.5)).lineTo(...P(-8, -6.5)).closePath();
		g.moveTo(...P(0, -4.5)).lineTo(...P(0, 4.5)).moveTo(...P(-3.5, -0.5)).lineTo(...P(3.5, -0.5));
	}
}

/** Where the pennants go on a token of w × h (token-local pixels). */
export function pennantLayout(tokenW, tokenH, n) {
	const S = Math.min(tokenW, tokenH);
	const w = Math.max(13, S * 0.2), h = w * 1.55, gap = Math.max(2, S * 0.03);
	const y0 = -S * 0.13, right = tokenW - S * 0.06;
	const left = right - n * w - (n - 1) * gap;
	return { w, h, gap, y0, right, left, xs: Array.from({ length: n }, (_, i) => right - (i + 1) * w - i * gap) };
}

const CONTAINER = `${MODULE_ID}-badges`;

function badgeEntries(token) {
	const actor = token.actor;
	if (!actor) return [];
	const entries = [];
	for (const e of actor.effects) {
		if (e.disabled) continue;
		const flags = e.flags?.[MODULE_ID];
		if (BADGE_KINDS[flags?.kind]) {
			entries.push({ kind: flags.kind, portrait: flags.portrait || BADGE_KINDS[flags.kind].icon, id: e.id });
		} else if (e.statuses?.has("mark")) {
			// Marks applied by the dnd4e system itself (e.g. a Fighter's power): show the marker too
			const markerUuid = e.system?.changes?.find((c) => c.key === "system.marker")?.value;
			const marker = markerUuid ? fromUuidSync(markerUuid) : null;
			const markerToken = marker?.getActiveTokens?.()[0];
			const portrait = markerToken?.document.texture.src || marker?.img || BADGE_KINDS[KIND.MARK].icon;
			entries.push({ kind: KIND.MARK, portrait, id: e.id });
		}
	}
	return entries;
}

async function texture(src) {
	const load = foundry.canvas?.loadTexture ?? globalThis.loadTexture;
	try {
		return await load(src);
	} catch (err) {
		return null;
	}
}

export async function refreshBadges(token) {
	if (!token?.actor || token.destroyed) return;
	const entries = setting("tokenBadges") ? badgeEntries(token) : [];
	const signature = entries.map((e) => `${e.kind}:${e.portrait}`).join("|") + `@${token.w}`;
	let container = token.getChildByName?.(CONTAINER);
	if (container && container.d4eaSignature === signature) return;
	if (container) {
		token.removeChild(container);
		container.destroy({ children: true });
	}
	if (!entries.length) return;

	container = new PIXI.Container();
	container.name = CONTAINER;
	container.d4eaSignature = signature;
	container.eventMode = "none";
	token.addChild(container);

	const { w, h, y0, right, left, xs } = pennantLayout(token.w, token.h, entries.length);
	// The rod
	const rod = new PIXI.Graphics();
	rod.lineStyle({ width: Math.max(3, w * 0.2), color: 0x000000, alpha: 0.6, cap: "round" }).moveTo(left - w * 0.2, y0).lineTo(right + w * 0.2, y0);
	rod.lineStyle({ width: Math.max(1.5, w * 0.1), color: ROD, alpha: 1, cap: "round" }).moveTo(left - w * 0.2, y0).lineTo(right + w * 0.2, y0);
	container.addChild(rod);

	for (const [i, entry] of entries.entries()) {
		const kind = BADGE_KINDS[entry.kind];
		const bx = xs[i];
		const pennant = new PIXI.Container();
		pennant.name = `pennant-${entry.kind}`;
		const cloth = [bx, y0, bx + w, y0, bx + w, y0 + h, bx + w / 2, y0 + h - w * 0.34, bx, y0 + h];
		const g = new PIXI.Graphics();
		g.beginFill(0x000000, 0.45).drawPolygon(cloth.map((v, k) => v + (k % 2 ? 1.5 : 1))).endFill();
		g.lineStyle(1, 0x000000, 0.7).beginFill(kind.deep).drawPolygon(cloth).endFill();
		// The light top of the cloth, fading down (a gradient in steps)
		g.lineStyle(0);
		for (let k = 0; k < 4; k++) g.beginFill(kind.light, 0.55 * (1 - k / 4)).drawRect(bx + 0.5, y0 + (h * 0.25 * k) / 4, w - 1, (h * 0.25) / 4).endFill();
		// The trim inside the edge
		g.lineStyle({ width: Math.max(0.7, w * 0.04), color: TRIM, alpha: 0.7, join: "round" })
			.moveTo(bx + w * 0.1, y0 + w * 0.1).lineTo(bx + w * 0.1, y0 + h - w * 0.12)
			.lineTo(bx + w * 0.5, y0 + h - w * 0.39).lineTo(bx + w * 0.9, y0 + h - w * 0.12).lineTo(bx + w * 0.9, y0 + w * 0.1);
		drawGlyph(g, kind.glyph, bx + w / 2, y0 + h * 0.56, w / 30);
		pennant.addChild(g);

		// The pin: whoever applied it
		const cx = bx + w / 2, cy = y0 + w * 0.02, r = w * 0.34, rw = Math.max(1, w * 0.06);
		const pin = new PIXI.Graphics();
		pin.lineStyle(1, 0x000000, 0.65).beginFill(PIN).drawCircle(cx, cy, r + rw).endFill();
		pin.lineStyle(0).beginFill(kind.deep).drawCircle(cx, cy, r).endFill();
		pennant.addChild(pin);
		const tex = entry.portrait !== kind.icon ? await texture(entry.portrait) : null;
		if (container.destroyed) return;
		if (tex) {
			const sprite = new PIXI.Sprite(tex);
			sprite.anchor.set(0.5);
			sprite.position.set(cx, cy);
			sprite.scale.set((r * 2) / Math.max(1, Math.min(tex.width, tex.height)));
			const mask = new PIXI.Graphics().beginFill(0xffffff).drawCircle(cx, cy, r).endFill();
			pennant.addChild(mask, sprite);
			sprite.mask = mask;
		}
		container.addChild(pennant);
	}
}

function hasBadge(effectData) {
	const kind = effectData.flags?.[MODULE_ID]?.kind;
	const statuses = effectData.statuses instanceof Set ? effectData.statuses : new Set(effectData.statuses ?? []);
	return !!BADGE_KINDS[kind] || statuses.has("mark");
}

const NEVER = () => CONST.ACTIVE_EFFECT_SHOW_ICON?.NEVER ?? 0;

/** Existing quarry/curse/mark effects on the scene: hide their left-side icon too (active GM). */
async function hideExistingIcons() {
	if (!setting("tokenBadges") || !game.users.activeGM?.isSelf || !canvas.ready) return;
	const seen = new Set();
	for (const token of canvas.tokens.placeables) {
		const actor = token.actor;
		if (!actor || seen.has(actor)) continue;
		seen.add(actor);
		const updates = actor.effects.filter((e) => hasBadge(e) && e.showIcon !== NEVER()).map((e) => ({ _id: e.id, showIcon: NEVER() }));
		if (updates.length) await actor.updateEmbeddedDocuments("ActiveEffect", updates).catch(() => {});
	}
}

export function registerBadgeHooks() {
	Hooks.on("preCreateActiveEffect", (effect, data) => {
		if (setting("tokenBadges") && hasBadge(effect)) effect.updateSource({ showIcon: NEVER() });
	});
	Hooks.on("canvasReady", () => hideExistingIcons());
	Hooks.on("refreshToken", (token) => {
		refreshBadges(token);
	});
	const refreshFor = (effect) => {
		const actor = effect.parent;
		if (!(actor instanceof Actor)) return;
		for (const t of actor.getActiveTokens()) refreshBadges(t);
	};
	Hooks.on("createActiveEffect", refreshFor);
	Hooks.on("deleteActiveEffect", refreshFor);
	Hooks.on("updateActiveEffect", refreshFor);
}
