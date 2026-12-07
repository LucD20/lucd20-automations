import { MODULE_ID } from "../constants.mjs";
import { F, L, setting, log, tokenForActor, gridDistance, areAllies, areEnemies, isDefeated, isAreaPower, isCloseAttack } from "../utils.mjs";
import { rollDamageCard } from "../damage-apply.mjs";
import { pickMovement } from "../movement/picker.mjs";
import { isOpportunityAttack } from "../reactions/opportunity.mjs";
import { createEffects, showIconAlways } from "../effects.mjs";
import { TRAIT_PATTERNS } from "./parse.mjs";

/*
 * Monster traits (PLAN §31): powers with no action that change numbers or act by themselves, read from their
 * Effect text, for NPCs, with the "Traits, auras and special powers" switch.
 *   E4 Mob Attack        "+1 bonus to attack rolls per kobold ally adjacent to its target" (attack window)
 *   E4 Ramshackle Armor  "The first time the kobold is hit during an encounter … –4 penalty to AC until the end
 *                        of the encounter": the effect, on that first hit
 *   E5 Swarm Attack      "Any enemy that starts its turn within the aura takes 4 damage, and the swarm slides it
 *                        1 square": at that turn's start (active GM), a damage card on it and the slide picked
 *   E5 Swarm             "cannot be pulled, pushed, or slid by melee or ranged attacks": forced.mjs skips it
 *   E5 Bloodsucker       "While grabbing a target, the stirge can't attack and gains a +5 bonus to AC and
 *                        Reflex": −5 to attacks against its AC / Reflex while it grabs; a warning if it attacks
 *   E6 Pursue and Attack "When the iron defender makes an opportunity attack, it shifts 1 square before and
 *                        after the attack": a shift picked when the opportunity attack is used, another after it
 *   E8 Jagged Spikes     "Whenever an enemy adjacent to the wolf attacks it, that enemy takes 3 damage": a damage
 *                        card on the attacker (hit or miss)
 *   E8 Last Instinct     (aura) "When any allied beast within the aura drops to 0 hit points, the beast can make a
 *                        basic attack": a card with that beast's free melee basic attack
 *   E6 Requirements      "cannot be grabbing a creature" (Mandible Grab), "one creature grabbed by the ankheg"
 *                        (Gnaw and Scuttle): a warning when they don't hold
 */

const plain = (t) => String(t ?? "").replace(/<[^>]+>/g, " ").replace(/[–—−]/g, "-").replace(/\s+/g, " ");
const effectText = (item) => plain([item?.system?.effect?.detail, item?.system?.description?.value].filter(Boolean).join(" "));

/** The first of the actor's powers whose text matches, with the match: { item, m } or null. */
export function trait(actor, re) {
	if (actor?.type !== "NPC") return null;
	for (const item of actor.items ?? []) {
		if (item.type !== "power") continue;
		const m = effectText(item).match(re);
		if (m) return { item, m };
	}
	return null;
}

const on = () => setting("monsterTraits");
const nameRe = (word) => new RegExp(`\\b${word.replace(/s$/i, "")}`, "i");

/* -------------------------------------------- */
/*  Attack window                                  */
/* -------------------------------------------- */

const MOB = TRAIT_PATTERNS.mob;

/** Modifiers the attacker's or target's traits add to this attack: [{ key, label, value }]. */
export function attackModifiers(item, attacker, target) {
	if (!on() || !attacker?.actor) return [];
	const mods = [];
	// The target's: Bloodsucker (+N to some defences while it grabs someone)
	const def = item?.system?.attack?.def;
	const held = target ? trait(target.actor, TRAIT_PATTERNS.whileGrabbing) : null;
	if (held && def && defencesIn(held.m[2]).includes(def) && isGrabbing(target.actor)) {
		mods.push({ key: "monsterGrabbingDefence", label: F("Monster.DefenceWhile", { power: held.item.name, value: held.m[1] }), value: -Number(held.m[1]) });
	}
	const mob = trait(attacker.actor, MOB);
	if (mob && target) {
		const kind = nameRe(mob.m[2]);
		const n = canvas.tokens.placeables.filter((t) => t !== attacker && t !== target && t.actor && !isDefeated(t)
			&& areAllies(attacker, t) && gridDistance(t, target) <= 1 && (kind.test(t.name) || kind.test(t.actor.name))).length;
		if (n) mods.push({ key: "monsterMob", label: F("Monster.Mob", { power: mob.item.name, n }), value: Number(mob.m[1]) * n });
	}
	return mods;
}

