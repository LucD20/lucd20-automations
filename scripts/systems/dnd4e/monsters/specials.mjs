import { MODULE_ID } from "../constants.mjs";
import { F, setting, log, tokenForActor, footprint, gridDistance } from "../utils.mjs";
import { pickMovement, moveTokenAlong } from "../movement/picker.mjs";
import { specialOf, SPECIAL_PATTERNS, rolledFaces, perEncounterLimit } from "./parse.mjs";
import { findFreeSpot } from "../../../core/placement.js";
import { meleeBasicAttack, skipNextProvoke } from "../reactions/opportunity.mjs";
import { markFreeUse } from "../actions/hooks.mjs";
import { isDefeated, areAllies, areEnemies } from "../utils.mjs";
import { applyMark } from "../features/mark.mjs";
import { createEffects, deleteEffects, showIconAlways } from "../effects.mjs";
import { chooseToken } from "../targeting.mjs";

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
 *   E7 Rort, Chaotic Tome: "Roll a d6 to determine which of the following powers Rort uses": the d6 is rolled
 *      and a card offers the power whose requirement names that result ("Chaotic Tome rolled ⚂ ⚃").
 *   E8 Beast Marshal, Command the Predator: an allied beast within 10 squares (chosen if several) shifts half its
 *      speed (picked), then a card with its free melee basic attack ("either order": attack first by skipping).
 *   E8 Beast Marshal, Block the Escape: the goblin's half-speed shift, then one allied beast within 5 squares of
 *      the triggering enemy (the card targets it) shifts half its speed.
 *   E8 Wolf Packmate, Predator's Strafe; E12 Goblin Warrior, Mobile Ranged Attack: a card with the basic attack
 *      (melee / ranged; used at any point) and the half-speed move picked (a shift, or a move that provokes
 *      nothing for the goblin: the attack is the part that doesn't provoke, the move is a normal move).
 *   E11 Wererat Waltz, E13 Two-Scar Step: a card with two basic attack buttons, and the half-speed shift picked.
 *   E11 Triflik, Power of the Blade: the defence (Fortitude or Reflex) is asked, the named power is used against
 *      it, and its defence goes back to AC after its attack roll.
 *   E12 Hu-Jat, Commander's Call: the enemies in the burst are marked until the end of his next turn.
 *   E13 Orc Bludgeoner, Shield Push: the adjacent enemy (targeted, else chosen) is pushed 1 square (picked), then
 *      the orc shifts into the square it left.
 *   E13 Vohx, Strike Fear: after a hit, a card with his melee basic attack; Eye of Leadership: +2 to attack rolls
 *      and saving throws on the ally (targeted, else chosen), ending when he uses it again or drops to 0 HP.
 *   E7 Rort, Page of Summoning: "A gray ooze appears in a square adjacent to Rort. Roll initiative for the ooze":
 *      the creature (a world actor of that name, else from a compendium) is placed in the nearest free square,
 *      added to the combat with its initiative rolled; "no more than three … per encounter" is counted.
 */

/** Creatures this actor is grabbing (Grabbed effects whose source or origin is it). */
export function grabbedBy(actor) {
	return canvas.tokens.placeables.filter((t) => t.actor?.effects?.some((e) => e.statuses?.has?.("grabbed") && !e.disabled
		&& (e.origin === actor.uuid || e.flags?.[MODULE_ID]?.source === actor.uuid)));
}

const speedOf = (actor) => { const mv = actor?.system?.movement ?? {}; return Number(mv.walk?.value) || Number(mv.base?.value) || 6; };
const halfSpeed = (actor) => Math.floor(speedOf(actor) / 2);
const isBeast = (actor) => /\bbeast\b/i.test(String(actor?.system?.details?.type ?? ""));

/** A basic attack of this kind ("melee" | "ranged"). */
function basicAttack(actor, kind = "melee") {
	if (kind === "melee") return meleeBasicAttack(actor);
	const powers = actor.items.filter((i) => i.type === "power" && i.system.attack?.isBasic);
	return powers.find((i) => i.system.rangeType === "range" || (i.system.rangeType === "weapon" && i.system.weaponType === "ranged")) ?? null;
}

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
	rollTable: async (item, actor) => {
		const m = SPECIAL_PATTERNS.rollTable.exec(String(item.system?.effect?.detail ?? "") + " " + String(item.system?.description?.value ?? ""));
		const die = Number(m?.[1]) || 6;
		const roll = await new Roll(`1d${die}`).evaluate();
		await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: item.name });
		const pick = actor.items.find((i) => i.type === "power" && i !== item && rolledFaces(i.system?.requirement, item.name)?.includes(roll.total));
		if (!pick) return;
		await useCard(actor, item.name, pick, foundry.utils.escapeHTML(F("Monster.Rolled", { total: roll.total, power: pick.name })));
	},
	basicShiftBasic: async (item, actor, me) => {
		const penalty = Number(SPECIAL_PATTERNS.basicShiftBasic.exec(effectOf(item))?.[1]) || 0;
		const reason = F(penalty ? "Monster.TwoBasicsPenalty" : "Monster.TwoBasics", { name: me.name, penalty });
		await basicAttackCard({ actor, power: item.name, tokens: [me, me], reason });
		await pickMovement({ token: me, mode: "shift", squares: halfSpeed(actor), power: item.name, moveOptions: { countMovement: false } });
	},
	altDefence: async (item, actor) => {
		const m = SPECIAL_PATTERNS.altDefence.exec(effectOf(item));
		const norm = (s) => String(s).toLowerCase().replace(/[’']/g, "'").trim();
		const base = actor.items.find((i) => i.type === "power" && i !== item && norm(i.name) === norm(m?.[1] ?? ""));
		if (!base) return;
		const choices = [m[2], m[3]];
		const DialogV2 = foundry.applications.api.DialogV2;
		const choice = await DialogV2.wait({
			window: { title: item.name },
			content: `<p>${foundry.utils.escapeHTML(F("Monster.ChooseDefence", { power: base.name }))}</p>`,
			buttons: choices.map((c, i) => ({ action: DEF_KEYS[c.toLowerCase()], label: c, default: i === 0 })),
			rejectClose: false,
		}).catch(() => null);
		if (!choice || !Object.values(DEF_KEYS).includes(choice)) return;
		restoreDef.set(base.uuid, { def: base.system.attack?.def ?? "ac", time: Date.now() });
		await base.update({ "system.attack.def": choice });
		markFreeUse(actor); // Power of the Blade took the action
		if (typeof actor.usePower === "function") await actor.usePower(base, { configureDialog: true, fastForward: false });
		else await base.roll();
	},
	markBurst: async (item, actor, me) => {
		const size = Number(SPECIAL_PATTERNS.markBurst.exec(effectOf(item))?.[1]) || 1;
		const targets = canvas.tokens.placeables.filter((t) => t !== me && t.actor && !isDefeated(t) && areEnemies(me, t) && gridDistance(me, t) <= size);
		if (targets.length) await applyMark({ marker: actor, targets, durationType: "endOfUserTurn", powerName: item.name });
	},
	shieldPush: async (item, actor, me) => {
		const m = SPECIAL_PATTERNS.shieldPush.exec(effectOf(item));
		const adjacent = canvas.tokens.placeables.filter((t) => t !== me && t.actor && !isDefeated(t) && areEnemies(me, t) && gridDistance(me, t) <= 1);
		const targeted = Array.from(game.user.targets).filter((t) => adjacent.includes(t));
		const target = targeted[0] ?? (adjacent.length <= 1 ? adjacent[0] : await chooseToken(adjacent, item.name, ""));
		if (!target) return;
		const f = footprint(target);
		const pushed = await pickMovement({ token: target, mode: "push", squares: Number(m?.[1]) || 1, source: me, power: item.name, moveOptions: { forced: true } });
		if (pushed?.moved) await moveTokenAlong(me.document, [{ i: f.y0, j: f.x0 }], { countMovement: false }, "shift");
	},
	allyBoost: async (item, actor, me) => {
		const value = Number(SPECIAL_PATTERNS.allyBoost.exec(effectOf(item))?.[1]) || 2;
		const allies = canvas.tokens.placeables.filter((t) => t !== me && t.actor && !isDefeated(t) && areAllies(me, t));
		const targeted = Array.from(game.user.targets).filter((t) => allies.includes(t));
		const ally = targeted[0] ?? (allies.length <= 1 ? allies[0] : await chooseToken(allies, item.name, ""));
		if (!ally) return;
		// "until he uses this power again": the earlier one ends
		for (const t of canvas.tokens.placeables) {
			const ids = (t.actor?.effects ?? []).filter((e) => e.flags?.[MODULE_ID]?.kind === "allyBoost" && e.flags[MODULE_ID].source === actor.uuid).map((e) => e.id);
			if (ids.length) await deleteEffects(t.actor, ids);
		}
		const effect = {
			name: `${item.name} (+${value})`, img: item.img || "icons/svg/upgrade.svg", origin: actor.uuid, disabled: false,
			system: { durationType: "endOfEncounter", changes: [
				{ key: "system.modifiers.attack.untyped", type: "add", value: String(value), priority: null },
				{ key: "system.details.saves.untyped", type: "add", value: String(value), priority: null },
			] },
			flags: { [MODULE_ID]: { kind: "allyBoost", source: actor.uuid } },
		};
		const showIcon = showIconAlways();
		if (showIcon !== undefined) effect.showIcon = showIcon;
		await createEffects(ally.actor, [effect]);
	},
	commandBeast: async (item, actor, me) => {
		const range = Number(SPECIAL_PATTERNS.commandBeast.exec(effectOf(item))?.[1]) || 10;
		const beasts = canvas.tokens.placeables.filter((t) => t !== me && areAllies(me, t) && isBeast(t.actor) && !isDefeated(t) && gridDistance(me, t) <= range);
		const beast = beasts.length <= 1 ? beasts[0] : await chooseToken(beasts, F("Monster.ChooseBeast", { power: item.name }), "");
		if (!beast) return ui.notifications.warn(F("Monster.NoBeast", { power: item.name, range }));
		await pickMovement({ token: beast, mode: "shift", squares: halfSpeed(beast.actor), power: item.name, moveOptions: { countMovement: false } });
		await basicAttackCard({ actor, power: item.name, tokens: [beast], reason: F("Monster.CommandBeast", { name: beast.name }) });
	},
	blockEscape: async (item, actor, me) => {
		const range = Number(SPECIAL_PATTERNS.blockEscape.exec(effectOf(item))?.[1]) || 5;
		const enemy = Array.from(game.user.targets)[0];
		await pickMovement({ token: me, mode: "shift", squares: halfSpeed(actor), power: item.name, moveOptions: { countMovement: false } });
		const beasts = canvas.tokens.placeables.filter((t) => t !== me && areAllies(me, t) && isBeast(t.actor) && !isDefeated(t) && (!enemy || gridDistance(enemy, t) <= range));
		const beast = beasts.length <= 1 ? beasts[0] : await chooseToken(beasts, F("Monster.ChooseBeast", { power: item.name }), "");
		if (beast) await pickMovement({ token: beast, mode: "shift", squares: halfSpeed(beast.actor), power: item.name, moveOptions: { countMovement: false } });
	},
	moveAndAttack: async (item, actor, me) => {
		const m = SPECIAL_PATTERNS.moveAndAttack.exec(effectOf(item));
		const shift = /shift/i.test(m?.[1] ?? "");
		const kind = /ranged attack/i.test(m?.[0] ?? "") ? "ranged" : "melee";
		const noProvoke = /without provoking/i.test(effectOf(item));
		await basicAttackCard({ actor, power: item.name, tokens: [me], kind, noProvoke, reason: F("Monster.MoveAndAttack", { name: me.name }) });
		await pickMovement({ token: me, mode: "shift", action: shift ? "shift" : "walk", squares: halfSpeed(actor), power: item.name, moveOptions: { countMovement: false } });
	},
	summon: async (item, actor, me) => {
		const text = `${item.system?.effect?.detail ?? ""} ${item.system?.description?.value ?? ""}`.replace(/<[^>]+>/g, " ");
		const name = SPECIAL_PATTERNS.summon.exec(text)?.[1]?.trim();
		if (!name) return;
		const combat = game.combat;
		const limit = perEncounterLimit(`${item.system?.special ?? ""} ${text}`);
		const key = `${me.document.id}.${item.id}`;
		const count = Number(combat?.getFlag?.(MODULE_ID, `summons.${key}`)) || 0;
		if (limit && count >= limit) return ui.notifications.warn(F("Monster.SummonLimit", { power: item.name, limit }));
		const source = await summonSource(name);
		if (!source) return ui.notifications.warn(F("Monster.SummonMissing", { name }));
		const proto = await source.getTokenDocument();
		const w = Math.max(1, Math.round(proto.width)), h = Math.max(1, Math.round(proto.height));
		const spot = findFreeSpot(me.center, w, h);
		if (!spot) return;
		const [token] = await canvas.scene.createEmbeddedDocuments("Token", [{ ...proto.toObject(), x: spot.x, y: spot.y, disposition: me.document.disposition }]);
		if (combat && token) {
			const [c] = await combat.createEmbeddedDocuments("Combatant", [{ tokenId: token.id, sceneId: canvas.scene.id, actorId: source.id }]);
			if (c) await combat.rollInitiative([c.id]);
			await combat.setFlag(MODULE_ID, `summons.${key}`, count + 1);
		}
		ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<p>${F("Monster.Summoned", { name: token?.name ?? name, power: item.name, n: count + 1, limit: limit ?? "∞" })}</p>` });
	},
};

const DEF_KEYS = { ac: "ac", fortitude: "fort", reflex: "ref", will: "wil" };
const restoreDef = new Map(); // power uuid -> { def, time }: Power of the Blade's defence, put back after the roll

/** A whispered card with a button that uses `item` (its action already spent by `power`). */
export async function useCard(actor, power, item, reasonHtml) {
	await ChatMessage.create({
		speaker: ChatMessage.getSpeaker({ actor }),
		whisper: game.users.filter((u) => u.isGM || actor.testUserPermission?.(u, "OWNER")).map((u) => u.id),
		content: `<div class="d4ea-move-card"><p><strong>${foundry.utils.escapeHTML(power)}</strong>: ${reasonHtml}</p>
			<button type="button" class="d4ea-monster-use" data-actor="${actor.uuid}" data-item="${item.id}"><i class="fa-solid fa-book-open"></i> ${foundry.utils.escapeHTML(F("Monster.UseButton", { power: item.name }))}</button></div>`,
		flags: { [MODULE_ID]: { monsterUse: true } },
	});
}

function effectOf(item) {
	return `${item.system?.effect?.detail ?? ""} ${item.system?.description?.value ?? ""}`.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

/** A world actor with this name (singular or plural), else one imported from an Actor compendium. */
async function summonSource(name) {
	const re = new RegExp(`^${name.replace(/s$/i, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?$`, "i");
	const world = game.actors.find((a) => re.test(a.name));
	if (world) return world;
	for (const pack of game.packs.filter((p) => p.documentName === "Actor")) {
		const entry = (await pack.getIndex()).find((e) => re.test(e.name));
		if (entry) return game.actors.importFromCompendium(pack, entry._id);
	}
	return null;
}

/** Pick the actor's shift, then move `follower` along behind it (it ends adjacent, in the square before the end). */
async function shiftAndDrag(item, me, follower, squares) {
	const f = footprint(me);
	const start = { i: f.y0, j: f.x0 };
	const result = await pickMovement({ token: me, mode: "shift", squares, power: item.name, moveOptions: { countMovement: false } });
	const path = result?.path ?? [];
	if (!result?.moved || !path.length || !follower) return;
	await moveTokenAlong(follower.document, [start, ...path.slice(0, -1)], { forced: true });
}

/** A card with a free basic attack (melee, or ranged) for each of these creatures; `allowDown` for one at 0 HP. */
export async function basicAttackCard({ actor, power, tokens, reason, kind = "melee", allowDown = false, noProvoke = false }) {
	const able = tokens.filter((t) => t.actor && (allowDown || !isDefeated(t)) && basicAttack(t.actor, kind));
	if (!able.length) return;
	const buttons = able.map((t) => `<button type="button" class="d4ea-monster-basic" data-token="${t.document.uuid}" data-kind="${kind}">
		<i class="fa-solid fa-hand-fist"></i> ${foundry.utils.escapeHTML(F(kind === "ranged" ? "Monster.RangedButton" : "Monster.BasicButton", { name: t.name }))}</button>`).join("")
		.replaceAll(`data-kind="${kind}"`, `data-kind="${kind}"${noProvoke ? " data-noprovoke=\"1\"" : ""}`);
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
	const power = basicAttack(actor, ev.currentTarget.dataset.kind || "melee");
	if (!power) return;
	if (ev.currentTarget.dataset.noprovoke) skipNextProvoke(actor);
	markFreeUse(actor);
	ev.currentTarget.disabled = true;
	if (typeof actor.usePower === "function") await actor.usePower(power, { configureDialog: true, fastForward: false });
	else await power.roll();
}

async function onUseButton(ev) {
	const actor = fromUuidSync(ev.currentTarget.dataset.actor);
	const item = actor?.items?.get(ev.currentTarget.dataset.item);
	if (!actor?.isOwner || !item) return;
	markFreeUse(actor); // the roll's power already took the action
	ev.currentTarget.disabled = true;
	if (typeof actor.usePower === "function") await actor.usePower(item, { configureDialog: true, fastForward: false });
	else await item.roll();
}

export function registerSpecialHooks() {
	Hooks.on("renderChatMessageHTML", (message, html) => {
		if (message.flags?.[MODULE_ID]?.monsterBasic) html.querySelectorAll(".d4ea-monster-basic").forEach((b) => b.addEventListener("click", onBasicButton));
		if (message.flags?.[MODULE_ID]?.monsterUse) html.querySelectorAll(".d4ea-monster-use").forEach((b) => b.addEventListener("click", onUseButton));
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
	const item = (itemData?.uuid ? fromUuidSync(itemData.uuid) : null) ?? itemData;
	await putDefenceBack(item);
	if (actor?.type !== "NPC" || !setting("monsterTraits")) return;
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
	if (key === "basicAfterHit" && (targetData?.targetHit ?? []).length) {
		await basicAttackCard({ actor, power: item.name, tokens: [me], reason: F("Monster.BasicAfterHit", { targets: targetData.targetHit.map((t) => t.name).join(", ") }) });
	}
}

/** Power of the Blade: the borrowed power's defence back to what it was, after its roll (or 10 minutes). */
async function putDefenceBack(item) {
	for (const [uuid, rec] of restoreDef) {
		if (uuid !== item?.uuid && Date.now() - rec.time < 10 * 60 * 1000) continue;
		restoreDef.delete(uuid);
		const power = fromUuidSync(uuid);
		if (power?.isOwner) await power.update({ "system.attack.def": rec.def });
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
