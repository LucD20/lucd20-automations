import { MODULE_ID } from "../constants.mjs";
import { F, L, setting, log, tokenForActor, gridDistance, areAllies, areEnemies, isDefeated, isAreaPower, isCloseAttack, isMeleePower, isRangedPower, footprint } from "../utils.mjs";
import { rollDamageCard } from "../damage-apply.mjs";
import { pickMovement } from "../movement/picker.mjs";
import { isOpportunityAttack } from "../reactions/opportunity.mjs";
import { createEffects, deleteEffects, showIconAlways } from "../effects.mjs";
import { TRAIT_PATTERNS, monsterTriggersOf } from "./parse.mjs";
import { movedThisTurn } from "./powers.mjs";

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
 *   E11 Regeneration     "regains 10 hit points whenever he starts his turn and has at least 1 hit point": healed
 *                        at that turn's start, with the power's own exception (silvered weapons) in the GM's note
 *   E11 Skirmish, E12 Great Position  "ends his move at least 4 squares away from his starting point … 1d8 extra
 *                        damage on his melee attacks": a damage-window box, ticked when it has (this turn)
 *   E12 Goblin Phalanx Leader  "+2 bonus to AC while at least one goblin or hobgoblin ally is adjacent to him, and
 *                        each goblin ally adjacent to him gains a +1 bonus to AC": −2 / −1 to attacks against AC
 *   E12 Raging Mount     "While the drake is bloodied, its rider gains a +2 bonus to attack rolls and damage rolls
 *                        with melee attacks": the rider is an ally whose token overlaps the drake's
 *   E13 Heedless Blood   "While bloodied, the orc takes a –2 penalty to AC": +2 to attacks against its AC
 *   E13 First bloodied   (Trigger lines) "+5 bonus to all defenses until the end of his next turn": the effect;
 *                        "makes a melee basic attack and shifts its speed": a basic attack card and the shift;
 *                        "vengeful wolf spirit recharges, and the orc uses it": the power regained, a card to use it
 *   E13 Savage Demise    "The orc drops to 0 hit points … makes a melee basic attack": a card with it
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
	// Goblin Phalanx Leader (AC), Heedless Blood (the target's), Raging Mount (the attacker's mount)
	if (target?.actor && def === "ac") {
		const ph = phalanxBonus(target);
		if (ph) mods.push({ key: "monsterPhalanx", label: F("Monster.DefenceWhile", { power: ph.power, value: ph.value }), value: -ph.value });
	}
	const hb = target ? trait(target.actor, TRAIT_PATTERNS.heedless) : null;
	if (hb && def && defencesIn(hb.m[2]).includes(def) && isBloodied(target.actor)) {
		mods.push({ key: "monsterHeedless", label: F("Monster.PenaltyWhile", { power: hb.item.name, value: hb.m[1] }), value: Number(hb.m[1]) });
	}
	const rm = ragingMount(attacker, item, target);
	if (rm) mods.push({ key: "monsterRagingMount", label: F("Monster.MountBonus", { power: rm.item.name, value: rm.m[1] }), value: Number(rm.m[1]) });
	const mob = trait(attacker.actor, MOB);
	if (mob && target) {
		const kind = nameRe(mob.m[2]);
		const n = canvas.tokens.placeables.filter((t) => t !== attacker && t !== target && t.actor && !isDefeated(t)
			&& areAllies(attacker, t) && gridDistance(t, target) <= 1 && (kind.test(t.name) || kind.test(t.actor.name))).length;
		if (n) mods.push({ key: "monsterMob", label: F("Monster.Mob", { power: mob.item.name, n }), value: Number(mob.m[1]) * n });
	}
	return mods;
}

export const isBloodied = (actor) => { const hp = actor?.system?.attributes?.hp; return Number(hp?.max) > 0 && Number(hp?.value) <= Number(hp.max) / 2; };

/** The mount a rider sits on: an ally whose token overlaps the rider's (the rider placed on the mount). */
export function mountOf(token) {
	if (!token?.document) return null;
	const a = footprint(token);
	return canvas.tokens.placeables.find((t) => t !== token && t.actor && !isDefeated(t) && areAllies(token, t)
		&& (() => { const b = footprint(t); return a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1; })()) ?? null;
}