const DEF_WORDS = { ac: "ac", "armor class": "ac", fortitude: "fort", reflex: "ref", will: "wil" };
/** "AC and Reflex", "all defenses" → ["ac", "ref"]. */
export function defencesIn(text) {
	const t = String(text).toLowerCase();
	if (/all defen[cs]es/.test(t)) return ["ac", "fort", "ref", "wil"];
	return Object.entries(DEF_WORDS).filter(([w]) => new RegExp(`\\b${w}\\b`).test(t)).map(([, k]) => k);
}

/** Is this actor grabbing someone (a Grabbed effect from it on a token of the scene)? */
export function isGrabbing(actor) {
	return canvas.tokens.placeables.some((t) => t.actor?.effects?.some((e) => e.statuses?.has?.("grabbed") && !e.disabled
		&& (e.origin === actor.uuid || e.flags?.[MODULE_ID]?.source === actor.uuid)));
}

const grabbedByActor = (target, actor) => !!target?.actor?.effects?.some((e) => e.statuses?.has?.("grabbed") && !e.disabled
	&& (e.origin === actor.uuid || e.flags?.[MODULE_ID]?.source === actor.uuid));

/** dnd4e.preAttackRoll: warnings when a monster's power can't be used like this. */
export function onPreAttackRoll(item, attacker, target) {
	if (!on() || attacker?.actor?.type !== "NPC") return;
	const actor = attacker.actor;
	const held = trait(actor, TRAIT_PATTERNS.whileGrabbing);
	if (held && isGrabbing(actor)) ui.notifications.warn(F("Monster.CantAttackGrabbing", { name: attacker.name, power: held.item.name }));
	const req = String(item?.system?.requirement ?? "");
	if (/cannot be grabbing/i.test(req) && isGrabbing(actor)) ui.notifications.warn(F("Monster.Requirement", { power: item.name, text: req }));
	if (target && /grabbed by (?:the|it|him|her)\b/i.test(String(item?.system?.attack?.detail ?? "")) && !grabbedByActor(target, actor)) {
		ui.notifications.warn(F("Monster.NotGrabbedTarget", { power: item.name, target: target.name }));
	}
}

/* -------------------------------------------- */
/*  Opportunity attacks with a shift (Pursue and Attack) */
/* -------------------------------------------- */

const pursuing = new Map(); // actor uuid -> { squares, time }

/** dnd4e.usePower: an opportunity attack by a monster that shifts before and after it. */
export async function onUsePower(item, actor) {
	if (!on() || actor?.type !== "NPC" || !isOpportunityAttack(actor)) return;
	const p = trait(actor, TRAIT_PATTERNS.pursue);
	const me = tokenForActor(actor);
	if (!p || !me) return;
	const squares = Number(p.m[1]) || 1;
	pursuing.set(actor.uuid, { squares, time: Date.now() });
	await pickMovement({ token: me, mode: "shift", squares, power: p.item.name, moveOptions: { countMovement: false } });
}

/** Forced movement from this power can't move this target (Swarm). */
export function forcedImmune(target, item) {
	if (!on() || !trait(target?.actor, TRAIT_PATTERNS.forcedImmune)) return false;
	return !isAreaPower(item) && !isCloseAttack(item);
}

/* -------------------------------------------- */
/*  Start of a turn                                */
/* -------------------------------------------- */

const auraSize = (item) => Number(item.system?.auraSize) || Number(String(item.system?.description?.value ?? "").match(/aura (\d+)/i)?.[1]) || 1;

/** combatTurnChange (active GM): auras that hurt an enemy starting its turn in them. */
export async function onTurnStart(combat) {
	if (!on() || !game.users.activeGM?.isSelf || !combat?.started) return;
	const victim = combat.combatant?.token?.object;
	if (!victim?.actor || isDefeated(victim)) return;
	for (const t of canvas.tokens.placeables) {
		if (t === victim || !t.actor || isDefeated(t) || !areEnemies(t, victim)) continue;
		const aura = trait(t.actor, TRAIT_PATTERNS.startAura);
		if (!aura || gridDistance(t, victim) > auraSize(aura.item)) continue;
		const [, amount, type, mode, squares] = aura.m;
		await rollDamageCard({ actor: t.actor, formula: amount, type: type ?? "", flavor: F("Monster.AuraFlavor", { power: aura.item.name, target: victim.name }), targets: [victim] });
		if (mode && setting("clickMovement")) {
			const kind = /slide/i.test(mode) ? "slide" : /push/i.test(mode) ? "push" : "pull";
			await pickMovement({ token: victim, mode: kind, squares: Number(squares), source: t, power: aura.item.name, moveOptions: { forced: true } });
		}
		log("start aura", t.name, victim.name);
	}
}

