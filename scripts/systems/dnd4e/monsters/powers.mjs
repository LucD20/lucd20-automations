import { MODULE_ID } from "../constants.mjs";
import { F, L, setting, log, tokenForActor, gridDistance, footprint, isDefeated } from "../utils.mjs";
import { createEffects, deleteEffects, showIconAlways } from "../effects.mjs";
import { applyMark } from "../features/mark.mjs";
import { rollDamageCard } from "../damage-apply.mjs";
import { chooseToken } from "../targeting.mjs";
import { hitRidersFor, damageAltFor, attackAltFor, splashFor } from "./parse.mjs";
import { isOpportunityAttack } from "../reactions/opportunity.mjs";

/*
 * Monster powers, the general part (PLAN §31): what a monster's power text says, done when it is rolled.
 *   - Hit riders: conditions, ongoing damage and defence penalties with their duration (save ends, until
 *     the end of the attacker's / target's next turn, until the grab ends), "the target is marked",
 *     "the target marks the ankheg". Skipped when the power carries its own system effects for a hit.
 *   - "X damage, or Y against a prone target / if it has combat advantage / while bloodied / if it moved
 *     at least N squares this turn": the difference as a ticked box in the damage window.
 *   - "+10 vs. AC, or +12 while the drake is bloodied": +2 in the attack window.
 *   - "one creature within 5 squares of the target takes 5 lightning damage": pick it, damage card.
 * Only for NPCs (player characters' powers go through the class features). Each part has its switch
 * on the "Monster powers" card.
 */

const isNpc = (actor) => actor?.type === "NPC";
const itemOf = (itemData) => (itemData?.uuid ? fromUuidSync(itemData.uuid) : null) ?? itemData;
const ownsHitEffects = (item) => (item?.effects?.contents ?? item?.effects ?? []).some?.((e) => ["hit", "hitOrMiss"].includes(e.system?.powerEffectType));

/* -------------------------------------------- */
/*  What the attacker knew when it rolled         */
/* -------------------------------------------- */

const snapshots = new Map(); // attacker actor uuid -> { time, item, targets: Map(token id -> { prone, ca }) }

/** dnd4e.preAttackRoll, once per target: was it prone, did the attacker have combat advantage. */
export function onPreAttackRoll(item, attacker, target, config) {
	const actor = attacker?.actor;
	if (!actor || !target) return;
	let snap = snapshots.get(actor.uuid);
	if (!snap || snap.item !== item?.id || Date.now() - snap.time > 5000) snap = { time: Date.now(), item: item?.id, targets: new Map(), opportunity: isOpportunityAttack(actor) || !!config?.variance?.isOpp };
	snap.targets.set(target.id, { prone: !!target.actor?.statuses?.has("prone"), ca: !!config?.commonAttackBonuses?.comAdv?.shouldApply });
	snapshots.set(actor.uuid, snap);
}
/** Was the actor's last attack roll (in the last minute) an opportunity attack? */
export function wasOpportunity(actor) {
	const snap = snapshots.get(actor?.uuid);
	return !!snap?.opportunity && Date.now() - snap.time < 60 * 1000;
}
const recentSnap = (actor) => {
	const snap = snapshots.get(actor?.uuid);
	return snap && Date.now() - snap.time < 10 * 60 * 1000 ? snap : null;
};

/* -------------------------------------------- */
/*  Movement this turn                            */
/* -------------------------------------------- */

const moved = new Map(); // token id -> { turn, start: { x, y }, squares }
const turnKey = () => (game.combat?.started ? `${game.combat.id}:${game.combat.round}:${game.combat.turn}` : null);

/** moveToken (every client): squares the current combatant moved this turn, and where it started. */
export function onMoveToken(tokenDoc, movement) {
	const c = game.combat;
	if (!c?.started || c.combatant?.tokenId !== tokenDoc.id) return;
	const turn = turnKey();
	let rec = moved.get(tokenDoc.id);
	if (rec?.turn !== turn) rec = { turn, start: movement?.origin ? { x: movement.origin.x, y: movement.origin.y } : { x: tokenDoc.x, y: tokenDoc.y }, squares: 0 };
	const gd = canvas.scene?.grid?.distance || 1;
	const p = movement?.passed;
	rec.squares += Number.isFinite(p?.cost) && p.cost > 0 ? Math.round(p.cost / gd) : (p?.spaces ?? 0);
	moved.set(tokenDoc.id, rec);
}

