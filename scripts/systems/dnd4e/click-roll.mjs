import { setting, log } from "./utils.mjs";

/*
 * Click to roll (owner, PLAN §32 D6, v0.99.0): using an attack power (the HUD, the sheet, a macro, the charge)
 * posts its card as before and then opens the system's attack roll window straight away, instead of waiting
 * for the card's Attack button. A power that lets you shift before the attack (Nimble Strike) opens it once the
 * shift is chosen or skipped, so the window doesn't cover the squares.
 * Option "Roll damage on a hit" (off by default): after an attack that hits a target, the damage roll window
 * opens too (the module's damage extras, quarry / curse..., are in it as usual).
 * Per player: only the client that used the power (the system's hooks fire there).
 */

/** dnd4e.usePower, after the module's own handlers. `shift`: the open "shift before the attack" choice, if any. */
export async function onUsePower(item, shift = null) {
	if (!setting("clickRoll")) return;
	if (!item?.system?.attack?.isAttack || typeof item.rollAttack !== "function") return;
	if (item.actor && item.actor.isOwner === false) return;
	if (shift) await Promise.resolve(shift).catch(() => null);
	log("click to roll", item.name);
	await item.rollAttack({});
}

/** dnd4e.rollAttack (the roller's client, after Dice So Nice): roll damage when it hit someone. */
export async function onAttackRolled(itemData, targetData, actor) {
	if (!setting("clickRoll") || !setting("clickRollDamage")) return;
	if (!(targetData?.targetHit ?? []).length) return;
	const item = (itemData?.uuid && fromUuidSync(itemData.uuid)) || actor?.items?.get(itemData?._id);
	if (!item || typeof item.rollDamage !== "function") return;
	if (item.system?.hit?.isDamage === false) return; // a power that deals no damage
	log("damage on a hit", item.name);
	await item.rollDamage({});
}
