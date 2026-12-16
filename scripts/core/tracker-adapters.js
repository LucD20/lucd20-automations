import { systemMatches } from "./constants.js";

/**
 * System adapters for the docked combat tracker (Combat Tracker Window,
 * `scripts/features/combat-tracker-window/`). The tracker itself is generic: it
 * reads combatants, initiative and `system.attributes.hp` the same way in every
 * system. A system (or any HUD we make for one) adds what only it knows through
 * an adapter, registered once when its code loads:
 *
 * ```js
 * registerTrackerAdapter({
 *   id: "dnd4e",
 *   systems: ["dnd4e"],                 // optional: only in these systems
 *   name(combatant) {},                 // optional: the name players see (string), or undefined
 *   health(combatant, { canObserve }) {},// optional: { value, max, temp, tooltip } or null (no HP);
 *                                       //   undefined = the default reading. Never return numbers
 *                                       //   the user may not see (canObserve false).
 *   row(combatant, { isGM, isCurrent }) {},  // optional: HTML under the name (pips, badges)
 *   footer(combat, { isGM }) {},        // optional: HTML beside the round (escalation die …)
 *   bind(root, combat) {},              // optional: listeners for the HTML above, after each draw
 *   yield() {},                         // optional: true = another tracker is showing; hide ours
 *   hooks: ["someHook"]                 // optional: more hooks that should re-draw the tracker
 * });
 * ```
 *
 * Other features can also listen to `Hooks.callAll("lucd20.renderTracker", root, combat)`.
 */

const adapters = new Map();

export function registerTrackerAdapter(adapter) {
  if (!adapter?.id) throw new Error("lucd20-automations | A tracker adapter needs an id.");
  adapters.set(adapter.id, adapter);
  return () => adapters.delete(adapter.id);
}

/** Adapters that apply to the active system. */
export function trackerAdapters() {
  return [...adapters.values()].filter(a => !a.systems || a.systems.some(systemMatches));
}
