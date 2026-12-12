import { defineFeature, getFeature } from "../../core/registry.js";

/*
 * D&D 4e Combat Automation, merged into LucD20 Automations (Q33): the old
 * module's settings become a few feature cards in the "D&D 4e" category.
 * The code still asks for its old keys through `setting(key)` (utils.mjs),
 * which this file maps onto the cards, so every part can be switched off
 * without a reload (the code checks the setting each time it acts).
 */

const SYSTEMS = ["dnd4e"];
const card = def => defineFeature({ category: "dnd4e", systems: SYSTEMS, scope: "world", defaultEnabled: true, ...def });

/** old key → [card id, option] (no option = the card's own switch). */
export const SETTING_MAP = {
  enableQuarry: ["dnd4eClassFeatures", "quarry"],
  enableCurse: ["dnd4eClassFeatures", "curse"],
  enableRage: ["dnd4eClassFeatures", "rage"],
  enableMarks: ["dnd4eClassFeatures", "marks"],
  warnNotNearest: ["dnd4eClassFeatures", "warnNotNearest"],
  primeShot: ["dnd4eClassFeatures", "primeShot"],
  classFeatures: ["dnd4eClassFeatures", "classFeatures"],
  tempHpFeatures: ["dnd4eClassFeatures", "tempHpFeatures"],
  conditionalRiders: ["dnd4eClassFeatures", "conditionalRiders"],
  powerRiders: ["dnd4eClassFeatures", "powerRiders"],
  enableCover: ["dnd4eCover"],
  coverPreview: ["dnd4eCover", "preview"],
  actionTracker: ["dnd4eActionTracker"],
  autoMoveActions: ["dnd4eActionTracker", "autoMoveActions"],
  actionPanel: ["dnd4eActionTracker", "panel"],
  actionWarnings: ["dnd4eActionTracker", "warnings"],
  dockPips: ["dnd4eActionTracker", "dockPips"],
  opportunityAttacks: ["dnd4eOpportunity"],
  clickRoll: ["dnd4eClickRoll"],
  clickRollDamage: ["dnd4eClickRoll", "damageOnHit"],
  reactionPrompts: ["dnd4eTriggeredPowers"],
  damageTargets: ["dnd4eDamageApply"],
  clickMovement: ["dnd4eClickMovement"],
  dragReach: ["dnd4eClickMovement", "dragReach"],
  readableRolls: ["dnd4eReadableRolls"],
  sheetModHighlights: ["dnd4eSheetHighlights"],
  powerLevels: ["dnd4ePowerSymbols"],
  tokenBadges: ["dnd4eTokenBadges"],
  textOverrides: ["dnd4eMonsterTexts"],
  monsterRiders: ["dnd4eMonsterPowers", "riders"],
  monsterConditional: ["dnd4eMonsterPowers", "conditional"],
  monsterTraits: ["dnd4eMonsterPowers", "traits"],
  monsterTriggers: ["dnd4eMonsterPowers", "triggers"]
};

/** The old module's setting(key), now read from the cards. */
export function dnd4eSetting(key) {
  if (key === "debug") return !!CONFIG.debug?.lucd20dnd4e;
  if (key === "preloadIndexes") return true;
  const entry = SETTING_MAP[key];
  if (!entry) return false;
  const feature = getFeature(entry[0]);
  if (!feature?.isEnabled) return false;
  return entry[1] ? !!feature.get(entry[1]) : true;
}

const refresh = {
  dock: () => import("./actions/dock.mjs").then(m => m.refreshDock?.()).catch(() => {}),
  powers: () => import("./power-badges.mjs").then(m => m.refreshAll?.()).catch(() => {}),
  tokens: () => canvas?.tokens?.placeables?.forEach(t => t.renderFlags?.set({ refresh: true })),
  cover: () => import("./cover-preview.mjs").then(m => (dnd4eSetting("coverPreview") ? m.drawPreview?.() : m.clearPreview?.())).catch(() => {})
};
const noop = () => {};

card({
  id: "dnd4eClassFeatures",
  settings: {
    quarry: { kind: "boolean", default: true },
    curse: { kind: "boolean", default: true },
    rage: { kind: "boolean", default: true },
    marks: { kind: "boolean", default: true },
    warnNotNearest: { kind: "boolean", default: true },
    primeShot: { kind: "boolean", default: true },
    classFeatures: { kind: "boolean", default: true },
    tempHpFeatures: { kind: "boolean", default: true },
    conditionalRiders: { kind: "boolean", default: true },
    powerRiders: { kind: "boolean", default: true }
  },
  enable: noop,
  onSettingChange: noop
});

card({
  id: "dnd4eCover",
  settings: {
    preview: { kind: "boolean", default: true, scope: "client" },
    previewSeconds: { kind: "number", default: 5, min: 0, scope: "client", dependsOn: "preview" }
  },
  enable: () => refresh.cover(),
  disable: () => refresh.cover(),
  onSettingChange: () => refresh.cover()
});

