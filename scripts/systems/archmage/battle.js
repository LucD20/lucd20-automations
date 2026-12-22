import { MODULE_ID, error, localize } from "../../core/constants.js";
import { defineFeature } from "../../core/registry.js";
import { addChatControl, refreshChatControls } from "../../core/chat-controls.js";

/**
 * 13th Age: End of Battle and the Arc (PLAN §33.3 items 4–5, §33.11). GM only.
 * The system already, when an encounter is deleted: clears temporary HP, ends effects timed to the battle,
 * and lists the rest (save-ends, no duration) on an end-of-battle card. It has per-actor Quick Rest and
 * Full Heal-Up routines (recoveries until unstaggered, recharge rolls, per-battle powers, 2e skulls down to
 * one; everything back at heal-up). This adds, on the active GM's client:
 * - End of battle (2e: "all harmful effects on PCs end"): the conditions, ongoing damage and save-ends
 *   effects still on a PC are removed; a dying PC recovers as if a death save succeeded (a recovery).
 * - The arc's battle count (four battles, or three hard ones: a setting) and one GM card per battle:
 *   what ended, "battle N of 4", buttons to count it once, twice (brutal) or not at all, and Quick Rest
 *   for the party (the system's routine for each PC in the battle).
 * - Retreat (chat menu, during an encounter): ends it, the card says so (a narrative loss); it still counts.
 * - Full Heal-Up (chat menu): the system's routine for every living player character, a new arc (count back to
 *   0), and the icon dice rolled for the new arc (a GM note for a hero whose dice show no 5 or 6).
 */

const L = (key, data) => localize(`LUCD20.Archmage.Battle.${key}`, data);
const esc = v => Handlebars.escapeExpression(String(v ?? ""));
const ARC_KEY = "archmageArc";
const CARD = "archmageBattle";
const HARMFUL = new Set(["charmed", "confused", "dazed", "fear", "grabbed", "hampered", "hindered", "helpless", "shocked", "stuck", "stunned", "vulnerable", "weakened", "unconscious"]);
const SAVE_ENDS = new Set(["EasySaveEnds", "NormalSaveEnds", "HardSaveEnds"]);
const LASTING = new Set(["Infinite", "EndOfArc"]);
const gmIds = () => game.users.filter(u => u.isGM).map(u => u.id);
const hp = actor => Number(actor?.system?.attributes?.hp?.value) || 0;
const has = (actor, id) => !!actor?.statuses?.has?.(id);
let active = null;

export function arcState() {
  return { arc: 1, battles: 0, ...(game.settings.get(MODULE_ID, ARC_KEY) ?? {}) };
}
async function setArc(state) {
  await game.settings.set(MODULE_ID, ARC_KEY, state);
  refreshChatControls();
}
const perArc = () => Math.max(1, Number(active?.get("battlesPerArc")) || 4);

/** Is this effect one the end of a battle takes off a PC? */
export function isHarmful(effect) {
  const f = effect.flags ?? {};
  if (f[MODULE_ID]?.amAssist || f[MODULE_ID]?.amSpirit) return false;
  const duration = f.archmage?.duration ?? "Unknown";
  if (LASTING.has(duration)) return false;
  if ([...(effect.statuses ?? [])].some(s => HARMFUL.has(s))) return true;
  if ((Number(f.archmage?.ongoingDamage) || 0) > 0) return true;
  if (SAVE_ENDS.has(duration)) return true;
  return (effect.changes ?? []).some(c => Number(c.value) < 0);
}

/** The PCs of an encounter (one each). */
function pcsOf(combat) {
  const seen = new Map();
  for (const c of combat?.combatants ?? []) if (c.actor?.type === "character") seen.set(c.actor.uuid, c.actor);
  return [...seen.values()];
}

/** The party for a full heal-up: player characters owned by a player. */
function party() {
  return (game.actors ?? []).filter(a => a.type === "character" && a.hasPlayerOwner);
}

/* -------------------------------------------- */
/*  End of battle                               */
/* -------------------------------------------- */

async function endPC(actor, lines) {
  if (has(actor, "dead")) return;
  if (active.get("dying") && hp(actor) <= 0 && typeof actor.rollRecovery === "function") {
    await actor.rollRecovery({ createMessage: true });
    lines.push({ cls: "lucd20-am-ok", text: L("Dying", { name: actor.name }) });
  }
  if (!active.get("effects")) return;
  const gone = actor.effects.filter(e => isHarmful(e));
  // The system's own end-of-battle step deletes timed effects at the same moment: only what is still there.
  const ids = gone.map(e => e.id).filter(id => actor.effects.get?.(id) ?? actor.effects.find(e => e.id === id));
  if (!ids.length) return;
  try {
    await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  } catch (err) {
    const left = ids.filter(id => actor.effects.get?.(id));
    if (left.length) await actor.deleteEmbeddedDocuments("ActiveEffect", left);
  }
  lines.push({ text: L("Ended", { name: actor.name, effects: gone.map(e => e.name).join(", ") }) });
}