/** { squares moved, squares away from the start } for a token this turn (0 when it hasn't moved). */
export function movedThisTurn(token) {
	const rec = moved.get(token?.id);
	if (!rec || rec.turn !== turnKey()) return { squares: 0, away: 0 };
	const s = canvas.grid.size, f = footprint(token);
	const away = Math.max(Math.abs(f.x0 - Math.round(rec.start.x / s)), Math.abs(f.y0 - Math.round(rec.start.y / s)));
	return { squares: rec.squares, away };
}

/* -------------------------------------------- */
/*  Hit riders                                    */
/* -------------------------------------------- */

const statusName = (id) => game.i18n.localize(CONFIG.statusEffects?.find((s) => s.id === id)?.name ?? id);
const statusImg = (id) => CONFIG.statusEffects?.find((s) => s.id === id)?.img;

function riderName(item, rider) {
	const parts = [
		...rider.statuses.map(statusName),
		...rider.dots.map((d) => F("Monster.Ongoing", { amount: d.amount, type: d.types.join(", ") }).replace(/\s+$/, "").replace(/\s+\)/, ")")),
		...rider.changes.map((c) => F("Monster.Penalty", { value: c.value, defence: L(`Monster.Def.${c.defence}`) })),
	];
	return `${item.name}: ${parts.join(", ")}`;
}

/** The newest area placed in the last 2 minutes on this scene: its centre square, or null. */
function lastAreaOrigin() {
	const regions = canvas.scene?.regions?.contents ?? [];
	const now = Date.now();
	const fresh = regions.filter((r) => now - (r._stats?.createdTime ?? 0) < 2 * 60 * 1000)
		.sort((a, b) => (b._stats?.createdTime ?? 0) - (a._stats?.createdTime ?? 0));
	const shape = fresh[0]?.shapes?.[0];
	if (!shape || !Number.isFinite(shape.x) || !Number.isFinite(shape.y)) return null;
	const s = canvas.grid.size;
	return { x: Math.floor(shape.x / s), y: Math.floor(shape.y / s) };
}
const inSquare = (token, sq) => { const f = footprint(token); return sq.x >= f.x0 && sq.x <= f.x1 && sq.y >= f.y0 && sq.y <= f.y1; };

async function applyRider(actor, item, rider, target) {
	const status = rider.statuses[0];
	const effect = {
		name: riderName(item, rider),
		img: (status && statusImg(status)) || item.img || "icons/svg/hazard.svg",
		origin: actor.uuid,
		statuses: rider.statuses,
		disabled: false,
		description: rider.text,
		system: {
			durationType: rider.duration === "grab" ? "" : rider.duration,
			dots: rider.dots.map((d) => ({ amount: d.amount, types: d.types })),
			changes: rider.changes.map((c) => ({ key: `system.defences.${c.defence}.untyped`, type: "add", value: String(c.value), priority: null })),
		},
		flags: { [MODULE_ID]: { kind: "monsterRider", source: actor.uuid, power: item.name, ...(rider.duration === "grab" ? { endsWithGrab: actor.uuid } : {}) } },
	};
	const showIcon = showIconAlways();
	if (showIcon !== undefined) effect.showIcon = showIcon;
	await createEffects(target.actor, [effect]);
	log("monster rider", item.name, target.name, rider);
}

async function applyHitRiders(item, actor, hit) {
	const riders = hitRidersFor(item);
	if (!riders.length || !hit.length) return;
	const own = ownsHitEffects(item);
	let origin;
	for (const rider of riders) {
		if (rider.mark) {
			if (setting("enableMarks")) await applyMark({ marker: actor, targets: hit, durationType: rider.mark, powerName: item.name });
			continue;
		}
		if (rider.marksOther) {
			await markForOther(actor, item, rider.marksOther, hit);
			continue;
		}
		if (own) continue; // the system applies the power's own effects
		for (const target of hit) {
			if (!target.actor) continue;
			if (rider.originSquare) {
				origin ??= lastAreaOrigin();
				if (!origin) { await note(actor, F("Monster.OriginUnknown", { power: item.name, target: target.name })); continue; }
				if (!inSquare(target, origin)) continue;
			}
			await applyRider(actor, item, rider, target);
		}
	}
}

/** "The target marks the ankheg (save ends)": the nearest creature of that name marks the targets. */
async function markForOther(actor, item, { name, duration }, hit) {
	if (!setting("enableMarks")) return;
	const re = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
	const candidates = canvas.tokens.placeables.filter((t) => t.actor && re.test(t.name) && !isDefeated(t));
	if (!candidates.length) return note(actor, F("Monster.NoMarker", { power: item.name, name }));
	for (const target of hit) {
		const marker = candidates.sort((a, b) => gridDistance(a, target) - gridDistance(b, target))[0];
		await applyMark({ marker: marker.actor, targets: [target], source: actor, durationType: duration, powerName: item.name });
	}
}

