import { MODULE_ID } from "../constants.mjs";
import { F, setting, log, tokenForActor, footprint, gridDistance } from "../utils.mjs";
import { pickMovement, moveTokenAlong } from "../movement/picker.mjs";
import { specialOf } from "./parse.mjs";

/*
 * Monster powers that need more than a rider (PLAN §31), recognised by their text so other monsters with
 * the same wording work too (patterns in parse.mjs SPECIAL_PATTERNS), run when the power is used
 * (dnd4e.usePower). Encounter by encounter of The Slaying Stone:
 *   E1 Ravenous Wolf, Drag Away: "moves half its speed and pulls a creature it has grabbed with it.
 *      Neither … provokes opportunity attacks": the wolf's squares are picked (a shift: no opportunity
 *      attacks), then the grabbed creature follows into the square the wolf left.
 */

/** Creatures this actor is grabbing (Grabbed effects whose source or origin is it). */
export function grabbedBy(actor) {
	return canvas.tokens.placeables.filter((t) => t.actor?.effects?.some((e) => e.statuses?.has?.("grabbed") && !e.disabled
		&& (e.origin === actor.uuid || e.flags?.[MODULE_ID]?.source === actor.uuid)));
}

const halfSpeed = (actor) => Math.floor((Number(actor?.system?.movement?.walk?.value) || 6) / 2);

/** key (as in parse.mjs SPECIAL_PATTERNS) → use(item, actor, token). */
const SPECIALS = {
	dragAway: async (item, actor, me) => {
		const held = grabbedBy(actor);
		if (!held.length) return ui.notifications.warn(F("Monster.NothingGrabbed", { name: actor.name, power: item.name }));
		const prey = held.sort((a, b) => gridDistance(me, a) - gridDistance(me, b))[0];
		const f = footprint(me);
		const start = { i: f.y0, j: f.x0 };
		const result = await pickMovement({ token: me, mode: "shift", squares: halfSpeed(actor), power: item.name, moveOptions: { countMovement: false } });
		const path = result?.path ?? [];
		if (!result?.moved || !path.length) return;
		// The prey goes where the wolf was a step before the end, through the wolf's earlier squares.
		const trail = [start, ...path.slice(0, -1)];
		await moveTokenAlong(prey.document, trail, { forced: true });
		log("drag away", actor.name, prey.name, trail);
	},
};

/** dnd4e.usePower: the special part of a monster power, if it has one. */
export async function onUsePower(item, actor) {
	if (actor?.type !== "NPC" || !setting("monsterTraits")) return false;
	const me = tokenForActor(actor);
	if (!me) return false;
	const key = specialOf(item);
	if (!key || !SPECIALS[key]) return false;
	await SPECIALS[key](item, actor, me);
	return true;
}

export const _test = { SPECIALS };
