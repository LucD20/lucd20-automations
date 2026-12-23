import { MODULE_ID, error, localize } from "../../core/constants.js";
import { attackerActor, combatFor } from "./card.js";
import { defineFeature } from "../../core/registry.js";

/**
 * 13th Age: Usage Rules (PLAN §33.3 item 10, §33.12). The system counts a power's uses (and asks at 0),
 * recharges, and brings arc/desperate powers back on a failed death save or the last recovery. Missing:
 * - Monster limited use: an NPC action whose name or description says "N/battle" (the system's monsters
 *   write "Limited use: 1/battle.") or "once / twice per battle" has no uses field. Its uses this battle
 *   are counted, and using it past the limit asks first.
 * - 2 per arc, never twice in the same battle: a PC power with arc ("daily") usage and 2 or more uses
 *   asks first when it was already used this battle.
 * - Per-battle resources (momentum, focus, bravado) start each battle at their default; the system only
 *   resets them at a rest (command points it already sets when a combatant is added).
 * Uses are counted on the active GM's client from the attack cards (`flags.archmage.item`), in the
 * encounter's flag `amUses` [{ item: uuid, count }] (a list: Foundry breaks up keys with dots, PLAN §26.6);
 * a new encounter starts at zero.
 */

const L = (key, data) => localize(`LUCD20.Archmage.Usage.${key}`, data);
const esc = v => Handlebars.escapeExpression(String(v ?? ""));
const strip = html => String(html ?? "").replace(/<[^>]+>/g, " ");
const WORDS = { once: 1, twice: 2, thrice: 3 };
let active = null;

/** "N/battle" for an NPC action: the number, or 0. */
export function battleLimit(item) {
  if (!item || item.actor?.type !== "npc") return 0;
  const text = `${item.name ?? ""} ${strip(item.system?.description?.value)}`;
  const n = text.match(/\b(\d+)\s*\/\s*battle\b/i);
  if (n) return Number(n[1]) || 0;
  const w = text.match(/\b(once|twice|thrice)\s+(?:per|a|each)\s+battle\b/i);
  return w ? WORDS[w[1].toLowerCase()] : 0;
}

/** A PC power used 2 (or more) times per arc: never twice in the same battle. */
export async function isTwicePerArc(item) {
  if (!item || item.actor?.type !== "character") return false;
  if (!["daily", "daily-desperate"].includes(item.system?.powerUsage?.value)) return false;
  const max = typeof item.resolveMaxQuantity === "function" ? await item.resolveMaxQuantity() : Number(item.system?.maxQuantity?.value);
  return (Number(max) || 0) >= 2;
}

export function usesThisBattle(item, combat = game.combat) {
  const uses = combat?.getFlag?.(MODULE_ID, "amUses");
  return Array.isArray(uses) ? Number(uses.find(u => u.item === item?.uuid)?.count) || 0 : 0;
}

/** Why using this item now breaks a usage rule (text), or null. */
export async function usageProblem(item) {
  const combat = combatFor(item?.actor);
  if (!active || !combat?.started || !item) return null;
  const used = usesThisBattle(item, combat);
  if (active.get("monsters")) {
    const limit = battleLimit(item);
    if (limit && used >= limit) return L("MonsterLimit", { name: item.name, used, limit });
  }
  if (active.get("twicePerArc") && used >= 1 && await isTwicePerArc(item)) return L("TwicePerArc", { name: item.name });
  return null;
}

async function confirm(text) {
  const DialogV2 = foundry.applications?.api?.DialogV2;
  if (!DialogV2?.confirm) return true;
  return DialogV2.confirm({ window: { title: L("ConfirmTitle") }, content: `<p>${esc(text)}</p>`, rejectClose: false });
}

/** GM: count a use from the attack card. */
async function countUse(message) {
  const combat = combatFor(attackerActor(message));
  const uuid = message.flags?.archmage?.item;
  if (!game.user.isActiveGM || !combat?.started || !uuid) return;
  const stored = combat.getFlag(MODULE_ID, "amUses");
  const uses = Array.isArray(stored) ? stored.map(u => ({ ...u })) : [];
  const entry = uses.find(u => u.item === uuid);
  if (entry) entry.count = (Number(entry.count) || 0) + 1;
  else uses.push({ item: uuid, count: 1 });
  await combat.setFlag(MODULE_ID, "amUses", uses);
}

