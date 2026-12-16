import { specialOf } from "../monsters/parse.mjs";

/*
 * Powers that let *you* shift as part of them ("Shift 1 square before or after you attack",
 * "O bárbaro ajusta 2 quadrados antes de atacar") grant a free shift that doesn't cost a move action.
 * Shifts of the target or an ally ("the target shifts", "um aliado ajusta") are ignored.
 */

/** actor uuid → the open "shift before or after" choice of the power just used (resolves when picked or skipped). */
export const shiftPicks = new Map();

const PATTERNS = [
	/\bshifts?\s+(?:up to\s+)?(\d+)\s+squares?/gi,
	/\bajust(?:a|e|ar|am)\s+(?:at[ée]\s+)?(\d+)\s+quadrados?/gi,
];
const OTHERS = /(target|ally|allies|enemy|creature|alvo|aliad[oa]s?|inimigo|criatura)\s*(can\s*|pode\s*)?$/i;

function plain(html) {
	return String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ");
}

/** Number of squares the power lets its user shift for free (0 = none). */
export function freeShiftFor(item) {
	const sys = item?.system;
	if (item?.type !== "power" || !sys) return 0;
	if (specialOf(item) === "shiftPull") return 0; // a monster's shift-and-pull: monsters/specials.mjs picks both
	const texts = [sys.special, sys.effect?.detail, sys.hit?.detail, plain(sys.description?.value)];
	let best = 0;
	for (const text of texts) {
		if (!text) continue;
		for (const re of PATTERNS) {
			re.lastIndex = 0;
			for (const m of String(text).matchAll(re)) {
				const before = text.slice(Math.max(0, m.index - 25), m.index);
				if (OTHERS.test(before)) continue;
				best = Math.max(best, Number(m[1]) || 0);
			}
		}
	}
	return best;
}

/**
 * When the free shift happens: "before" ("Before the attack, you shift 2 squares"), "after" (an attack
 * power whose shift is just an Effect/Hit line, like a monster's "Effect: The wolf shifts up to 4 squares"),
 * or "any" ("before or after you attack", and powers without an attack).
 */
export function freeShiftTiming(item) {
	const sys = item?.system ?? {};
	const text = [sys.special, sys.effect?.detail, sys.hit?.detail, plain(sys.description?.value)].filter(Boolean).join(" ");
	// "shift 1 square, then make a basic attack" (Fox's Cunning) is a shift before the attack too
	const before = /\bbefore\b|\bantes\b|\bshifts?\s+(?:up to\s+)?\d+\s+squares?,?\s+then\b|\bajust\w*\s+(?:at[ée]\s+)?\d+\s+quadrados?\s*(?:e,?\s*)?em seguida/i.test(text);
	const after = /\bafter\b|\bdepois\b/i.test(text);
	if (before && after) return "any";
	if (before) return "before";
	return sys.attack?.isAttack ? "after" : "any";
}
