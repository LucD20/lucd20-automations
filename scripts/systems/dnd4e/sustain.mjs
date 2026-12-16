import { MODULE_ID } from "./constants.mjs";
import { defineFeature } from "../../core/registry.js";
import { executeAsGM, onGMRequest } from "../../core/socket.js";
import { L, F, log } from "./utils.mjs";

/*
 * Sustain reminder (owner, PLAN §32 D12, v0.99.0: "the goblin shaman had it. Remind at the end of the turn on the
 * chat; I as the GM can click to end it there if it wasn't sustained").
 * - A power with a sustain (the system's `sustain.actionType`, or "Sustain Minor / Standard / Move" in its text,
 *   "Sustentar Mínima / Padrão / Movimento" too) used in combat is remembered on its user's actor (flag
 *   `sustain`: the power, its action, when it was used and by which user).
 * - At the end of each later turn of that creature, a chat line (GM and the actor's owners): "Goblin Shaman:
 *   Hex Cloud (sustain minor)" with an End button. Doing nothing keeps it; nothing ends on its own.
 * - End (the GM, or an owner through the GM): removes what the power made, found by time: effects whose origin
 *   is the caster or the power, created within 2 minutes after it was used, and the areas (Regions, templates)
 *   the same user placed in those 2 minutes. The line then says what was removed. The combat's end forgets
 *   every sustained power.
 */