/* -------------------------------------------- */
/*  After an attack                                */
/* -------------------------------------------- */

const RAMSHACKLE = TRAIT_PATTERNS.ramshackle;

/** dnd4e.rollAttack (attacker's client), any attacker: traits of the creatures hit. */
export async function onAttackRolled(itemData, targetData, attackerActor) {
	if (!on()) return;
	// Jagged Spikes: an adjacent enemy attacking the creature takes damage (once per attack).
	const attacker = tokenForActor(attackerActor);
	for (const target of targetData?.targets ?? []) {
		const spikes = trait(target.actor, TRAIT_PATTERNS.spikes);
		if (!spikes || !attacker || attacker === target || !areEnemies(attacker, target) || gridDistance(attacker, target) > 1) continue;
		await rollDamageCard({ actor: target.actor, formula: spikes.m[1], type: spikes.m[2] ?? "", flavor: F("Monster.SpikesFlavor", { power: spikes.item.name, target: attacker.name }), targets: [attacker] });
	}
	const pursue = pursuing.get(attackerActor?.uuid);
	if (pursue) {
		pursuing.delete(attackerActor.uuid);
		const me = tokenForActor(attackerActor);
		if (me && Date.now() - pursue.time < 5 * 60 * 1000) await pickMovement({ token: me, mode: "shift", squares: pursue.squares, power: trait(attackerActor, TRAIT_PATTERNS.pursue)?.item.name ?? "", moveOptions: { countMovement: false } });
	}
	for (const target of targetData?.targetHit ?? []) {
		const actor = target.actor;
		const ram = trait(actor, RAMSHACKLE);
		if (ram && !actor.effects.some((e) => e.flags?.[MODULE_ID]?.kind === "ramshackle")) {
			const effect = {
				name: F("Monster.RamshackleName", { power: ram.item.name, value: ram.m[1] }),
				img: ram.item.img || "icons/svg/downgrade.svg",
				origin: actor.uuid,
				disabled: false,
				system: { durationType: "endOfEncounter", changes: [{ key: "system.defences.ac.untyped", type: "add", value: String(-Number(ram.m[1])), priority: null }] },
				flags: { [MODULE_ID]: { kind: "ramshackle", source: actor.uuid } },
			};
			const showIcon = showIconAlways();
			if (showIcon !== undefined) effect.showIcon = showIcon;
			await createEffects(actor, [effect]);
			ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<p>${F("Monster.Ramshackle", { name: target.name, power: ram.item.name, value: ram.m[1] })}</p>` });
			log("ramshackle", target.name);
		}
	}
}

export const _test = { MOB, RAMSHACKLE };

/* -------------------------------------------- */
/*  0 hit points                                   */
/* -------------------------------------------- */

/** updateActor (active GM): an allied beast in a Last Instinct aura dropped to 0 hit points. */
export async function onUpdateActor(actor, changes) {
	if (!on() || !game.users.activeGM?.isSelf) return;
	const hp = foundry.utils.getProperty(changes ?? {}, "system.attributes.hp.value");
	if (hp === undefined || Number(hp) > 0 || !/\bbeast\b/i.test(String(actor?.system?.details?.type ?? ""))) return;
	const fallen = tokenForActor(actor);
	if (!fallen) return;
	for (const t of canvas.tokens.placeables) {
		if (t === fallen || !areAllies(t, fallen) || isDefeated(t)) continue;
		const li = trait(t.actor, TRAIT_PATTERNS.lastInstinct);
		if (!li || gridDistance(t, fallen) > auraSize(li.item)) continue;
		const { basicAttackCard } = await import("./specials.mjs");
		await basicAttackCard({ actor: t.actor, power: li.item.name, tokens: [fallen], allowDown: true, reason: F("Monster.LastInstinct", { name: fallen.name }) });
		return;
	}
}
