import { MODULE_ID } from "./constants.mjs";
import { registerSettings } from "./settings.mjs";
import "./cards.mjs";
import "./chances.mjs";
import "./modifiers-matter.mjs";
import "./damage-estimate.mjs";
import "./skill-challenge.mjs";
import "./party-stash.mjs";
import "./reactions/opportunity-warning.mjs";
import * as flanking from "./flanking.mjs";
import * as sustain from "./sustain.mjs";
import "./shortcuts.mjs";
import "./token-reactions.mjs";
import "./tracker.mjs";
import { registerMigration } from "./migration.mjs";
import { registerSocket } from "./effects.mjs";
import { actorFromSpeaker, log, waitForDice } from "./utils.mjs";
import * as quarry from "./features/quarry.mjs";
import * as curse from "./features/curse.mjs";
import * as rage from "./features/rage.mjs";
import * as mark from "./features/mark.mjs";
import * as defeat from "./features/defeat.mjs";
import * as furiousAssault from "./features/furious-assault.mjs";
import * as onHit from "./features/on-hit.mjs";
import * as tempHp from "./features/temp-hp.mjs";
import * as conditional from "./features/conditional.mjs";
import * as classFeatures from "./features/class-features.mjs";
import * as forcedMove from "./movement/forced.mjs";
import * as clickRoll from "./click-roll.mjs";
import { shiftPicks } from "./actions/free-shift.mjs";
import * as charge from "./movement/charge.mjs";
import { drawDragReach, clearDragReach } from "./movement/drag-reach.mjs";
import * as powerBadges from "./power-badges.mjs";
import { onRollDamage, onRenderRollDialog } from "./damage-dialog.mjs";
import { onEvaluateCommonAttackBonuses, computeCover } from "./cover.mjs";
import { registerPreviewHooks, drawPreview } from "./cover-preview.mjs";
import { preloadCompendiumIndexes } from "./preload.mjs";
import { registerSheetModHooks } from "./sheet-mods.mjs";
import { registerGameLanguage, repairTranslations } from "./language.mjs";
import { registerBadgeHooks } from "./badges.mjs";
import { registerActionTracker, onUsePower as spendPowerAction } from "./actions/hooks.mjs";
import { ActionPanel } from "./actions/panel.mjs";
import * as opportunity from "./reactions/opportunity.mjs";
import * as triggers from "./reactions/triggers.mjs";
import * as damageApply from "./damage-apply.mjs";
import * as chatExpression from "./chat-expression.mjs";
import * as monsters from "./monsters/powers.mjs";
import * as monsterSpecials from "./monsters/specials.mjs";
import * as monsterTraits from "./monsters/traits.mjs";
import * as monsterTriggers from "./monsters/triggers.mjs";
import * as skillRolls from "./skill-rolls.mjs";
import * as textOverrides from "./features/text-overrides.mjs";

/*
 * Merged into LucD20 Automations: everything starts from our own init, after
 * the feature cards (and their settings) are registered, and only in dnd4e
 * worlds (the hooks below would otherwise also run in other systems).
 */
Hooks.once("lucd20-automations.init", () => {
	if (game.system.id !== "dnd4e") return;
	// Must run in "init": Foundry loads translations right after this hook.
	registerGameLanguage();
	// After the system's own i18nInit pre-localisation (registered before ours).
	Hooks.once("i18nInit", () => { try { repairTranslations(); } catch (err) { console.error(`${MODULE_ID} | translation repair`, err); } });
	registerSettings();
	registerMigration();
	registerHooks();
	registerPreviewHooks();
	registerBadgeHooks();
	registerDragReach();
	registerActionTracker();
	opportunity.registerOpportunityHooks();
	triggers.registerTriggerHooks();
	tempHp.registerTempHpHooks();
	classFeatures.registerClassFeatureHooks();
	skillRolls.registerSkillRollHooks();
	registerSheetModHooks();
	conditional.registerConditionalHooks();
	forcedMove.registerMovementHooks();
	textOverrides.registerTextOverrideHooks();
	monsterSpecials.registerSpecialHooks();
	const api = game.modules.get(MODULE_ID).api ?? (game.modules.get(MODULE_ID).api = {});
	api.dnd4e = {
		applyMark: mark.applyMark,
		computeCover,
		drawCoverPreview: drawPreview,
		openActionPanel: () => ActionPanel.open(),
		translateExisting: textOverrides.translateExisting,
	};
});