/** Raging Mount: the attacker's mount is bloodied and this is a melee attack → { item, m }. */
function ragingMount(attacker, item, target) {
	if (!isMeleePower(item, target ? [target] : [], attacker)) return null;
	const mount = mountOf(attacker);
	const rm = mount ? trait(mount.actor, TRAIT_PATTERNS.ragingMount) : null;
	return rm && isBloodied(mount.actor) ? rm : null;
}

/** "goblin or hobgoblin" → a test on a token's name, actor name or race. */
function kindTest(words) {
	const list = String(words).split(/\s*(?:,|\bor\b|\band\b)\s*/i).map((w) => w.trim().replace(/s$/i, "")).filter(Boolean);
	const re = new RegExp(`\\b(?:${list.join("|")})s?\\b`, "i");
	return (t) => re.test(t.name) || re.test(t.actor?.name ?? "") || re.test(String(t.actor?.system?.details?.race ?? ""));
}

/** Goblin Phalanx Leader: the AC bonus this target has now → { power, value } or null. */
function phalanxBonus(target) {
	const adjacentAllies = canvas.tokens.placeables.filter((t) => t !== target && t.actor && !isDefeated(t) && areAllies(target, t) && gridDistance(t, target) <= 1);
	const own = trait(target.actor, TRAIT_PATTERNS.phalanx);
	if (own && adjacentAllies.some(kindTest(own.m[2]))) return { power: own.item.name, value: Number(own.m[1]) };
	for (const leader of adjacentAllies) {
		const ph = trait(leader.actor, TRAIT_PATTERNS.phalanx);
		if (ph?.m[3] && kindTest(ph.m[3])(target)) return { power: ph.item.name, value: Number(ph.m[4]) };
	}
	return null;
}