function cardHTML(data) {
  const state = data.state ?? arcState(); // as it was when this battle was counted
  const lines = [...data.lines];
  if (active.get("counter")) {
    lines.push({ cls: "lucd20-am-dmg", text: data.counted ? L(data.counted > 1 ? "CountedTwice" : "Counted", { n: state.battles, of: perArc(), arc: state.arc }) : L("NotCounted", { n: state.battles, of: perArc() }) });
    if (state.battles >= perArc()) lines.push({ cls: "lucd20-am-ok", text: L("ArcEarned") });
  }
  const buttons = [];
  if (active.get("counter")) {
    for (const [n, key] of [[0, "CountNone"], [1, "CountOnce"], [2, "CountTwice"]]) {
      buttons.push(`<button type="button" data-lucd20-battle="count" data-n="${n}" class="${data.counted === n ? "active" : ""}">${esc(L(key))}</button>`);
    }
  }
  if (data.pcs.length) buttons.push(`<button type="button" data-lucd20-battle="rest" ${data.rested ? "disabled" : ""}><i class="fa-solid fa-mug-hot"></i> ${esc(L(data.rested ? "Rested" : "QuickRest"))}</button>`);
  const title = data.retreat ? L("RetreatTitle") : L("Title");
  return `<div class="lucd20-am-turn lucd20-am-battle"><header>${esc(title)}</header>`
    + `<ul>${lines.map(l => `<li class="${l.cls ?? ""}">${esc(l.text)}</li>`).join("")}</ul>`
    + (buttons.length ? `<div class="lucd20-am-oa-buttons">${buttons.join("")}</div>` : "") + `</div>`;
}

async function onEnd(combat) {
  if (!game.user.isActiveGM || !active) return;
  if (!combat.started && !(combat.round > 0)) return; // an encounter that never began isn't a battle
  const pcs = pcsOf(combat);
  const lines = [];
  const retreat = !!combat.getFlag?.(MODULE_ID, "amRetreat");
  if (retreat) lines.push({ cls: "lucd20-am-fail", text: L("RetreatLine") });
  // Let the system's own deleteCombat work finish first.
  await new Promise(res => setTimeout(res, 300));
  for (const actor of pcs) await endPC(actor, lines).catch(err => error("archmageBattle: end of battle failed.", err));
  const counted = active.get("counter") ? 1 : 0;
  if (counted) { const s = arcState(); await setArc({ ...s, battles: s.battles + 1 }); }
  const data = { lines, pcs: pcs.map(a => a.uuid), counted, rested: false, retreat, state: arcState() };
  await ChatMessage.create({
    speaker: { alias: L("Speaker") },
    content: cardHTML(data),
    whisper: gmIds(),
    flags: { [MODULE_ID]: { [CARD]: data } }
  });
}

async function onCardButton(message, button) {
  const data = message.getFlag(MODULE_ID, CARD);
  if (!data || !game.user.isGM) return;
  if (button.dataset.lucd20Battle === "count") {
    const n = Number(button.dataset.n) || 0;
    if (n === data.counted) return;
    const s = arcState();
    // A full heal-up since: this battle belongs to an arc that is over.
    if (data.state && data.state.arc !== s.arc) return ui.notifications.info(L("OldArc"));
    await setArc({ ...s, battles: Math.max(0, s.battles + n - data.counted) });
    data.counted = n;
    data.state = arcState();
  } else if (button.dataset.lucd20Battle === "rest") {
    if (data.rested) return;
    data.rested = true;
    await message.setFlag(MODULE_ID, CARD, data);
    for (const uuid of data.pcs) {
      const actor = fromUuidSync(uuid);
      if (!actor || has(actor, "dead") || typeof actor.restQuick !== "function") continue;
      await actor.restQuick().catch(err => error("archmageBattle: quick rest failed.", err));
    }
  }
  await message.update({ content: cardHTML(data), [`flags.${MODULE_ID}.${CARD}`]: data });
}

/* -------------------------------------------- */
/*  Retreat, Full Heal-Up                       */
/* -------------------------------------------- */

async function confirm(title, content) {
  const DialogV2 = foundry.applications?.api?.DialogV2;
  if (!DialogV2?.confirm) return true;
  return DialogV2.confirm({ window: { title }, content: `<p>${esc(content)}</p>`, rejectClose: false });
}

