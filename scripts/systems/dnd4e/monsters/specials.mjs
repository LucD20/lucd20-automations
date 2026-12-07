import { MODULE_ID } from "../constants.mjs";
import { F, setting, log, tokenForActor, footprint, gridDistance } from "../utils.mjs";
import { pickMovement, moveTokenAlong } from "../movement/picker.mjs";
import { specialOf, SPECIAL_PATTERNS } from "./parse.mjs";
import { meleeBasicAttack } from "../reactions/opportunity.mjs";
import { markFreeUse } from "../actions/hooks.mjs";
import { isDefeated, areAllies } from "../utils.mjs";

/*
 * Monster powers that need more than a rider (PLAN §31), recognised by their text so other monsters with
 * the same wording work too (patterns in parse.mjs SPECIAL_PATTERNS), run when the power is used
 * (dnd4e.usePower). Encounter by encounter of The Slaying Stone:
 *   E1 Ravenous Wolf, Drag Away: "moves half its speed and pulls a creature it has grabbed with it.
 *      Neither … provokes opportunity attacks": the wolf's squares are picked (a shift: no opportunity
 *      attacks), then the grabbed creature follows into the square the wolf left.
 *   E6 Ankheg, Gnaw and Scuttle: on a hit, "shifts 2 squares and pulls the target to a square adjacent to its
 *      new location": the shift is picked, the target follows (the general free shift leaves this one alone).
 *   E6 Speelock, Animus Rays: "one ally in the burst can make a melee basic attack as a free action": a card with
 *      a button for each ally in the area (the newest area placed, else the targets' squares).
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

/** Pick the actor's shift, then move `follower` along behind it (it ends adjacent, in the square before the end). */
async function shiftAndDrag(item, me, follower, squares) {
	const f = footprint(me);
	const start = { i: f.y0, j: f.x0 };
	const result = await pickMovement({ token: me, mode: "shift", squares, power: item.name, moveOptions: { countMovement: false } });
	const path = result?.path ?? [];
	if (!result?.moved || !path.length || !follower) return;
	await moveTokenAlong(follower.document, [start, ...path.slice(0, -1)], { forced: true });
}

/** A card with a free melee basic attack for each of these creatures. */
export async function basicAttackCard({ actor, power, tokens, reason }) {
	const able = tokens.filter((t) => t.actor && !isDefeated(t) && meleeBasicAttack(t.actor));
	if (!able.length) return;
	const buttons = able.map((t) => `<button type="button" class="d4ea-monster-basic" data-token="${t.document.uuid}">
		<i class="fa-solid fa-hand-fist"></i> ${foundry.utils.escapeHTML(F("Monster.BasicButton", { name: t.name }))}</button>`).join("");
	await ChatMessage.create({
		speaker: ChatMessage.getSpeaker({ actor }),
		whisper: game.users.filter((u) => u.isGM || able.some((t) => t.actor.testUserPermission?.(u, "OWNER"))).map((u) => u.id),
		content: `<div class="d4ea-move-card d4ea-followup-card"><p><strong>${foundry.utils.escapeHTML(power)}</strong>: ${reason}</p>${buttons}</div>`,
		flags: { [MODULE_ID]: { monsterBasic: true } },
	});
}

async function onBasicButton(ev) {
	const tokenDoc = fromUuidSync(ev.currentTarget.dataset.token);
	const actor = tokenDoc?.actor;
	if (!actor?.isOwner) return;
	const power = meleeBasicAttack(actor);
	if (!power) return;
	markFreeUse(actor);
	ev.currentTarget.disabled = true;
	if (typeof actor.usePower === "function") await actor.usePower(power, { configureDialog: true, fastForward: false });
	else await power.roll();
}

export function registerSpecialHooks() {
	Hooks.on("renderChatMessageHTML", (message, html) => {
		if (!message.flags?.[MODULE_ID]?.monsterBasic) return;
		html.querySelectorAll(".d4ea-monster-basic").forEach((b) => b.addEventListener("click", onBasicButton));
	});
}

/** The squares of the newest area placed on this scene in the last 2 minutes (centre and radius), or null. */
function lastArea() {
	const now = Date.now();
	const r = (canvas.scene?.regions?.contents ?? []).filter((x) => now - (x._stats?.createdTime ?? 0) < 2 * 60 * 1000)
		.sort((a, b) => (b._stats?.createdTime ?? 0) - (a._stats?.createdTime ?? 0))[0];
	const shape = r?.shapes?.[0];
	if (!shape || !Number.isFinite(shape.x)) return null;
	const s = canvas.grid.size;
	return { x: Math.floor(shape.x / s), y: Math.floor(shape.y / s), radius: Math.round((shape.radius ?? 0) / s) };
}

/** dnd4e.rollAttack (attacker's client): the parts of a special that come after the roll. */
export async function onAttackRolled(itemData, targetData, actor) {
	if (actor?.type !== "NPC" || !setting("monsterTraits")) return;
	const item = (itemData?.uuid ? fromUuidSync(itemData.uuid) : null) ?? itemData;
	const key = specialOf(item);
	const me = tokenForActor(actor);
	if (!key || !me) return;
	if (key === "shiftPull") {
		const hit = (targetData?.targetHit ?? [])[0];
		if (!hit) return;
		const m = SPECIAL_PATTERNS.shiftPull.exec(String(item.system?.hit?.detail ?? item.system?.description?.value ?? ""));
		await shiftAndDrag(item, me, hit, Number(m?.[1]) || 2);
	}
	if (key === "allyBasicInBurst") {
		const area = lastArea();
		const inArea = (t) => {
			if (!area) return (targetData?.targets ?? []).includes(t);
			const f = footprint(t);
			const dx = Math.max(0, f.x0 - area.x, area.x - f.x1), dy = Math.max(0, f.y0 - area.y, area.y - f.y1);
			return Math.max(dx, dy) <= area.radius;
		};
		const allies = canvas.tokens.placeables.filter((t) => t !== me && areAllies(me, t) && inArea(t));
		await basicAttackCard({ actor, power: item.name, tokens: allies, reason: F("Monster.AllyInBurst", { name: actor.name }) });
	}
}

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
