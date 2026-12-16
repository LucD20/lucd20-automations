import { registerTrackerAdapter } from "../../core/tracker-adapters.js";
import { setting } from "./utils.mjs";
import { canModify, togglePip } from "./actions/state.mjs";
import { pipHTML } from "./actions/panel.mjs";

/*
 * D&D 4e in the docked combat tracker (Combat Tracker Window): the Action
 * Tracker's pips under each name, as in Foundry's own tracker
 * (actions/tracker-pips.mjs). A click on a pip toggles it (owner / GM).
 */
registerTrackerAdapter({
	id: "dnd4e",
	systems: ["dnd4e"],
	row(combatant) {
		if (!setting("actionTracker") || !combatant.combat?.started) return "";
		return `<span class="d4ea-tracker-pips">${pipHTML(combatant, { interactive: canModify(combatant) })}</span>`;
	},
	bind(root, combat) {
		for (const pip of root.querySelectorAll(".lt-extras .d4ea-pip[data-kind]")) {
			pip.addEventListener("click", async (ev) => {
				ev.preventDefault();
				ev.stopPropagation();
				const id = pip.closest("[data-combatant-id]")?.dataset.combatantId;
				const combatant = combat.combatants.get(id);
				if (combatant && canModify(combatant)) await togglePip(combatant, pip.dataset.kind);
			});
		}
	},
});