function registerHooks() {
Hooks.once("ready", () => {
	registerSocket();
	preloadCompendiumIndexes().catch((err) => console.warn(`${MODULE_ID} | preload`, err));
	log("ready");
});

/* A power was used (its chat card was posted). */
Hooks.on("dnd4e.usePower", async (item) => {
	const actor = item?.actor;
	if (!actor) return;
	try {
		await spendPowerAction(item);
		for (const feature of [quarry, curse, rage, furiousAssault, conditional, classFeatures]) {
			if (await feature.onUsePower(item, actor)) break;
		}
		await forcedMove.onUsePower(item, actor);
		// The free shift's choice, if its picker opened ("shift before or after you attack"):
		const shift = shiftPicks.get(actor.uuid) ?? null;
		shiftPicks.delete(actor.uuid);
		// a ranged attack whose shift comes first provokes from where it ends; the roll window waits for it too.
		opportunity.onUsePower(item, shift);
		clickRoll.onUsePower(item, shift).catch((err) => console.error(`${MODULE_ID} | click to roll`, err));
		await sustain.onUsePower(item);
		await charge.onUsePower(item, actor);
		await monsterTraits.onUsePower(item, actor);
		await monsterSpecials.onUsePower(item, actor);
	} catch (err) {
		console.error(`${MODULE_ID} | usePower`, err);
	}
});

/* An attack was rolled against targets (hit/miss known). */
Hooks.on("dnd4e.rollAttack", async (itemData, targetData, speaker) => {
	try {
		const actor = actorFromSpeaker(speaker);
		damageApply.onAttackRolledForDamage(itemData, targetData, speaker);
		onHit.clearAttackModChoices();
		opportunity.clearOpportunityAttack(actor);
		// Everything below depends on hit/miss: wait for Dice So Nice so it doesn't spoil the roll.
		await waitForDice();
		if (actor) await mark.onAttackRolled(itemData, targetData, actor);
		if (actor) await onHit.onAttackRolled(itemData, targetData, actor);
		await triggers.onAttackRolled(itemData, targetData, speaker);
		await conditional.onAttackRolled(itemData, targetData, actor);
		await forcedMove.onAttackRolled(itemData, targetData, actor);
		await classFeatures.onAttackRolled(itemData, targetData, actor);
		await monsters.onAttackRolled(itemData, targetData, actor);
		await monsterTraits.onAttackRolled(itemData, targetData, actor);
		await monsterSpecials.onAttackRolled(itemData, targetData, actor);
		await monsterTriggers.onAttackRolled(itemData, targetData, actor);
		await clickRoll.onAttackRolled(itemData, targetData, actor);
	} catch (err) {
		console.error(`${MODULE_ID} | rollAttack`, err);
	}
});

/* Damage: remember the power, then add toggles to the damage dialog. */
Hooks.on("dnd4e.rollDamage", (item) => onRollDamage(item));
Hooks.on("renderRollDialog", (app, element) => {
	try {
		onRenderRollDialog(app, element);
		onHit.onRenderAttackDialog(app, element);
		skillRolls.onRenderRollDialog(app, element, chatExpression.labelForVariable);
	} catch (err) {
		console.error(`${MODULE_ID} | renderRollDialog`, err);
	}
});

/* Attack rolls: Prime Shot and penalties from module effects. */
Hooks.on("dnd4e.preAttackRoll", (item, attacker, target, config) => {
	try {
		monsters.onPreAttackRoll(item, attacker, target, config);
		monsterTraits.onPreAttackRoll(item, attacker, target);
		onHit.onPreAttackRoll(item, attacker, target, config);
	} catch (err) {
		console.error(`${MODULE_ID} | preAttackRoll`, err);
	}
});

/* Attack dialog: automatic cover. */
Hooks.on("dnd4e.evaluateCommonAttackBonuses", (item, attacker, target, config) => {
	try {
		onEvaluateCommonAttackBonuses(item, attacker, target, config);
		flanking.onEvaluateCommonAttackBonuses(item, attacker, target, config);
	} catch (err) {
		console.error(`${MODULE_ID} | cover`, err);
	}
});

/* Monster powers: movement this turn; "until the grab ends". */
Hooks.on("moveToken", (doc, movement, operation) => {
	try { monsters.onMoveToken(doc, movement); } catch (err) { console.error(`${MODULE_ID} | monster movement`, err); }
	monsterTriggers.onMoveToken(doc, movement, operation).catch((err) => console.error(`${MODULE_ID} | monster trigger`, err));
});
Hooks.on("deleteActiveEffect", (effect) => {
	monsters.onDeleteEffect(effect).catch((err) => console.error(`${MODULE_ID} | monster grab`, err));
});

Hooks.on("combatTurnChange", (combat) => {
	monsterTraits.onTurnStart(combat).catch((err) => console.error(`${MODULE_ID} | monster turn start`, err));
});

Hooks.on("updateActor", (actor, changes) => {
	monsterTraits.onUpdateActor(actor, changes).catch((err) => console.error(`${MODULE_ID} | monster 0 HP`, err));
});

/* Quarry/curse end when the creature drops to 0 HP. */
Hooks.on("updateActor", (actor, changes) => {
	defeat.onUpdateActor(actor, changes).catch((err) => console.error(`${MODULE_ID} | updateActor`, err));
});

/* Damage cards: apply to the attack's targets, selected tokens, or retarget. */
Hooks.on("preCreateChatMessage", (message, data, options, userId) => {
	try {
		damageApply.onPreCreateChatMessage(message, data, options, userId);
	} catch (err) {
		console.error(`${MODULE_ID} | damage targets`, err);
	}
});
Hooks.on("renderChatMessageHTML", (message, html) => {
	try {
		damageApply.onRenderChatMessage(message, html);
		chatExpression.onRenderChatMessage(message, html);
		forcedMove.onRenderChatMessage(message, html);
		powerBadges.decorateChatCard(message, html);
	} catch (err) {
		console.error(`${MODULE_ID} | damage buttons`, err);
	}
});
}

/** D11: the reach while dragging your token in combat (movement/drag-reach.mjs). */
function registerDragReach() {
	let timer = null;
	const later = () => { clearTimeout(timer); timer = setTimeout(() => { timer = null; drawDragReach(); }, 30); };
	Hooks.on("refreshToken", (token) => { if (token.isPreview) later(); });
	// The drag ends (dropped or cancelled): the preview goes, and so do the squares.
	document.addEventListener("pointerup", () => setTimeout(drawDragReach, 60));
	Hooks.on("canvasTearDown", clearDragReach);
}