const WINDOW = 2 * 60 * 1000;
const FLAG = "sustain";
const TEXT_RE = /\b(?:sustain|sustentar|sustenta[çc][ãa]o)\s*[:(]?\s*(minor|standard|move|m[íi]nima|padr[ãa]o|movimento)\b/i;
const ACTION = { minor: "minor", standard: "standard", move: "move", "mínima": "minor", minima: "minor", "padrão": "standard", padrao: "standard", movimento: "move" };
let feature = null;

function plain(html) {
	return String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ");
}

/** The sustain action of a power ("minor", "standard", "move"), or null. */
export function sustainOf(item) {
	const sys = item?.system ?? {};
	const type = String(sys.sustain?.actionType ?? "").toLowerCase();
	if (type && type !== "none") return ACTION[type] ?? type;
	const text = [sys.sustain?.detail, sys.effect?.detail, sys.special, plain(sys.description?.value)].filter(Boolean).join(" ");
	const m = text.match(TEXT_RE);
	return m ? ACTION[m[1].toLowerCase()] ?? m[1].toLowerCase() : null;
}

const records = (actor) => [...(actor?.getFlag?.(MODULE_ID, FLAG) ?? actor?.flags?.[MODULE_ID]?.[FLAG] ?? [])];

/** dnd4e.usePower (the user's client): remember a sustained power used in combat. */
export async function onUsePower(item) {
	if (!feature?.active || !game.combat?.started) return;
	const actor = item?.actor;
	const action = sustainOf(item);
	if (!actor || !action || !actor.isOwner) return;
	const combat = game.combat;
	const list = records(actor).filter((r) => r.item !== item.uuid);
	list.push({ id: foundry.utils.randomID(), item: item.uuid, name: item.name, action, time: Date.now(), user: game.user.id, turn: `${combat.round}.${combat.turn}` });
	log("sustain: remembered", actor.name, item.name, action);
	await actor.setFlag(MODULE_ID, FLAG, list);
}

/** combatTurnChange (active GM): the creature whose turn just ended gets a line per sustained power. */
async function onTurnChange(combat, prior) {
	if (!feature?.active || !game.users.activeGM?.isSelf || !prior?.combatantId) return;
	const actor = combat.combatants?.get?.(prior.combatantId)?.actor;
	if (!actor) return;
	for (const r of records(actor)) {
		if (r.turn === `${prior.round}.${prior.turn}`) continue; // used this very turn: nothing to sustain yet
		const owners = game.users.filter((u) => u.isGM || actor.testUserPermission(u, "OWNER")).map((u) => u.id);
		await ChatMessage.create({
			speaker: ChatMessage.getSpeaker({ actor }),
			whisper: owners,
			content: `<div class="d4ea-sustain-card"><span>${F("Sustain.Line", { name: foundry.utils.escapeHTML(actor.name), power: foundry.utils.escapeHTML(r.name), action: L(`Sustain.Action.${r.action}`) })}</span>
				<button type="button" class="d4ea-sustain-end"><i class="fa-solid fa-xmark"></i> ${L("Sustain.End")}</button></div>`,
			flags: { [MODULE_ID]: { sustain: { actor: actor.uuid, id: r.id } } },
		});
	}
}

/** End a sustained power: remove its effects and areas, forget it. Runs on the active GM. */
async function endSustain({ actor: actorUuid, id }, senderId) {
	const actor = fromUuidSync(actorUuid);
	const sender = game.users.get(senderId);
	if (!actor || !(sender?.isGM || actor.testUserPermission?.(sender, "OWNER"))) return { ok: false };
	const r = records(actor).find((x) => x.id === id);
	if (!r) return { ok: true, effects: 0, areas: 0, gone: true };
	const inWindow = (doc) => {
		const t = doc?._stats?.createdTime ?? 0;
		return t >= r.time - 1000 && t <= r.time + WINDOW;
	};
	let effects = 0;
	const actors = new Set((canvas.scene?.tokens?.contents ?? []).map((t) => t.actor).filter(Boolean));
	actors.add(actor);
	for (const a of actors) {
		const gone = (a.effects?.contents ?? [...(a.effects ?? [])]).filter((e) => inWindow(e) && [actor.uuid, r.item].includes(e.origin)).map((e) => e.id);
		if (gone.length) { await a.deleteEmbeddedDocuments("ActiveEffect", gone); effects += gone.length; }
	}
	let areas = 0;
	for (const kind of ["Region", "MeasuredTemplate"]) {
		const coll = kind === "Region" ? canvas.scene?.regions : canvas.scene?.templates;
		const docs = (coll?.contents ?? []).filter((d) => inWindow(d) && (d._stats?.lastModifiedBy ?? d.author?.id ?? d.user?.id) === r.user).map((d) => d.id);
		if (docs.length) { await canvas.scene.deleteEmbeddedDocuments(kind, docs); areas += docs.length; }
	}
	await actor.setFlag(MODULE_ID, FLAG, records(actor).filter((x) => x.id !== id));
	log("sustain: ended", actor.name, r.name, effects, areas);
	return { ok: true, effects, areas };
}

async function onEndButton(message, btn) {
	const data = message.getFlag?.(MODULE_ID, "sustain") ?? message.flags?.[MODULE_ID]?.sustain;
	if (!data || data.ended) return;
	btn.disabled = true;
	const res = await executeAsGM("dnd4eSustainEnd", data).catch((err) => (console.error(`${MODULE_ID} | sustain end`, err), null));
	if (!res?.ok) { btn.disabled = false; return; }
	const text = F("Sustain.Ended", { effects: res.effects ?? 0, areas: res.areas ?? 0 });
	if (message.isOwner || game.user.isGM) await message.update({ content: `<div class="d4ea-sustain-card is-ended">${text}</div>`, [`flags.${MODULE_ID}.sustain.ended`]: true });
}

defineFeature({
	id: "dnd4eSustain",
	category: "dnd4e",
	systems: ["dnd4e"],
	scope: "world",
	defaultEnabled: true,
	init() {
		onGMRequest("dnd4eSustainEnd", endSustain);
	},
	enable(f) {
		feature = f;
		f.on("combatTurnChange", (combat, prior) => onTurnChange(combat, prior).catch((err) => console.error(`${MODULE_ID} | sustain`, err)));
		f.on("deleteCombat", (combat) => {
			if (!game.users.activeGM?.isSelf) return;
			for (const c of combat.combatants ?? []) if (records(c.actor).length) c.actor.unsetFlag(MODULE_ID, FLAG);
		});
		f.on("renderChatMessageHTML", (message, html) => {
			html.querySelectorAll?.(".d4ea-sustain-end").forEach((b) => b.addEventListener("click", (ev) => { ev.preventDefault(); onEndButton(message, b); }));
		});
		f.onCleanup(() => { feature = null; });
	},
});

export const _test = { endSustain, onTurnChange, records };
