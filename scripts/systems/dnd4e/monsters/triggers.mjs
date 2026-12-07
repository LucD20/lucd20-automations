import { MODULE_ID } from "../constants.mjs";
import { F, setting, log, footprint, areEnemies, areAllies, isDefeated } from "../utils.mjs";
import { postCard, canReact } from "../reactions/triggers.mjs";
import { monsterTriggersOf, TRAIT_PATTERNS } from "./parse.mjs";
import { trait, auraSize, mountOf } from "./traits.mjs";
import { wasOpportunity } from "./powers.mjs";

/*
 * Monster triggered powers the general reaction cards (reactions/triggers.mjs) don't recognise (PLAN §31),
 * read from the "Trigger:" line. A card, whispered to the GM (and the monster's owners), with a button that
 * uses the power; its effect (a shift, an attack) then runs as usual.
 *   enemyAdjacent      "an enemy moves adjacent to the kobold"
 *   shiftsAway         "an adjacent enemy shifts away from the kobold"
 *   enemyNearMoves     "an enemy within 5 squares of the goblin moves"
 *   missed             "the goblin is missed by an attack" (Goblin Tactics)
 *   hitByOpportunity   "an enemy hits Krayd with an opportunity attack" (Path of Blood)
 *   hitWhileMounted    "Hu-Jat is hit by an attack while mounted": when its token sits on an ally's (mountOf)
 *   Mercenary's Trap   (an aura trait) "any enemy within the aura who is flanked by Vohx's allies moves willingly":
 *                      flanked where it started (allies adjacent on opposite sides); a card with the flankers'
 *                      melee basic attacks (an opportunity action)
 *   markedAttacksOther "an adjacent enemy that is marked by the wolf makes an attack that does not include the wolf"
 *   guardAttacked      "an adjacent enemy attacks a creature guarded by the iron defender": any ally of the
 *                      defender counts as guarded (the GM decides on the card)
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
export async function onMoveToken(tokenDoc, movement, operation) {
	if (!setting("monsterTriggers") || !game.users.activeGM?.isSelf || !game.combat?.started) return;
	const mover = tokenDoc.object;
	const origin = movement?.origin, dest = movement?.destination ?? tokenDoc;
	if (!mover || !origin) return;
	if (!operation?.[MODULE_ID]?.forced) await mercenaryTrap(tokenDoc, mover, origin);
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

/** The tokens flanking a footprint placed at (x, y): pairs of `side` tokens adjacent to it on opposite sides. */
function flankersAt(x, y, w, h, side) {
	const s = canvas.grid.size;
	const a = { x0: Math.round(x / s), y0: Math.round(y / s) };
	a.x1 = a.x0 + Math.max(1, Math.round(w)) - 1; a.y1 = a.y0 + Math.max(1, Math.round(h)) - 1;
	const dir = (t) => { const b = footprint(t); return [b.x1 < a.x0 ? -1 : b.x0 > a.x1 ? 1 : 0, b.y1 < a.y0 ? -1 : b.y0 > a.y1 ? 1 : 0]; };
	const near = side.filter((t) => distanceAt(x, y, w, h, t) <= 1).map((t) => ({ t, d: dir(t) }));
	const out = new Set();
	for (const p of near) for (const q of near) {
		if (p !== q && (p.d[0] || p.d[1]) && p.d[0] === -q.d[0] && p.d[1] === -q.d[1]) { out.add(p.t); out.add(q.t); }
	}
	return [...out];
}

/** Mercenary's Trap: an enemy in the aura, flanked by the leader's allies where it started, moves willingly. */
async function mercenaryTrap(tokenDoc, mover, origin) {
	for (const t of canvas.tokens.placeables) {
		if (!t.actor || t === mover || isDefeated(t) || !areEnemies(t, mover)) continue;
		const mt = trait(t.actor, TRAIT_PATTERNS.mercenaryTrap);
		if (!mt || distanceAt(origin.x, origin.y, tokenDoc.width, tokenDoc.height, t) > auraSize(mt.item)) continue;
		const allies = canvas.tokens.placeables.filter((o) => o !== t && o !== mover && o.actor && !isDefeated(o) && areAllies(o, t));
		const flankers = flankersAt(origin.x, origin.y, tokenDoc.width, tokenDoc.height, allies);
		if (!flankers.length) continue;
		const { basicAttackCard } = await import("./specials.mjs");
		await basicAttackCard({ actor: t.actor, power: mt.item.name, tokens: flankers, reason: F("Monster.ReasonFlankedMoves", { enemy: tokenDoc.name }) });
		log("mercenary's trap", t.name, tokenDoc.name);
	}
}

