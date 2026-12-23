import { defineFeature } from "../../core/registry.js";
import { startHud } from "./hud.js";
import { startPopout } from "./popout.js";

/**
 * Combat Tracker Window (replaces part of Monk's Combat Details). Per player.
 *
 * Style "docked" (default, hud.js): our own tracker panel at the bottom right,
 * full or collapsed (current + next 1–3), in every system; systems add to it
 * through core/tracker-adapters.js. Style "popout" (popout.js): the first
 * version, Foundry's own tracker popped out at the same place.
 */
defineFeature({
  id: "combatTrackerWindow",
  category: "combat",
  scope: "client",
  defaultEnabled: true,
  settings: {
    style: {
      kind: "select",
      choices: {
        docked: "LUCD20.Feature.combatTrackerWindow.Setting.style.Docked",
        popout: "LUCD20.Feature.combatTrackerWindow.Setting.style.Popout"
      },
      default: "docked"
    },
    collapsedNext: { kind: "range", min: 1, max: 3, step: 1, default: 2, dependsOn: "style", dependsValue: "docked" },
    closeOnEnd: { kind: "boolean", default: true, dependsOn: "style", dependsValue: "popout" }
  },

  enable(feature) {
    if (feature.get("style") === "popout") startPopout(feature);
    else startHud(feature);
  }
  // Any option change: disable + enable (the default), which re-draws.
});