/** One count after the other: two cards at once must not overwrite each other's. */
let counting = Promise.resolve();
const countLater = message => (counting = counting.then(() => countUse(message)).catch(err => error("archmageUsage: count failed.", err)));

/** One hero's per-battle resources back to their default. */
async function resetResources(actor) {
  const update = {};
  for (const [key, res] of Object.entries(actor.system?.resources?.perCombat ?? {})) {
    if (key === "commandPoints") continue; // the system sets these when the combatant is added
    const start = Number(res?.default) || 0;
    if (res && Number(res.current) !== start) update[`system.resources.perCombat.${key}.current`] = start;
  }
  if (Object.keys(update).length) await actor.update(update);
}

/**
 * GM: a hero joins an encounter that has not begun: reset now, before initiative, so what an initiative roll gives
 * (a rogue's bravado) is still there when the battle begins. Remembered on the encounter ([actor uuid]).
 */
async function joined(combatant) {
  const combat = combatant.parent ?? combatant.combat;
  const actor = combatant.actor;
  if (!game.user.isActiveGM || !active?.get("resources") || !combat?.setFlag || combat.started || actor?.type !== "character") return;
  const list = combat.getFlag(MODULE_ID, "amUsageReset") ?? [];
  if (list.includes(actor.uuid) || [...(game.combats ?? [])].some(c => c !== combat && c.started && [...c.combatants].some(x => x.actor === actor))) return;
  await combat.setFlag(MODULE_ID, "amUsageReset", [...list, actor.uuid]);
  await resetResources(actor);
}

/** GM: when a battle begins, the same for the heroes not reset when they joined. */
async function battleStart(combat) {
  if (!game.user.isActiveGM || !active?.get("resources") || typeof combat.setFlag !== "function") return;
  if (combat.getFlag(MODULE_ID, "amUsageStart")) return;
  await combat.setFlag(MODULE_ID, "amUsageStart", true);
  // Encounters prepared ahead: what these heroes gain in this battle is reset when the next one begins.
  const heroes = new Set([...(combat.combatants ?? [])].map(c => c.actor?.uuid));
  for (const other of game.combats ?? []) {
    const list = other !== combat && !other.started ? other.getFlag?.(MODULE_ID, "amUsageReset") ?? [] : [];
    if (list.some(uuid => heroes.has(uuid))) await other.setFlag(MODULE_ID, "amUsageReset", list.filter(uuid => !heroes.has(uuid)));
  }
  const done = new Set(combat.getFlag(MODULE_ID, "amUsageReset") ?? []);
  for (const c of combat.combatants ?? []) {
    const actor = c.actor;
    if (actor?.type !== "character" || done.has(actor.uuid)) continue;
    done.add(actor.uuid);
    await resetResources(actor);
  }
}

defineFeature({
  id: "archmageUsage",
  category: "archmage",
  systems: ["archmage"],
  scope: "world",
  defaultEnabled: true,
  settings: {
    monsters: { kind: "boolean", default: true },
    twicePerArc: { kind: "boolean", default: true },
    resources: { kind: "boolean", default: true }
  },

  enable(feature) {
    active = feature;
    const ItemClass = CONFIG.Item?.documentClass;
    if (typeof ItemClass?.prototype?.roll === "function") {
      feature.wrap(ItemClass.prototype, "roll", async function (original, ...args) {
        const problem = await usageProblem(this).catch(err => { error("archmageUsage: check failed.", err); return null; });
        if (problem && !(await confirm(problem))) return null;
        return original(...args);
      });
    }
    feature.on("createChatMessage", message => { countLater(message); });
    let joining = Promise.resolve(); // several at once: one after the other, for the list
    feature.on("createCombatant", combatant => {
      joining = joining.then(() => joined(combatant)).catch(err => error("archmageUsage: reset failed.", err));
    });
    feature.on("updateCombat", (combat, change) => {
      if (change?.round === 1 && combat.started) battleStart(combat).catch(err => error("archmageUsage: battle start failed.", err));
    });
    feature.onCleanup(() => { active = null; });
  }
});

export const _test = { countUse, battleStart, joined };