card({
  id: "dnd4eActionTracker",
  settings: {
    autoMoveActions: { kind: "boolean", default: true },
    panel: { kind: "boolean", default: true, scope: "client" },
    warnings: { kind: "boolean", default: true, scope: "client" },
    dockPips: { kind: "boolean", default: true, scope: "client" }
  },
  enable: () => refresh.dock(),
  disable: () => refresh.dock(),
  onSettingChange: () => refresh.dock()
});

// The 4e HUD (phase 39): a band across the bottom for the selected PC; per player.
const hud = () => import("./hud/hud.mjs");
card({
  id: "dnd4eHud",
  scope: "client",
  settings: {
    theme: { kind: "select", choices: { dark: "LUCD20.Dnd4eHud.Theme.dark", light: "LUCD20.Dnd4eHud.Theme.light" }, default: "dark", scope: "client" },
    hotbar: { kind: "boolean", default: true, scope: "client" },
    players: { kind: "boolean", default: true, scope: "client" }
  },
  enable: f => hud().then(m => m.mountHud(f)),
  disable: () => hud().then(m => m.unmountHud()),
  onSettingChange: f => hud().then(m => m.refreshHud(f))
});

// New Player Tips (owner, Q252–Q255): on the HUD, class by class; each player can turn them off.
// v0.96.0 (owner: "disable the combat tips except marks"): Marks (prey, curse, Misdirected Mark) stay on; the
// power suggestions are off by default. New keys, so a value saved under the old ones doesn't turn them back on.
card({
  id: "dnd4eTips",
  scope: "client",
  settings: {
    marks: { kind: "boolean", default: true, scope: "client" },
    rangerPowers: { kind: "boolean", default: false, scope: "client" },
    barbarianPowers: { kind: "boolean", default: false, scope: "client" },
    elfPowers: { kind: "boolean", default: false, scope: "client" },
    bardPowers: { kind: "boolean", default: false, scope: "client" }
  },
  enable: () => import("./hud/hud.mjs").then(m => m.refreshHud?.()).catch(() => {}),
  disable: () => import("./hud/hud.mjs").then(m => m.refreshHud?.()).catch(() => {}),
  onSettingChange: () => import("./hud/hud.mjs").then(m => m.refreshHud?.()).catch(() => {})
});

// Monster powers (owner, 2026-12-07: the Slaying Stone's creatures, PLAN §31): read from the power's text.
card({
  id: "dnd4eMonsterPowers",
  gmOnly: true,
  settings: {
    riders: { kind: "boolean", default: true },
    conditional: { kind: "boolean", default: true },
    traits: { kind: "boolean", default: true },
    triggers: { kind: "boolean", default: true }
  },
  enable: noop,
  onSettingChange: noop
});

card({ id: "dnd4eOpportunity", enable: noop });
// Click to roll (PLAN §32 D6): a used attack power opens its attack roll window at once; per player.
card({ id: "dnd4eClickRoll", scope: "client", settings: { damageOnHit: { kind: "boolean", default: false, scope: "client" } }, enable: noop, onSettingChange: noop });
card({ id: "dnd4eTriggeredPowers", enable: noop });
card({ id: "dnd4eDamageApply", enable: noop });
card({ id: "dnd4eClickMovement", settings: { dragReach: { kind: "boolean", default: true, scope: "client" } }, enable: noop, onSettingChange: noop });
card({ id: "dnd4eReadableRolls", scope: "client", enable: noop });
card({ id: "dnd4eSheetHighlights", scope: "client", enable: noop });
card({ id: "dnd4ePowerSymbols", scope: "client", enable: () => refresh.powers(), disable: () => refresh.powers() });
card({ id: "dnd4eTokenBadges", scope: "client", enable: () => refresh.tokens(), disable: () => refresh.tokens() });
card({
  id: "dnd4eMonsterTexts",
  gmOnly: true,
  enable: noop,
  // Import / export buttons in the card (the same window as Foundry's settings menu).
  renderPanel() {
    return `<div class="lucd20-tt-panel">
      <button type="button" data-action="featureAction" data-feature="dnd4eMonsterTexts" data-feature-action="open">
        <i class="fa-solid fa-language"></i> ${game.i18n.localize("DND4EAUTO.TextOverrides.Button")}</button>
    </div>`;
  },
  hubActions: {
    open: () => import("./features/text-overrides.mjs").then(m => m.openOverridesDialog?.())
  }
});
card({
  id: "dnd4eGameLanguage",
  scope: "client",
  defaultEnabled: false,
  settings: {
    language: { kind: "select", choices: { foundry: "DND4EAUTO.Settings.gameLanguage.Foundry", en: "English", "pt-BR": "Português (Brasil)" }, default: "foundry", requiresReload: true }
  },
  enable: noop
});
