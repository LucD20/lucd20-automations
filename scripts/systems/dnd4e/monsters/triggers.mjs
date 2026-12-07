import { setting, log, footprint, areEnemies, isDefeated } from "../utils.mjs";
import { postCard, canReact } from "../reactions/triggers.mjs";
import { monsterTriggersOf } from "./parse.mjs";

/*
 * Monster triggered powers the general reaction cards (reactions/triggers.mjs) don't recognise (PLAN §31),
 * read from the "Trigger:" line. A card, whispered to the GM (and the monster's owners), with a button that
 * uses the power; its effect (a shift, an attack) then runs as usual.
 *   enemyAdjacent      "an enemy moves adjacent to the kobold"
 *   shiftsAway         "an adjacent enemy shifts away from the kobold"
 *   enemyNearMoves     "an enemy within 5 squares of the goblin moves"
 */

/** Squares between a footprint placed at (x, y) and a token. */
function distanceAt(x, y, w, h, other) {
	const s = canvas.grid.size;
	const a = { x0: Math.round(x / s), y0: Math.round(y / s) };
	a.x1 = a.x0 + Math.max(1, Math.round(w)) - 1; a.y1 = a.y0 + Math.max(1, Math.round(h)) - 1;
	const b = footprint(other);
	return Math.max(Math.max(0, b.x0 - a.x1, a.x0 - b.x1), Math.max(0, b.y0 - a.y1, a.y0 - b.y1));
}

const isShift = (movement) => {
	const ws = movement?.passed?.waypoints ?? [];
	return ws.length > 0 && ws.every((w) => !w.action || w.action === "shift");
};

/** moveToken (active GM): enemies moving near monsters with movement triggers. */
export async function onMoveToken(tokenDoc, movement) {
	if (!setting("monsterTriggers") || !game.users.activeGM?.isSelf || !game.combat?.started) return;
	const mover = tokenDoc.object;
	const origin = movement?.origin, dest = movement?.destination ?? tokenDoc;
	if (!mover || !origin) return;
	for (const t of canvas.tokens.placeables) {
		const actor = t.actor;
		if (!actor || actor.type !== "NPC" || t === mover || isDefeated(t) || !areEnemies(t, mover)) continue;
		const before = distanceAt(origin.x, origin.y, tokenDoc.width, tokenDoc.height, t);
		const after = distanceAt(dest.x ?? tokenDoc.x, dest.y ?? tokenDoc.y, tokenDoc.width, tokenDoc.height, t);
		const powers = [];
		let reason = null;
		for (const p of actor.items) {
			for (const trig of monsterTriggersOf(p)) {
				if (!canReact(actor, p)) continue;
				let fires = false;
				if (trig.kind === "shiftsAway") fires = before <= 1 && after > 1 && isShift(movement);
				else if (trig.kind === "enemyAdjacent") fires = before > 1 && after <= 1;
				else if (trig.kind === "enemyNearMoves") fires = before <= trig.range || after <= trig.range;
				if (!fires || powers.includes(p)) continue;
				powers.push(p);
				reason ??= trig.kind;
			}
		}
		if (!powers.length) continue;
		const key = { shiftsAway: "Monster.ReasonShiftsAway", enemyAdjacent: "Monster.ReasonAdjacent", enemyNearMoves: "Monster.ReasonNearMoves" }[reason];
		await postCard({ actor, token: t, powers, reasonKey: key, reasonData: { enemy: tokenDoc.name, actor: t.name }, targetToken: mover });
		log("monster movement trigger", t.name, reason, tokenDoc.name);
	}
}