async function retreat() {
  const combat = game.combat;
  if (!combat || !game.user.isGM) return;
  if (!(await confirm(L("RetreatTitle"), L("RetreatAsk")))) return;
  await combat.setFlag(MODULE_ID, "amRetreat", true);
  await combat.delete();
}

/** The icon dice for the new arc, by the system's own roller; a note when a hero got no 5 or 6. */
async function iconDice(actor) {
  const icons = actor.system?.icons ?? {};
  const keys = Object.keys(icons).filter(k => icons[k]?.isActive?.value && Number(icons[k]?.bonus?.value) > 0);
  const sheet = actor.sheet;
  if (!keys.length || typeof sheet?.rollAndDisplayIconDice !== "function") return null;
  await sheet.rollAndDisplayIconDice(keys);
  const after = actor.system?.icons ?? {};
  const hits = keys.reduce((n, k) => n + (after[k]?.results ?? []).filter(x => x >= 5).length, 0);
  return hits === 0;
}

export async function fullHealUp({ ask = true } = {}) {
  if (!game.user.isGM || !active) return;
  const s = arcState();
  if (ask && !(await confirm(L("HealUpTitle"), L("HealUpAsk", { n: s.battles, of: perArc(), arc: s.arc })))) return;
  const lines = [];
  const consolation = [];
  for (const actor of party()) {
    if (has(actor, "dead")) { lines.push({ cls: "lucd20-am-fail", text: L("HealUpDead", { name: actor.name }) }); continue; }
    if (typeof actor.restFull === "function") await actor.restFull().catch(err => error("archmageBattle: heal-up failed.", err));
    if (active.get("iconDice")) {
      const none = await iconDice(actor).catch(err => { error("archmageBattle: icon dice failed.", err); return null; });
      if (none) consolation.push(actor.name);
    }
  }
  await setArc({ arc: s.arc + 1, battles: 0 });
  lines.unshift({ cls: "lucd20-am-ok", text: L("HealUpLine", { arc: s.arc + 1 }) });
  if (consolation.length) lines.push({ cls: "lucd20-am-dmg", text: L("Consolation", { names: consolation.join(", ") }) });
  await ChatMessage.create({
    speaker: { alias: L("Speaker") },
    content: `<div class="lucd20-am-turn"><header>${esc(L("HealUpTitle"))}</header><ul>${lines.map(l => `<li class="${l.cls ?? ""}">${esc(l.text)}</li>`).join("")}</ul></div>`,
    whisper: gmIds(),
    flags: { [MODULE_ID]: { archmageHealUp: true } }
  });
}

defineFeature({
  id: "archmageBattle",
  category: "archmage",
  systems: ["archmage"],
  scope: "world",
  gmOnly: true,
  defaultEnabled: true,
  settings: {
    effects: { kind: "boolean", default: true },
    dying: { kind: "boolean", default: true },
    counter: { kind: "boolean", default: true },
    battlesPerArc: { kind: "number", default: 4 },
    iconDice: { kind: "boolean", default: true }
  },

  init() {
    game.settings.register(MODULE_ID, ARC_KEY, { scope: "world", config: false, type: Object, default: { arc: 1, battles: 0 } });
  },

  enable(feature) {
    active = feature;
    feature.on("deleteCombat", combat => { onEnd(combat).catch(err => error("archmageBattle failed.", err)); });
    for (const hook of ["createCombat", "updateCombat", "deleteCombat"]) feature.on(hook, () => refreshChatControls());
    feature.on("renderChatMessageHTML", (message, html) => {
      if (!message.getFlag?.(MODULE_ID, CARD)) return;
      const root = html instanceof HTMLElement ? html : html?.[0];
      for (const button of root?.querySelectorAll?.("[data-lucd20-battle]") ?? []) {
        if (!game.user.isGM) { button.remove(); continue; }
        button.addEventListener("click", event => {
          event.preventDefault();
          onCardButton(message, button).catch(err => error("archmageBattle: card failed.", err));
        });
      }
    });
    feature.onCleanup(addChatControl({
      id: "archmageRetreat", icon: "fa-solid fa-person-running", tooltip: L("RetreatControl"), order: 63,
      visible: () => game.user.isGM && !!game.combat?.started, onClick: () => retreat()
    }));
    feature.onCleanup(addChatControl({
      id: "archmageHealUp", icon: "fa-solid fa-campground", tooltip: L("HealUpControl"), order: 64,
      visible: () => game.user.isGM && !game.combat?.started, onClick: () => fullHealUp()
    }));
    feature.onCleanup(() => { active = null; });
  }
});

export const _test = { onEnd, onCardButton, retreat, fullHealUp, isHarmful, arcState };