/** "One creature within 5 squares of the target takes 5 lightning damage." */
async function applySplash(item, actor, hit) {
	const splash = splashFor(item);
	if (!splash || !hit.length) return;
	const me = tokenForActor(actor);
	for (const target of hit) {
		const near = canvas.tokens.placeables.filter((t) => t !== target && t !== me && t.actor && !t.document.hidden && !isDefeated(t)
			&& gridDistance(t, target) <= splash.range && (splash.who !== "enemy" || t.document.disposition !== me?.document.disposition));
		if (!near.length) continue;
		const pick = near.length === 1 ? near[0] : await chooseToken(near, F("Monster.SplashTitle", { power: item.name }), F("Monster.SplashHint", { target: target.name, range: splash.range, amount: splash.amount }));
		if (!pick) continue;
		await rollDamageCard({ actor, formula: splash.amount, type: splash.type, flavor: F("Monster.SplashFlavor", { power: item.name, target: pick.name }), targets: [pick] });
	}
}

function note(actor, text) {
	return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), whisper: game.users.filter((u) => u.isGM).map((u) => u.id), content: `<p>${text}</p>` });
}

/** dnd4e.rollAttack (attacker's client, after Dice So Nice). */
export async function onAttackRolled(itemData, targetData, actor) {
	if (!isNpc(actor)) return;
	const item = itemOf(itemData);
	if (!item) return;
	const hit = targetData?.targetHit ?? [];
	if (setting("monsterRiders")) {
		await applyHitRiders(item, actor, hit);
		await applySplash(item, actor, hit);
	}
}

/** deleteActiveEffect (active GM): a grab ended, so "ongoing 5 damage until the grab ends" ends too. */
export async function onDeleteEffect(effect) {
	if (!game.users.activeGM?.isSelf || !effect.statuses?.has?.("grabbed")) return;
	const actor = effect.parent;
	if (!(actor instanceof Actor)) return;
	const linked = actor.effects.filter((e) => e.flags?.[MODULE_ID]?.endsWithGrab);
	if (linked.length && !actor.statuses?.has("grabbed")) await deleteEffects(actor, linked.map((e) => e.id));
}

/* -------------------------------------------- */
/*  "or Y when …" in the damage and attack windows */
/* -------------------------------------------- */

const bloodied = (actor) => { const hp = actor?.system?.attributes?.hp; return Number(hp?.max) > 0 && Number(hp?.value) <= Number(hp.max) / 2; };

/** Is the condition true for this attacker against these targets? null when it can't be told. */
function holds(when, actor, targets) {
	const me = tokenForActor(actor);
	if (when.kind === "bloodied") return bloodied(actor);
	if (when.kind === "moved") return movedThisTurn(me).squares >= when.squares;
	if (!targets.length) return null;
	const snap = recentSnap(actor);
	const per = targets.map((t) => {
		const s = snap?.targets.get(t.id);
		if (when.kind === "prone") return s ? s.prone : !!t.actor?.statuses?.has("prone");
		if (when.kind === "combatAdvantage") return s ? s.ca : null;
		return null;
	});
	if (per.some((v) => v === null)) return null;
	return per.every(Boolean);
}

/** A damage-window box for "1d6 + 5 damage, or 2d6 + 5 against a prone target". */
export function damageExtra({ actor, item, targets = [] }) {
	if (!isNpc(actor) || !setting("monsterConditional")) return null;
	const alt = damageAltFor(item);
	if (!alt) return null;
	const ok = holds(alt.when, actor, targets);
	return {
		id: "monsterAlt",
		label: F("Monster.AltDamage", { extra: alt.extra, when: alt.text }),
		hint: L("Monster.AltDamageHint"),
		formula: alt.extra,
		checked: ok === true,
		requiresHit: true,
	};
}

/** Attack-window modifiers from the monster's own text ("+12 while the drake is bloodied"). */
export function attackModifiers(item, attacker, target) {
	const actor = attacker?.actor;
	if (!isNpc(actor) || !setting("monsterConditional")) return [];
	const alt = attackAltFor(item);
	if (!alt || !holds(alt.when, actor, target ? [target] : [])) return [];
	return [{ key: "monsterAltAttack", label: F("Monster.AltAttack", { power: item.name }), value: alt.bonus }];
}

export const _test = { snapshots, moved };