/** Damage-window boxes: Skirmish / Great Position, Raging Mount. */
export function damageExtras({ actor, item, targets = [] }) {
	if (!on() || actor?.type !== "NPC") return [];
	const me = tokenForActor(actor);
	const out = [];
	const sk = trait(actor, TRAIT_PATTERNS.skirmish);
	if (sk && me) {
		const melee = /melee/i.test(sk.m[3]);
		const fits = melee ? isMeleePower(item, targets, me) : isRangedPower(item, targets[0] ?? null, me);
		if (fits) out.push({ id: "monsterSkirmish", label: F("Monster.Skirmish", { power: sk.item.name, extra: sk.m[2] }), hint: L("Monster.SkirmishHint"),
			formula: sk.m[2], checked: movedThisTurn(me).away >= Number(sk.m[1]), requiresHit: true });
	}
	const rm = me ? ragingMount(me, item, targets[0]) : null;
	if (rm) out.push({ id: "monsterRagingMount", label: F("Monster.MountBonus", { power: rm.item.name, value: rm.m[1] }), formula: rm.m[1], checked: true, requiresHit: true });
	return out;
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

export const auraSize = (item) => Number(item.system?.auraSize) || Number(String(item.system?.description?.value ?? "").match(/aura (\d+)/i)?.[1]) || 1;

/** combatTurnChange (active GM): auras that hurt an enemy starting its turn in them. */
export async function onTurnStart(combat) {
	if (!on() || !game.users.activeGM?.isSelf || !combat?.started) return;
	const victim = combat.combatant?.token?.object;
	if (!victim?.actor || isDefeated(victim)) return;
	await regenerate(victim);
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

/** Regeneration: hit points back at the start of the creature's own turn, if it has at least 1. */
async function regenerate(token) {
	const actor = token.actor;
	const rg = trait(actor, TRAIT_PATTERNS.regeneration);
	const hp = actor?.system?.attributes?.hp;
	if (!rg || !hp || Number(hp.value) < 1 || Number(hp.value) >= Number(hp.max)) return;
	const value = Math.min(Number(hp.max), Number(hp.value) + Number(rg.m[1]));
	await actor.update({ "system.attributes.hp.value": value });
	const exception = effectText(rg.item).match(/[^.]*\b(?:doesn['’]t|does not|cannot|can['’]t) (?:function|work|regenerate)[^.]*\./i)?.[0]?.trim();
	ChatMessage.create({
		speaker: ChatMessage.getSpeaker({ actor }),
		whisper: game.users.filter((u) => u.isGM).map((u) => u.id),
		content: `<p>${F("Monster.Regenerates", { name: token.name, power: rg.item.name, n: value - Number(hp.value) })}</p>${exception ? `<p><em>${foundry.utils.escapeHTML(exception)}</em></p>` : ""}`,
	});
	log("regeneration", token.name, value);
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
	if (hp === undefined) return;
	if (actor?.type === "NPC") {
		await onBloodied(actor);
		await onDown(actor, Number(hp));
	}
	if (Number(hp) > 0 || !/\bbeast\b/i.test(String(actor?.system?.details?.type ?? ""))) return;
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

/* -------------------------------------------- */
/*  First bloodied, 0 hit points (Trigger lines)   */
/* -------------------------------------------- */

const powersWith = (actor, kind) => actor.items.filter((p) => monsterTriggersOf(p).some((x) => x.kind === kind));

/** The first time this creature is bloodied in this combat: its "is (first) bloodied" powers. */
async function onBloodied(actor) {
	const combat = game.combat;
	const me = tokenForActor(actor);
	if (!combat?.started || !me || !isBloodied(actor) || Number(actor.system.attributes.hp.value) <= 0) return;
	const powers = powersWith(actor, "bloodied");
	if (!powers.length || combat.getFlag(MODULE_ID, `bloodied.${me.document.id}`)) return;
	await combat.setFlag(MODULE_ID, `bloodied.${me.document.id}`, true);
	const { basicAttackCard, useCard } = await import("./specials.mjs");
	for (const power of powers) {
		const text = effectText(power);
		const boost = text.match(/gains a \+(\d+) bonus to (all defen[cs]es|AC|Fortitude|Reflex|Will)[^.]*? until the end of (?:his|her|its) next turn/i);
		if (boost) {
			const effect = {
				name: `${power.name} (+${boost[1]})`, img: power.img || "icons/svg/upgrade.svg", origin: actor.uuid, disabled: false,
				system: { durationType: "endOfUserTurn", changes: defencesIn(boost[2]).map((d) => ({ key: `system.defences.${d}.untyped`, type: "add", value: boost[1], priority: null })) },
				flags: { [MODULE_ID]: { kind: "monsterBloodied", source: actor.uuid } },
			};
			const showIcon = showIconAlways();
			if (showIcon !== undefined) effect.showIcon = showIcon;
			await createEffects(actor, [effect]);
			continue;
		}
		const reason = F("Monster.BloodiedReason", { name: me.name });
		const recharge = text.match(/([\w\s’'-]+?) recharges, and (?:the [\w\s]+?|it|he|she) uses it/i);
		const again = recharge ? actor.items.find((i) => i.type === "power" && i.name.toLowerCase() === recharge[1].trim().toLowerCase()) : null;
		if (again) {
			const max = Number(again.system.uses?.max) || 1;
			await again.update({ "system.uses.value": max });
			await useCard(actor, power.name, again, reason);
		}
		if (/makes a melee basic attack/i.test(text)) await basicAttackCard({ actor, power: power.name, tokens: [me], reason });
		if (/shifts (?:its|his|her) speed/i.test(text)) await pickMovement({ token: me, mode: "shift", squares: Number(actor.system?.movement?.walk?.value) || Number(actor.system?.movement?.base?.value) || 6, power: power.name, moveOptions: { countMovement: false } });
		log("first bloodied", me.name, power.name);
	}
}

const down = new Set(); // token ids at 0 HP whose Savage Demise was offered

/** 0 hit points: "drops to 0 hit points" powers (a basic attack card); Eye of Leadership ends. */
async function onDown(actor, hp) {
	const me = tokenForActor(actor);
	if (!me) return;
	if (hp > 0) { down.delete(me.document.id); return; }
	if (down.has(me.document.id)) return;
	down.add(me.document.id);
	for (const t of canvas.tokens.placeables) {
		const ids = (t.actor?.effects ?? []).filter((e) => e.flags?.[MODULE_ID]?.kind === "allyBoost" && e.flags[MODULE_ID].source === actor.uuid).map((e) => e.id);
		if (ids.length) await deleteEffects(t.actor, ids);
	}
	if (!game.combat?.started) return;
	const { basicAttackCard } = await import("./specials.mjs");
	for (const power of powersWith(actor, "dropsToZero")) {
		if (/makes a melee basic attack/i.test(effectText(power))) await basicAttackCard({ actor, power: power.name, tokens: [me], allowDown: true, reason: F("Monster.DownReason", { name: me.name }) });
	}
}