/** dnd4e.rollAttack (attacker's client): attacks that trigger monster powers. */
export async function onAttackRolled(itemData, targetData, attackerActor) {
	if (!setting("monsterTriggers") || !game.combat?.started || !attackerActor) return;
	const attacker = canvas.tokens.placeables.find((t) => t.actor === attackerActor) ?? null;
	if (!attacker) return;
	const targets = targetData?.targets ?? [];
	for (const t of targetData?.targetMissed ?? []) {
		const actor = t.actor;
		if (!actor || actor.type !== "NPC" || t === attacker || isDefeated(t)) continue;
		const powers = actor.items.filter((p) => canReact(actor, p) && monsterTriggersOf(p).some((x) => x.kind === "missed"));
		if (powers.length) await postCard({ actor, token: t, powers, reasonKey: "Monster.ReasonMissed", reasonData: { enemy: attacker.name, actor: t.name }, targetToken: attacker });
	}
	if (wasOpportunity(attackerActor)) {
		for (const t of targetData?.targetHit ?? []) {
			const actor = t.actor;
			if (!actor || actor.type !== "NPC" || t === attacker || isDefeated(t)) continue;
			const powers = actor.items.filter((p) => canReact(actor, p) && monsterTriggersOf(p).some((x) => x.kind === "hitByOpportunity"));
			if (powers.length) await postCard({ actor, token: t, powers, reasonKey: "Monster.ReasonHitByOpportunity", reasonData: { enemy: attacker.name, actor: t.name }, targetToken: attacker });
		}
	}
	for (const t of targetData?.targetHit ?? []) {
		const actor = t.actor;
		if (!actor || actor.type !== "NPC" || t === attacker || isDefeated(t) || !mountOf(t)) continue;
		const powers = actor.items.filter((p) => canReact(actor, p) && monsterTriggersOf(p).some((x) => x.kind === "hitWhileMounted"));
		if (powers.length) await postCard({ actor, token: t, powers, reasonKey: "Monster.ReasonHitMounted", reasonData: { actor: t.name, mount: mountOf(t).name }, targetToken: attacker });
	}
	for (const t of canvas.tokens.placeables) {
		const actor = t.actor;
		if (!actor || actor.type !== "NPC" || t === attacker || isDefeated(t) || !areEnemies(t, attacker)) continue;
		const markedByMe = attackerActor.effects?.some?.((e) => !e.disabled && e.statuses?.has?.("mark")
			&& (e.flags?.[MODULE_ID]?.marker === actor.uuid || (e.system?.changes ?? e.changes ?? []).some((c) => c.key === "system.marker" && c.value === actor.uuid)));
		const subduing = actor.items.filter((p) => canReact(actor, p) && monsterTriggersOf(p).some((x) =>
			x.kind === "markedAttacksOther" && footDistance(t, attacker) <= 1 && markedByMe && !targets.includes(t)));
		if (subduing.length) await postCard({ actor, token: t, powers: subduing, reasonKey: "Monster.ReasonMarkedOther", reasonData: { enemy: attacker.name, actor: t.name }, targetToken: attacker });
		const powers = actor.items.filter((p) => canReact(actor, p) && monsterTriggersOf(p).some((x) =>
			x.kind === "guardAttacked" && footDistance(t, attacker) <= 1 && targets.some((v) => v !== t && v.document?.disposition === t.document.disposition)));
		if (!powers.length) continue;
		const guarded = targets.filter((v) => v !== t && v.document?.disposition === t.document.disposition).map((v) => v.name).join(", ");
		await postCard({ actor, token: t, powers, reasonKey: "Monster.ReasonGuard", reasonData: { enemy: attacker.name, actor: t.name, guarded }, targetToken: attacker });
	}
}

const footDistance = (a, b) => {
	const A = footprint(a), B = footprint(b);
	return Math.max(Math.max(0, B.x0 - A.x1, A.x0 - B.x1), Math.max(0, B.y0 - A.y1, A.y0 - B.y1));
};
