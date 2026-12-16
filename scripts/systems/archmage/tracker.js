import { localize } from "../../core/constants.js";
import { registerTrackerAdapter } from "../../core/tracker-adapters.js";

/**
 * 13th Age in the docked combat tracker (Combat Tracker Window): the
 * escalation die beside the round, as the system works it out
 * (`ArchmageUtility.getEscalation`: round − 1, 0–6, plus the GM's offset).
 */
function escalation(combat) {
  const util = game.archmage?.ArchmageUtility;
  if (typeof util?.getEscalation === "function") return Number(util.getEscalation(combat)) || 0;
  const round = Number(combat?.round) || 0;
  const offset = Number(combat?.getFlag?.("archmage", "edOffset")) || 0;
  return Math.max(0, Math.min(6, round - 1 + offset));
}

registerTrackerAdapter({
  id: "archmage",
  systems: ["archmage"],
  footer(combat) {
    if (!combat?.started) return "";
    const ed = escalation(combat);
    const tip = localize("LUCD20.Tracker.Escalation");
    return `<span class="lt-ed${ed ? "" : " zero"}" data-tooltip="${tip}" aria-label="${tip}">${ed}</span>`;
  }
});
