import { MODULE_ID } from "../constants.mjs";
import { F, setting, log, tokenForActor, gridDistance, areAllies, isDefeated } from "../utils.mjs";
import { createEffects, showIconAlways } from "../effects.mjs";
import { TRAIT_PATTERNS } from "./parse.mjs";

/*
 * Monster traits (PLAN §31): powers with no action that change numbers or act by themselves, read from their
 * Effect text, for NPCs, with the "Traits, auras and special powers" switch.
 *   E4 Mob Attack        "+1 bonus to attack rolls per kobold ally adjacent to its target" (attack window)
 *   E4 Ramshackle Armor  "The first time the kobold is hit during an encounter … –4 penalty to AC until the end
 *                        of the encounter": the effect, on that first hit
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
	const mob = trait(attacker.actor, MOB);
	if (mob && target) {
		const kind = nameRe(mob.m[2]);
		const n = canvas.tokens.placeables.filter((t) => t !== attacker && t !== target && t.actor && !isDefeated(t)
			&& areAllies(attacker, t) && gridDistance(t, target) <= 1 && (kind.test(t.name) || kind.test(t.actor.name))).length;
		if (n) mods.push({ key: "monsterMob", label: F("Monster.Mob", { power: mob.item.name, n }), value: Number(mob.m[1]) * n });
	}
	return mods;
}

/* -------------------------------------------- */
/*  After an attack                                */
/* -------------------------------------------- */

const RAMSHACKLE = TRAIT_PATTERNS.ramshackle;

/** dnd4e.rollAttack (attacker's client), any attacker: traits of the creatures hit. */
export async function onAttackRolled(itemData, targetData, attackerActor) {
	if (!on()) return;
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
