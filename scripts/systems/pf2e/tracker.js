import { localize } from "../../core/constants.js";
import { registerTrackerAdapter } from "../../core/tracker-adapters.js";

/**
 * PF2e in the docked combat tracker (Combat Tracker Window).
 * - PF2e HUD's own tracker (reonZ/pf2e-hud) is what ours is modelled on: while
 *   it is showing, ours steps aside so there are never two.
 * - With PF2e's "tokens set name visibility" setting, players see "Unknown"
 *   for a combatant whose name the GM hasn't revealed (as the system's tracker).
 */
registerTrackerAdapter({
  id: "pf2e",
  systems: ["pf2e"],
  yield() {
    return !!document.getElementById("pf2e-hud-tracker");
  },
  name(combatant) {
    if (game.user.isGM) return undefined;
    const hides = game.pf2e?.settings?.tokens?.nameVisibility;
    if (!hides || combatant.playersCanSeeName !== false) return undefined;
    return localize("LUCD20.Tracker.Unknown");
  }
});
