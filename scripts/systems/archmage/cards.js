import { MODULE_ID, error, localize } from "../../core/constants.js";
import { defineFeature, getFeature } from "../../core/registry.js";
import { executeAsGM } from "../../core/socket.js";
import { is2e, HELD_SELECTOR, rowLabel, triggerFires, nameShown, redrawCards } from "./card.js";
import { isMook } from "./mooks.js";
import { resolveAttack, appliedTargets, amountFor, undoTarget, FLAG_CARD, FLAG_DONE } from "./apply.js";

/**
 * 13th Age: Chat Cards (PLAN §33.16, mockups docs/mockups/13a-chat-attack.html and 13a-chat-other.html).
 *
 * 1. The look. At render time (`renderChatMessageHTML`) the chat message itself becomes the card: one header
 *    (speaker portrait, name, time; then the power or card title, its usage and the escalation die) on a band in
 *    the usage colour, Foundry's message header and the system's card title hidden. Power text stays the
 *    system's own rows, field by field, with one label per field; text past two lines fades and a click opens it.
 *    Nothing stored is changed for the look: switched off, a re-render gives the system's card back.
 * 2. Attack first, damage second (option `damageStep`). `ItemArchmage#_rollRender` is wrapped: before the card
 *    is rendered, dice formulas in the Hit / Miss / Crit / trigger fields become `span.lucd20-dmg[data-formula]`
 *    (resolved with the roll-time roll data, so `@ed` and the attacker's numbers are fixed then), so only the
 *    attack is rolled. "N ongoing X damage" clauses and flat values are left for the system. "Roll damage"
 *    (GM and the message's author) rolls each held formula once and writes the inline rolls into the same
 *    message; the rest of each field stays as it was.
 * 3. One row per target under the text: the d20, the token, the total against the defense (the defense GM-only)
 *    and HIT / MISS / CRIT / FUMBLE; once the damage is known, the effects that apply to that target as tick
 *    boxes and one control, Apply N | ½ | ×2 | Heal (Apply Attack Results does the writes, apply.js), with the
 *    GM's HP preview. Applied, the row collapses to one line; the GM has Undo.
 * Hidden tokens are left out of players' cards; names players may not see read "Unknown creature"; NPC HP,
 * defenses and resistance notes are only drawn for the GM.
 */

const L = (key, data) => localize(`LUCD20.Archmage.Cards.${key}`, data);
const esc = v => Handlebars.escapeExpression(String(v ?? ""));
const sysL = (key, fallback) => (game.i18n.has(key) ? game.i18n.localize(key) : fallback);

/** The system's power fields, in its order (module/item/power-fields.mjs), plus the card's extra rows. */
const POWER_KEYS = ["trigger", "sustainOn", "target", "always", "attack", "hit", "hitEven", "hitOdd", "crit", "miss", "missEven",
  "missOdd", "resources", "castBroadEffect", "castPower", "sustainedEffect", "finalVerse", "special", "effect",
  "spellLevel2", "spellLevel3", "spellLevel4", "spellLevel5", "spellLevel6", "spellLevel7", "spellLevel8", "spellLevel9",
  "spellLevel10", "spellLevel11", "spellChain", "breathWeapon", "recharge", "critMod"];
/** Fields whose dice formulas wait for "Roll damage". Monster actions use hit, hit1..hit5 and miss. */
const DAMAGE_FIELDS = ["always", "hit", "hitEven", "hitOdd", "crit", "miss", "missEven", "missOdd",
  "hit1", "hit2", "hit3", "hit4", "hit5",
  "spellLevel2", "spellLevel3", "spellLevel4", "spellLevel5", "spellLevel6", "spellLevel7", "spellLevel8", "spellLevel9",
  "spellLevel10", "spellLevel11"];
const TIERS = ["adventurer", "champion", "epic", "iconic"];
const USAGE_BAND = { "at-will": "atwill", "once-per-battle": "battle", daily: "arc", "daily-desperate": "arc", recharge: "recharge",
  "recharge-desperate": "recharge", cyclic: "atwill", other: "other" };
const SAVE_ENDS = { EasySaveEnds: 6, NormalSaveEnds: 11, SaveEnds: 11, HardSaveEnds: 16 };

/* -------------------------------------------- */
/*  Damage step: hold formulas back, roll them   */
/* -------------------------------------------- */

/** "[[1d6]] ongoing fire damage" / "[[5]] fire ongoing damage": left to the system's effect links. */
function ongoingAfter(text) {
  const ongoing = sysL("ARCHMAGE.ongoing", "ongoing").toLowerCase();
  const t = text.toLowerCase().trimStart();
  return t.startsWith(ongoing) || new RegExp(`^[a-z]+(?:\\s[a-z]+)?\\s+${ongoing}\\b`).test(t);
}

/** Replace the dice formulas of one field's text; flat values stay inline rolls. */
export function holdText(text, rollData, held = []) {
  return String(text).replace(/\[\[(?!\/)(.+?)\]\]/g, (whole, expr, offset, str) => {
    if (ongoingAfter(str.slice(offset + whole.length))) return whole;
    let roll;
    try {
      roll = new Roll(expr, rollData ?? {});
    } catch {
      return whole;
    }
    if (roll.isDeterministic !== false) return whole;
    const formula = roll.formula;
    held.push(formula);
    return `<span class="lucd20-dmg" data-formula="${esc(formula)}">${esc(formula)}</span>`;
  });
}

async function wrapRender(feature, original, ...args) {
  const [, , itemToRender, rollData] = args;
  const held = [];
  if (feature.get("damageStep") && itemToRender?.system) {
    for (const key of DAMAGE_FIELDS) {
      const field = itemToRender.system[key];
      if (typeof field?.value === "string" && field.value.includes("[[")) field.value = holdText(field.value, rollData, held);
    }
  }
  const chatData = await original(...args);
  if (chatData && typeof chatData === "object") {
    chatData.flags ??= {};
    chatData.flags[MODULE_ID] = { ...(chatData.flags[MODULE_ID] ?? {}),
      [FLAG_CARD]: { ed: Number(rollData?.ed ?? 0) || 0, held: held.length, rolled: false } };
  }
  return chatData;
}

/** May this user roll the damage / use the apply control? The GM and the message's author. */
const mayControl = message => game.user.isGM || !!message.isAuthor;

/** The stored card as elements, and the formulas still held back in it. */
function heldIn(message) {
  const root = document.createElement("div");
  root.innerHTML = message.content;
  return { root, spans: [...root.querySelectorAll(HELD_SELECTOR)] };
}

/** Roll every held formula once (shared by all targets) and write the rolls into the same message. */
export async function rollDamage(message) {
  if (!mayControl(message)) return;
  const { spans } = heldIn(message);
  if (!spans.length) return;
  const rolls = [];
  const anchors = [];
  for (const span of spans) {
    const roll = await new Roll(span.dataset.formula).evaluate();
    rolls.push(roll);
    const anchor = await roll.toAnchor();
    anchor.classList.add("lucd20-dmg-roll");
    anchors.push(anchor);
  }
  const dice3d = game.modules.get("dice-so-nice")?.active ? game.dice3d : null;
  if (dice3d?.showForRoll) {
    const whisper = message.whisper?.length ? [...message.whisper] : null;
    await Promise.all(rolls.map(r => dice3d.showForRoll(r, game.user, true, whisper, !!message.blind).catch(() => null)));
  }
  // The card as it is now: the GM or the player may have rolled it meanwhile (their roll stays), or retargeted it.
  const now = heldIn(message);
  if (now.spans.length !== anchors.length) return;
  now.spans.forEach((span, i) => span.replaceWith(anchors[i]));
  await message.update({ content: now.root.innerHTML, [`flags.${MODULE_ID}.${FLAG_CARD}.rolled`]: true });
}

/* -------------------------------------------- */
/*  Small readers                                */
/* -------------------------------------------- */

function rollJSON(a) {
  const raw = a?.dataset?.roll;
  if (!raw) return null;
  for (const decode of [unescape, decodeURIComponent, s => s]) {
    try {
      return JSON.parse(decode(raw));
    } catch {
      /* next */
    }
  }
  return null;
}

/** The kept d20 of a roll's JSON, or null. */
function naturalOf(json) {
  for (const term of json?.terms ?? []) {
    if (term.faces !== 20) continue;
    const kept = (term.results ?? []).filter(r => r.active !== false && !r.discarded);
    if (kept.length) return Math.max(...kept.map(r => r.result));
  }
  return null;
}

/** "d20 + 12" for an attack roll: the d20 part and everything else added up. */
function attackFormula(json) {
  const die = (json?.terms ?? []).find(t => t.faces === 20);
  const natural = naturalOf(json);
  if (!die || natural === null) return json?.formula ?? "";
  const dice = `${die.number > 1 ? die.number : ""}d20${(die.modifiers ?? []).join("")}`;
  const bonus = (Number(json.total) || 0) - natural;
  return bonus ? `${dice} ${bonus > 0 ? "+" : "−"} ${Math.abs(bonus)}` : dice;
}

/** Field key for a row label the system wrote ("Even Hit" → hitEven); null for free-text labels. */
function keyForLabel(label) {
  const l = label.toLowerCase();
  for (const key of POWER_KEYS) {
    if (sysL(`ARCHMAGE.CHAT.${key}`, key).toLowerCase() === l) return key;
  }
  return null;
}

/** The name players may see on a target, or null (Foundry's token name display, as PF2e's playersCanSeeName). */
export function visibleName(token, actor) {
  if (game.user.isGM || actor?.isOwner) return token?.name ?? actor?.name ?? "";
  return token && nameShown(token, actor) ? token.name : null;
}
const nameHidden = (token, actor) => !actor?.hasPlayerOwner && (!!token?.hidden || !nameShown(token, actor));

function durationLabel(ends) {
  if (!ends || ["Unknown", "Infinite", "undefined"].includes(ends)) return "";
  const key = `LUCD20.Archmage.Cards.Ends.${ends}`;
  if (game.i18n.has(key)) return game.i18n.localize(key);
  return sysL(`ARCHMAGE.DURATION.${ends}Full`, sysL(`ARCHMAGE.DURATION.${ends}`, "")).toLowerCase();
}

/** A tick box's label for one of the system's effect links: the condition (or ongoing damage) · its duration. */
export function effectLabel(link) {
  const d = link.data ?? {};
  let name = d.name;
  let ends = d.ends;
  if (link.type === "condition") {
    const status = CONFIG.statusEffects?.find(s => s.id === d.id);
    if (status) name = game.i18n.localize(status.name ?? status.label ?? d.id);
  } else if (link.type === "ongoing-damage") {
    name = L("Ongoing", { value: d.value ?? "", type: String(d.damageType ?? "").trim() }).replace(/\s+/g, " ").trim();
  } else {
    const source = d.uuid ? fromUuidSync(d.uuid) : null;
    name = source?.name ?? d.name;
    ends = ends ?? source?.flags?.archmage?.duration;
  }
  name = String(name ?? "").trim();
  return { name: name.charAt(0).toUpperCase() + name.slice(1), ends: durationLabel(ends) };
}

function portraitOf(message) {
  const sp = message.speaker ?? {};
  const token = sp.scene && sp.token ? game.scenes?.get(sp.scene)?.tokens?.get(sp.token) : null;
  return token?.texture?.src ?? game.actors?.get(sp.actor)?.img ?? message.author?.avatar ?? "icons/svg/mystery-man.svg";
}

/** The system's Staggered mark, or half HP while it is on its way; a mook only by the mark (its mob is staggered, not it). */
const isStaggered = actor => {
  if (actor?.statuses?.has?.("staggered")) return true;
  if (isMook(actor)) return false;
  const hp = actor?.system?.attributes?.hp;
  const v = Number(hp?.value), max = Number(hp?.max);
  return Number.isFinite(v) && max > 0 && v > 0 && v <= max / 2;
};

/* -------------------------------------------- */
/*  The header                                   */
/* -------------------------------------------- */

function buildHeader(message, li, { title, titleExtra = null, right = "", ed = null }) {
  const head = document.createElement("header");
  head.className = "l13a-mh";
  const fh = li.querySelector(":scope > .message-header");
  const alias = message.alias ?? fh?.querySelector(".message-sender")?.textContent?.trim() ?? "";
  const gmOnly = message.whisper?.length && message.whisper.every(id => game.users.get(id)?.isGM);
  head.innerHTML = `<img class="l13a-pt" src="${esc(portraitOf(message))}" alt="">
    <div class="l13a-who"><span class="l13a-sp">${esc(alias)}</span>${message.whisper?.length ? `<em>${esc(L(gmOnly ? "GMOnly" : "Whisper"))}</em>` : ""}</div>
    <div class="l13a-pw"><span class="l13a-nm">${esc(title)}</span>${right ? `<span class="l13a-us">${esc(right)}</span>` : ""}${
      ed ? `<span class="l13a-ed" data-tooltip="${esc(L("Escalation"))}">${esc(ed)}</span>` : ""}</div>`;
  if (titleExtra) head.querySelector(".l13a-nm").append(" ", titleExtra);
  const meta = fh?.querySelector(".message-metadata");
  if (meta) head.querySelector(".l13a-who").append(meta);
  li.prepend(head);
  return head;
}

function usageOf(h3) {
  const cls = [...(h3?.classList ?? [])].find(c => c.startsWith("ability-usage--"));
  return cls ? cls.slice("ability-usage--".length) : "";
}

function usageLabel(usage, item) {
  if (!usage) return "";
  if (usage === "recharge" || usage === "recharge-desperate") {
    const n = Number(item?.system?.recharge?.value) || 16;
    return L("Usage.recharge", { n });
  }
  const key = `LUCD20.Archmage.Cards.Usage.${usage}${(usage === "daily" || usage === "daily-desperate") && is2e() ? "2e" : ""}`;
  if (game.i18n.has(key)) return game.i18n.localize(key);
  const sys = CONFIG.ARCHMAGE?.powerUsages?.[usage];
  return sys ? game.i18n.localize(sys) : "";
}

/* -------------------------------------------- */
/*  Power / action / trait cards                 */
/* -------------------------------------------- */

/** Wrap a row's content (after its label) in the element that clips at two lines. */
function wrapText(row, { from = null, include = false } = {}) {
  const dd = document.createElement("div");
  dd.className = "l13a-dd";
  const nodes = [...row.childNodes];
  const start = from ? nodes.indexOf(from) + (include ? 0 : 1) : 0;
  for (const n of nodes.slice(start)) dd.append(n);
  row.append(dd);
  return dd;
}

function decoratePower(feature, message, li, card) {
  const h3 = card.querySelector(".card-header h3");
  const usage = usageOf(h3);
  const flags = message.flags?.archmage ?? {};
  const item = flags.item ? fromUuidSync(flags.item) : null;
  const modified = h3?.querySelector(".power-modified");
  const title = [...(h3?.childNodes ?? [])].filter(n => n !== modified).map(n => n.textContent).join("").trim()
    || item?.name || message.flavor || "";
  const ed = message.getFlag?.(MODULE_ID, FLAG_CARD)?.ed ?? null;
  li.classList.add(`l13a-u-${USAGE_BAND[usage] ?? "other"}`);
  buildHeader(message, li, { title, titleExtra: modified, right: usageLabel(usage, item), ed });

  const box = card.querySelector(".card-content > .card-row") ?? card.querySelector(".card-content");
  if (!box) return;
  box.classList.add("l13a-pl");

  // Each stored field: our label, the system's text as it is (target names it appended removed: they are in
  // the target rows; for players they could name hidden tokens).
  const rows = [];
  for (const row of box.querySelectorAll(".card-prop")) {
    // The system's flexible-attack list (fighters) keeps its own rows and links.
    if (row.closest(".flexible-attacks")) continue;
    for (const span of row.querySelectorAll(".dc-target")) span.remove();
    const strong = row.querySelector(":scope > strong");
    const inEffects = row.parentElement !== box && row.parentElement?.classList.contains("card-row");
    if (!strong) {
      row.classList.add("l13a-f", "l13a-blk");
      wrapText(row);
      continue;
    }
    const sysLabel = strong.textContent.replace(/:\s*$/, "").trim();
    const key = keyForLabel(sysLabel);
    const label = key && game.i18n.has(`LUCD20.Archmage.Cards.Field.${key}`) ? L(`Field.${key}`) : sysLabel;
    row.dataset.f = key ?? "";
    row.dataset.l13aLabel = sysLabel.toLowerCase();
    strong.textContent = label;
    strong.classList.add("l13a-dt");
    if (key === "target" && flags.targets?.length) {
      // The system appends " (Orc, Goblin)" to the Target row: the target rows show them (and players must
      // not read hidden tokens' names there).
      cutTargetNames(message, row);
    }
    // A label that is not one of the stored fields ("1d6 Improved Sneak Attack Damage") runs in, full width:
    // in the label column it would squeeze every row's text.
    if (inEffects || !key || row.classList.contains("l13a-blk")) {
      row.classList.add("l13a-f", "l13a-blk");
      if (!inEffects && !key) row.classList.add("l13a-run");
      if (row.parentElement !== box) row.parentElement.classList.add("l13a-grp");
      wrapText(row, { from: strong, include: true });
    } else {
      row.classList.add("l13a-f");
      wrapText(row, { from: strong });
    }
    rows.push({ row, key, label: sysLabel.toLowerCase() });
  }
  for (const em of box.querySelectorAll(":scope > em, :scope > .card-row > em")) em.classList.add("l13a-range");
  for (const feat of box.querySelectorAll(".tag--feat")) {
    feat.classList.add("l13a-ft");
    const tier = TIERS.find(t => feat.classList.contains(`tag--${t}`));
    if (tier) feat.classList.add(`l13a-ft-${tier}`);
    const strong = feat.querySelector(":scope > strong");
    if (strong && tier && game.i18n.has(`LUCD20.Archmage.Cards.Feat.${tier}`)) strong.textContent = L(`Feat.${tier}`);
    wrapText(feat);
  }
  // Damage rolls: the total, and the formula beside it (no single dice: Foundry shows them on a click).
  for (const a of box.querySelectorAll(".l13a-dd a.inline-result")) {
    const json = rollJSON(a);
    if (!json || naturalOf(json) !== null) continue;
    if (!/d\d/i.test(json.formula ?? "")) {
      a.classList.add("l13a-flat");
      continue;
    }
    a.classList.add("l13a-n");
    {
      const dice = document.createElement("span");
      dice.className = "l13a-dice";
      dice.textContent = json.formula;
      a.closest(".l13a-dd").prepend(dice);
    }
  }
  for (const span of box.querySelectorAll(HELD_SELECTOR)) span.classList.add("l13a-fm");

  // Targets.
  const applyFeature = getFeature("archmageApply");
  const resolved = flags.targets?.length ? resolveAttack(message, applyFeature?.active
    ? { vulnerability: applyFeature.get("vulnerability"), resistance: applyFeature.get("resistance") } : {}) : null;
  const results = resolved?.results ?? [];
  const attackRow = rows.find(r => r.key === "attack")?.row;
  const acts = document.createElement("div");
  acts.className = "l13a-acts";

  if (attackRow && results.length) {
    const anchors = prepareAttackRow(attackRow);
    const noTrigger = !!message.getFlag?.(MODULE_ID, "noTrigger");
    // Trigger rows, lit per roll (the system lights them for the card as a whole).
    for (const { row, key, label } of rows) {
      if (["attack", "hit", "miss", "target", "always"].includes(key)
        || (row.classList.contains("l13a-blk") && !row.classList.contains("l13a-run"))) continue;
      if (!/natural|even|odd|crit|hit|miss|escalation/.test(label)) continue;
      const trigger = { label, active: row.classList.contains("trigger-active") };
      // Only rolls the row does something for; players don't see it lit for a hidden target's roll.
      const fired = noTrigger ? [] : results.filter(r => ["hit", "miss", "crit"].includes(r.outcome)
        && (game.user.isGM || !fromUuidSync(r.tokenUuid)?.hidden)
        && triggerFires(trigger, r.natural, r.outcome === "crit" ? "crit" : r.outcome));
      row.classList.remove("trigger-active", "trigger-inactive", "trigger-unknown", "trigger-miss");
      if (!fired.length) continue;
      row.classList.add("l13a-lit");
      if (results.length > 1) {
        const names = fired.map(r => {
          const token = fromUuidSync(r.tokenUuid);
          if (!game.user.isGM && token?.hidden) return null;
          return visibleName(token, token?.actor) ?? L("Unknown");
        }).filter(Boolean);
        if (names.length) {
          const who = document.createElement("b");
          who.className = "l13a-whom";
          who.textContent = [...new Set(names)].join(", ");
          row.querySelector(".l13a-dd")?.prepend(who);
        }
      }
    }
    buildTargets(feature, applyFeature, message, attackRow, anchors, resolved, acts);
  } else {
    for (const row of box.querySelectorAll(".trigger-active")) row.classList.add("l13a-lit");
    // No targets: each attack roll still gets its row (d20, total, "vs AC"), with no token and no verdict.
    if (attackRow && !flags.targets?.length) buildUntargeted(attackRow, prepareAttackRow(attackRow));
  }
  if (attackRow) addRetarget(message, rows, attackRow);

  // Roll damage: something still held back that a target needs (or no targets at all).
  const held = box.querySelectorAll(HELD_SELECTOR).length;
  // (a formula held in a row that no roll decides, "Always" for one, counts unless all fumbled).
  const loose = rows.some(({ row, key, label }) => !/^(?:hit|miss|crit|spellLevel)/.test(key ?? "")
    && !/natural|even|odd|crit|hit|miss|escalation/.test(label) && row.querySelector(HELD_SELECTOR));
  const live = results.filter(r => ["hit", "miss", "crit"].includes(r.outcome));
  const needs = results.length ? live.some(r => r.pending || loose) : held > 0;
  if (held && needs && mayControl(message)) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "l13a-btn";
    button.dataset.l13aAct = "roll";
    button.textContent = L("RollDamage");
    button.addEventListener("click", async event => {
      event.preventDefault();
      event.stopPropagation();
      button.disabled = true;
      await rollDamage(message).catch(err => {
        error("archmageCards: damage roll failed.", err);
        button.disabled = false;
      });
    });
    acts.prepend(button);
  }
  if (acts.childElementCount) box.append(acts);

  // Click on the text opens every field; another click closes it (per viewer, not stored).
  box.addEventListener("click", event => {
    if (event.target.closest("a, button, input, label, .l13a-t, .l13a-acts")) return;
    box.classList.toggle("l13a-open");
  });
  measureLater(li);
}

/** The Attack row: the system's "natural rolls" line out, the formula before the first roll; its d20 rolls. */
function prepareAttackRow(attackRow) {
  attackRow.classList.add("l13a-atk");
  const dd = attackRow.querySelector(".l13a-dd");
  if (!dd) return [];
  for (const s of dd.querySelectorAll(".natural-rolls")) s.remove();
  const anchors = [...dd.querySelectorAll("a.inline-result")].filter(a => naturalOf(rollJSON(a)) !== null);
  if (anchors.length) {
    const fm = document.createElement("span");
    fm.className = "l13a-afm";
    fm.textContent = attackFormula(rollJSON(anchors[0]));
    anchors[0].before(fm);
    // The separators between the rolls ("26, 17 vs. PD").
    for (let n = anchors[0].nextSibling; n && n !== anchors.at(-1); n = n.nextSibling) {
      if (n.nodeType === Node.TEXT_NODE && /^[\s,]*$/.test(n.textContent)) n.textContent = "";
    }
  }
  return anchors;
}

/** The defense the Attack row names ("vs. PD"), as the system labels it; AC when none is named. */
function defenseLabelOf(attackRow) {
  const text = (attackRow.textContent ?? "").toUpperCase();
  for (const k of ["ac", "pd", "md"]) {
    const label = sysL(`ARCHMAGE.${k}.key`, k.toUpperCase());
    if (new RegExp(`\\b${label.toUpperCase()}\\b`).test(text)) return label;
  }
  return sysL("ARCHMAGE.ac.key", "AC");
}

/** An attack rolled with no targets: one row per roll, as a target's row without the token and the verdict. */
function buildUntargeted(attackRow, anchors) {
  const def = defenseLabelOf(attackRow);
  for (const [index, anchor] of anchors.entries()) {
    const natural = naturalOf(rollJSON(anchor));
    const d20 = anchor.classList.contains("dc-crit") ? "crit" : anchor.classList.contains("dc-fail") ? "fumble" : "";
    const block = document.createElement("div");
    block.className = "l13a-t l13a-o-none";
    block.dataset.index = index;
    block.innerHTML = `<div class="l13a-tr l13a-tr-solo"><span class="l13a-d20 ${d20}"><b>${esc(natural)}</b></span>
      <span class="l13a-vs"><span class="l13a-tot"></span> ${esc(L("Vs", { def }))}</span></div>`;
    block.querySelector(".l13a-tot").append(anchor);
    attackRow.append(block);
  }
}

/** "Retarget" (GM and the author, until a target has been applied): this card's targets become your targets. */
function addRetarget(message, rows, attackRow) {
  if (!mayControl(message)) return;
  if (message.getFlag?.(MODULE_ID, FLAG_DONE) || Object.values(appliedTargets(message)).some(Boolean)) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "l13a-rt";
  button.dataset.tooltip = L("RetargetHint");
  button.setAttribute("aria-label", L("Retarget"));
  button.innerHTML = `<i class="fa-solid fa-crosshairs"></i>`;
  button.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    retarget(message, button);
  });
  const host = rows.find(r => r.key === "target")?.row ?? attackRow;
  host.querySelector(".l13a-dd")?.prepend(button);
}

/** Where the text's last "(…)" group starts, brackets inside it included ("(Goblin (1), Orc)"); -1 when none. */
function lastGroup(text) {
  const end = text.trimEnd().length - 1;
  if (text[end] !== ")") return -1;
  for (let i = end, depth = 0; i >= 0; i--) {
    if (text[i] === ")") depth++;
    else if (text[i] === "(" && --depth === 0) return i;
  }
  return -1;
}

/**
 * Take the target names the system wrote after the Target row's own text ("One enemy (Goblin (1), Orc)") out of a
 * row. It never looks for the names (a token may have been renamed or deleted since): whatever follows the power's
 * stored target text goes; when that can't be compared, the last bracket group goes. True when something was cut.
 */
function cutTargetNames(message, row) {
  if (message.getFlag?.(MODULE_ID, "amNamesCut")) return false; // Retarget took them out of the stored card
  const last = row.lastChild;
  if (last?.nodeType !== Node.TEXT_NODE) return false;
  const flat = v => String(v ?? "").replace(/\s+/g, " ").trim();
  const nodes = [...row.childNodes].filter(n => n.nodeName !== "STRONG");
  const before = nodes.slice(0, -1).map(n => n.textContent).join("");
  const itemUuid = message.flags?.archmage?.item;
  const item = itemUuid ? fromUuidSync(itemUuid) : null;
  const holder = document.createElement("div");
  holder.innerHTML = String(item?.system?.target?.value ?? "");
  const stored = flat(holder.textContent);
  const text = last.textContent;
  let cut = -1;
  if (stored) {
    if (flat(before + text) === stored) return false; // nothing was added
    for (let i = 0; i <= text.length && cut < 0; i++) {
      if (flat(before + text.slice(0, i)) === stored && /^\s*\(/.test(text.slice(i))) cut = i;
    }
  }
  if (cut < 0) cut = lastGroup(text);
  if (cut < 0) return false;
  last.textContent = text.slice(0, cut).trimEnd();
  return true;
}

/** Store the user's current targets on the message; the card is drawn again with their rows. */
export async function retarget(message, button = null) {
  const tokens = [...(game.user.targets ?? [])].map(t => t.document ?? t).filter(Boolean);
  if (!tokens.length) {
    ui.notifications.warn(L("RetargetNone"));
    return false;
  }
  // The card's d20 rolls go to the targets in order (card.js readAttackCard); a target past the last roll has none.
  const root = document.createElement("div");
  root.innerHTML = message.content ?? "";
  const attackLabel = sysL("ARCHMAGE.CHAT.attack", "Attack").toLowerCase();
  const attackRow = [...root.querySelectorAll(".card-prop")].find(r => rowLabel(r) === attackLabel);
  const rolls = attackRow ? [...attackRow.querySelectorAll("a.inline-result")].filter(a => naturalOf(rollJSON(a)) !== null).length : 0;
  if (rolls && tokens.length > rolls) ui.notifications.info(L("RetargetFewerRolls", { n: rolls }));
  else if (tokens.length < rolls) ui.notifications.info(L("RetargetMoreRolls", { n: rolls, targets: tokens.length }));
  // The system wrote the old targets' names after the Target row's text ("One enemy (Orc)"): out with them.
  const update = { "flags.archmage.targets": tokens.map(t => t.uuid) };
  const targetLabel = sysL("ARCHMAGE.CHAT.target", "Target").toLowerCase();
  const targetRow = [...root.querySelectorAll(".card-prop")].find(r => rowLabel(r) === targetLabel);
  if (targetRow && cutTargetNames(message, targetRow)) update.content = root.innerHTML;
  update[`flags.${MODULE_ID}.amNamesCut`] = true;
  if (button) button.disabled = true;
  try {
    await message.update(update);
    return true;
  } catch (err) {
    error("archmageCards: retarget failed.", err);
    ui.notifications.error(err.message);
    if (button) button.disabled = false;
    return false;
  }
}

/** "60 → 28": the HP now and after this damage (temporary HP first). */
const previewHTML = (hp, damage) => `${esc(hp.value)} → <b>${esc((Number(hp.value) || 0) - Math.max(0, damage - (Number(hp.temp) || 0)))}</b>`;

/** An actor's HP changed: the previews on the cards in the log follow. */
function refreshPreviews(actor) {
  const hp = actor?.system?.attributes?.hp;
  if (!hp || !game.user.isGM) return;
  for (const span of document.querySelectorAll(".l13a-hp[data-actor]")) {
    if (span.dataset.actor === actor.uuid) span.innerHTML = previewHTML(hp, Number(span.dataset.damage) || 0);
  }
}

/** One block per attack roll: the roll, then (damage known) the effects and the apply control. */
function buildTargets(feature, applyFeature, message, attackRow, anchors, resolved, acts) {
  const results = resolved.results;
  const done = appliedTargets(message);
  const doneAll = !!message.getFlag?.(MODULE_ID, FLAG_DONE); // applied with the summary card's button (its Undo is there)
  const control = mayControl(message) && !!applyFeature?.active;
  const defKey = resolved.card.defenses?.[0] ?? "ac";
  const defLabel = sysL(`ARCHMAGE.${defKey}.key`, defKey.toUpperCase());
  const quiet = [];
  const open = [];

  for (const r of results) {
    const anchor = anchors[r.index];
    const token = fromUuidSync(r.tokenUuid);
    const actor = token?.actor ?? fromUuidSync(r.actorUuid);
    if (!game.user.isGM && token?.hidden) {
      anchor?.remove();
      continue;
    }
    const name = visibleName(token, actor);
    const showAmount = game.user.isGM || !!actor?.isOwner;
    const block = document.createElement("div");
    block.className = `l13a-t l13a-o-${r.outcome}`;
    block.dataset.index = r.index;
    const d20 = r.outcome === "crit" ? "crit" : r.outcome === "fumble" ? "fumble" : "";
    const badge = ["hit", "miss", "crit", "fumble"].includes(r.outcome) ? `<span class="l13a-bd ${r.outcome}">${esc(L(`Outcome.${r.outcome}`))}</span>` : "<span></span>";
    const img = name === null ? `<span class="l13a-tok l13a-tok-q">?</span>`
      : `<img class="l13a-tok" src="${esc(token?.texture?.src ?? actor?.img ?? "icons/svg/mystery-man.svg")}" alt="">`;
    const eye = game.user.isGM && nameHidden(token, actor) ? ` <i class="fa-solid fa-eye-slash" data-tooltip="${esc(L("HiddenName"))}"></i>` : "";
    block.innerHTML = `<div class="l13a-tr"><span class="l13a-d20 ${d20}"><b>${esc(r.natural)}</b></span>${img}
      <span class="l13a-tn">${esc(name ?? L("Unknown"))}${eye}</span>
      <span class="l13a-vs"><span class="l13a-tot"></span> ${esc(L("Vs", { def: defLabel }))}${game.user.isGM && r.defense !== null ? ` <span class="l13a-gm">${esc(r.defense)}</span>` : ""}</span>${badge}</div>`;
    const tot = block.querySelector(".l13a-tot");
    if (anchor) tot.append(anchor);
    else tot.textContent = r.total;

    const applied = done[r.index];
    const active = r.outcome === "hit" || r.outcome === "crit" || r.outcome === "miss";
    if (applied && applyFeature) {
      block.append(appliedLine(message, r, applied, actor, showAmount));
    } else if (active && doneAll) {
      const line = document.createElement("div");
      line.className = "l13a-rs l13a-sub";
      line.innerHTML = `<i class="fa-solid fa-check"></i><span class="l13a-grow">${esc(L("Applied"))}</span>`;
      block.append(line);
    } else if (active && !r.pending && applyFeature?.active && (r.damage > 0 || r.effects.length)) {
      if (control) {
        if (r.effects.length && applyFeature.get("effects")) {
          r.effects.forEach((link, i) => {
            const { name: fxName, ends } = effectLabel(link);
            if (!fxName) return;
            const fx = document.createElement("label");
            fx.className = "l13a-fx l13a-sub";
            fx.innerHTML = `<input type="checkbox" checked data-fx="${i}"><span>${esc(fxName)}${ends ? ` <span class="l13a-du">· ${esc(ends)}</span>` : ""}</span>`;
            block.append(fx);
          });
        }
        const ap = document.createElement("div");
        ap.className = "l13a-ap l13a-sub";
        const hp = actor?.system?.attributes?.hp;
        const preview = game.user.isGM && hp && r.damage > 0
          ? `<span class="l13a-hp l13a-gm" data-actor="${esc(actor.uuid)}" data-damage="${esc(r.damage)}" data-tooltip="${esc(L("HPPreview"))}">${previewHTML(hp, r.damage)}</span>` : "";
        const amount = r.damage > 0 && showAmount ? ` ${r.damage}` : "";
        ap.innerHTML = `<span class="l13a-seg"><button type="button" class="l13a-b" data-mode="full">${esc(L("Apply"))}${esc(amount)}</button>${
          r.damage > 0 ? `<button type="button" data-mode="half" data-tooltip="${esc(showAmount ? L("ApplyN", { n: amountFor(r, "half") }) : L("Half"))}">½</button>`
            + (r.doubled > r.damage ? `<button type="button" data-mode="double" data-tooltip="${esc(showAmount ? L("ApplyN", { n: amountFor(r, "double") }) : L("Double"))}">×2</button>` : "")
            + `<button type="button" class="l13a-h" data-mode="heal" data-tooltip="${esc(showAmount ? L("HealN", { n: r.damage }) : L("Heal"))}">${esc(L("Heal"))}</button>` : ""}</span>${preview}`;
        ap.addEventListener("click", event => {
          const b = event.target.closest("button[data-mode]");
          if (!b) return;
          event.preventDefault();
          event.stopPropagation();
          sendApply(message, [entryOf(block, r.index, b.dataset.mode)], ap);
        });
        block.append(ap);
        quiet.push(ap);
        open.push(block);
      }
    }
    if (game.user.isGM && r.notes?.length && !applied) {
      const note = document.createElement("div");
      note.className = "l13a-note l13a-sub";
      note.innerHTML = `<span class="l13a-gm">${esc(r.notes.join(" · "))}</span>`;
      block.append(note);
    }
    attackRow.append(block);
  }
  if (open.length > 1) {
    for (const ap of quiet) ap.querySelector(".l13a-seg")?.classList.add("l13a-q");
    const all = document.createElement("button");
    all.type = "button";
    all.className = "l13a-btn";
    all.dataset.l13aAct = "all";
    all.textContent = L("ApplyAll");
    all.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      sendApply(message, open.map(block => entryOf(block, Number(block.dataset.index), "full")), all);
    });
    acts.append(all);
  }
}

function entryOf(block, index, mode) {
  const effects = [...block.querySelectorAll("input[data-fx]")].filter(i => i.checked).map(i => Number(i.dataset.fx));
  return { index, mode, effects };
}

async function sendApply(message, entries, host) {
  const buttons = host.matches("button") ? [host] : [...host.querySelectorAll("button")];
  for (const b of buttons) b.disabled = true;
  try {
    const result = await executeAsGM("archmageApplyTargets", { messageId: message.id, entries });
    if (!result?.ok) ui.notifications.warn(localize(`LUCD20.Archmage.Apply.Reason.${result?.reason ?? "nothing"}`));
  } catch (err) {
    error("archmageCards: apply failed.", err);
    ui.notifications.error(err.message);
  } finally {
    for (const b of buttons) b.disabled = false;
  }
}

/** "✓ −32 · 28 left · staggered · dazed", Undo for the GM. */
function appliedLine(message, r, applied, actor, showAmount) {
  const line = document.createElement("div");
  line.className = "l13a-rs l13a-sub";
  const heal = applied.mode === "heal";
  const parts = [];
  const hp = actor?.system?.attributes?.hp;
  if (game.user.isGM && hp) parts.push(`<span class="l13a-gm">${esc(L("Left", { hp: hp.value }))}</span>`);
  if (isStaggered(actor)) parts.push(`<span class="l13a-stg">${esc(L("Staggered"))}</span>`);
  const fxNames = Array.isArray(applied.fx) ? applied.fx.map(i => r.effects?.[i]).filter(Boolean).map(link => effectLabel(link).name) : (applied.effects ?? []);
  for (const fx of fxNames) parts.push(esc(String(fx).toLowerCase()));
  const amount = showAmount && applied.amount > 0 ? `<span class="l13a-neg ${heal ? "heal" : ""}">${heal ? "+" : "−"}${esc(applied.amount)}</span>` : "";
  line.innerHTML = `<i class="fa-solid fa-check"></i>${amount}<span class="l13a-grow">${amount ? "" : `${esc(L("Applied"))}${parts.length ? " · " : ""}`}${parts.join(" · ")}</span>`;
  if (game.user.isGM) {
    const undo = document.createElement("button");
    undo.type = "button";
    undo.className = "l13a-undo";
    undo.dataset.tooltip = L("Undo");
    undo.innerHTML = `<i class="fa-solid fa-rotate-left"></i>`;
    undo.addEventListener("click", async event => {
      event.preventDefault();
      event.stopPropagation();
      undo.disabled = true;
      await undoTarget(message.id, r.index).catch(err => error("archmageCards: undo failed.", err));
    });
    line.append(undo);
  }
  return line;
}

/** Text that is really cut gets the fade (measured once the message is on the page). */
function measureLater(li, tries = 20) {
  requestAnimationFrame(() => {
    if (!li.isConnected) {
      if (tries > 0) setTimeout(() => measureLater(li, tries - 1), 50);
      return;
    }
    const box = li.querySelector(".l13a-pl");
    if (box && !box.clientHeight) {
      // The chat is not shown (another sidebar tab): measured when it is.
      const seen = new ResizeObserver(() => {
        if (!box.clientHeight && li.isConnected) return;
        seen.disconnect();
        if (li.isConnected) measureLater(li);
      });
      seen.observe(box);
      return;
    }
    const open = box?.classList.contains("l13a-open");
    box?.classList.remove("l13a-open");
    for (const dd of li.querySelectorAll(".l13a-pl .l13a-dd")) dd.classList.toggle("l13a-clip", dd.scrollHeight > dd.clientHeight + 1);
    if (open) box.classList.add("l13a-open");
  });
}

/* -------------------------------------------- */
/*  The other cards                              */
/* -------------------------------------------- */

/** Reads the system's hand-built dice block: natural, total, formula. */
function readDice(card, message) {
  const roll = message.rolls?.[0];
  const li = card.querySelector(".dice-rolls li.d20, .dice-rolls li.die.d20");
  let natural = li ? Number(li.textContent) : null;
  if (roll) {
    const json = typeof roll.toJSON === "function" ? roll.toJSON() : roll;
    natural ??= naturalOf(json);
  }
  const totalText = card.querySelector(".part-total")?.textContent ?? card.querySelector(".dice-total")?.textContent ?? "";
  const total = roll?.total ?? Number((totalText.match(/-?\d+/) ?? [])[0]);
  const formula = roll?.formula ?? card.querySelector(".part-formula")?.textContent?.trim() ?? "";
  return { natural: Number.isFinite(natural) ? natural : null, total: Number.isFinite(Number(total)) ? Number(total) : null, formula };
}

function successOf(card) {
  const span = card.querySelector('.card-prop span[style*="green"], .card-prop span[style*="red"]');
  if (!span) return null;
  return /green/.test(span.getAttribute("style"));
}

function rollRow({ natural, total, formula }, badge) {
  const row = document.createElement("div");
  row.className = "l13a-roll";
  const showCalc = total !== null && (natural === null || total !== natural);
  row.innerHTML = `${natural !== null ? `<span class="l13a-d20"><b>${esc(natural)}</b></span>` : "<span></span>"}
    <span class="l13a-calc">${showCalc ? `<span class="l13a-tot">${esc(total)}</span><span class="l13a-f">${esc(formula)}</span>` : ""}</span>${
      badge ? `<span class="l13a-badge ${badge.ok ? "ok" : "no"}">${esc(badge.text)}</span>` : "<span></span>"}`;
  return row;
}

function skulls(actor, failed) {
  const fails = actor?.system?.attributes?.saves?.deathFails;
  const max = Number(fails?.max) || 5, value = Math.min(max, Number(fails?.value) || 0);
  const row = document.createElement("div");
  row.className = "l13a-skulls";
  for (let i = 0; i < max; i++) {
    const s = document.createElement("i");
    s.className = `fa-solid fa-skull ${i < value ? "f" : ""} ${failed && i === value - 1 ? "new" : ""}`;
    row.append(s);
  }
  return row;
}

function decorateOther(message, li, card) {
  const h3 = card.querySelector(".card-header h3, :scope > header h3");
  const content = card.querySelector(".card-content");
  let title = h3?.textContent?.trim() ?? "";
  let right = "";
  let band = "other";
  const actor = game.actors?.get(message.speaker?.actor) ?? null;
  const body = document.createElement("div");
  body.className = "l13a-body";

  if (card.classList.contains("ongoing-effects")) {
    band = "other";
    for (const row of card.querySelectorAll(".effect")) {
      row.classList.add("l13a-fxr");
      const link = row.querySelector("a.effect-link");
      const ends = durationLabel(row.dataset.save ?? link?.dataset.ends);
      if (link && ends && !link.querySelector(".l13a-du")) link.insertAdjacentHTML("beforeend", ` <span class="l13a-du">· ${esc(ends)}</span>`);
    }
  } else if (card.classList.contains("icon-roll")) {
    for (const h4 of content?.querySelectorAll(":scope > h4") ?? []) {
      const text = h4.textContent.replace(/\s+/g, " ").trim();
      const name = text.replace(/:[^:]*$/, "").trim();
      const rel = [["Positive", "pos", "+"], ["Conflicted", "con", "±"], ["Negative", "neg", "−"]]
        .find(([k]) => text.toLowerCase().includes(sysL(`ARCHMAGE.${k}`, k).toLowerCase())) ?? [null, "", ""];
      let dice = [];
      for (let n = h4.nextElementSibling; n && n.tagName !== "H4"; n = n.nextElementSibling) {
        dice.push(...[...n.querySelectorAll("li.die")].map(d => Number(d.textContent)));
      }
      const r = document.createElement("div");
      r.className = "l13a-icr";
      r.innerHTML = `<span class="l13a-icn">${esc(name)}</span><span class="l13a-rel ${rel[1]}" ${rel[0] ? `data-tooltip="${esc(sysL(`ARCHMAGE.${rel[0]}`, rel[0]))}"` : ""}>${rel[2]}</span>
        <span class="l13a-d6s">${dice.map(d => `<i class="l13a-d6 ${d >= (is2e() ? 5 : 6) ? "c" : ""}">${esc(d)}</i>`).join("")}</span>`;
      body.append(r);
    }
    card.classList.add("l13a-replaced");
  } else if (content?.querySelector(".dice-roll, .dice-roll--archmage")) {
    const dice = readDice(card, message);
    const success = successOf(card);
    const formulaText = card.querySelector(".dice-formula")?.textContent ?? "";
    const target = (formulaText.match(/>=\s*(\d+)/) ?? [])[1];
    const recharge = card.querySelector(".recharge-text strong");
    let badge = null;
    if (recharge) {
      band = "recharge";
      title = recharge.textContent.trim();
      const item = actor?.items?.getName?.(title);
      right = L("Usage.recharge", { n: Number(item?.system?.recharge?.value) || 16 });
      if (success !== null) badge = { ok: success, text: L(success ? "Recharged" : "Spent") };
    } else if (title === sysL("ARCHMAGE.SAVE.death", "Death Save")) {
      band = "dead";
      if (success !== null) badge = { ok: success, text: L(!success ? "Skull" : (dice.natural ?? 0) >= 20 ? "Up" : "Awake") };
    } else if (target) {
      right = L("SaveN", { n: target });
      if (success !== null) badge = { ok: success, text: L(success ? "Saved" : "Failed") };
    } else {
      const bg = content.querySelector(":scope > h3");
      if (bg) right = bg.textContent.trim();
    }
    body.append(rollRow(dice, badge));
    if (band === "dead") body.append(skulls(actor, success === false));
    const extra = card.querySelector(".dice-total--small");
    if (extra && !recharge && !target && band !== "dead") {
      const note = document.createElement("div");
      note.className = "l13a-note";
      note.textContent = extra.textContent.trim();
      body.append(note);
    }
    card.classList.add("l13a-replaced");
  } else {
    // Recovery, rests, desperate recharge, reroll, command points: label / value rows (CSS).
    card.classList.add("l13a-kvcard");
    if (title === sysL("ARCHMAGE.recovery", "Recovery") || card.querySelector(".card-prop strong")?.textContent?.startsWith(sysL("ARCHMAGE.recovery", "Recovery"))) {
      const rec = actor?.system?.attributes?.recoveries;
      if (rec && rec.max !== undefined) right = L("RecoveriesLeft", { value: rec.value ?? 0, max: rec.max });
    }
  }
  li.classList.add(`l13a-u-${band}`);
  buildHeader(message, li, { title, right });
  if (body.childElementCount && content) content.prepend(body);
}

/** Our own cards (Turn Automation, Apply Attack Results' summary): the same header. */
function decorateOwn(message, li, card) {
  const head = card.querySelector(":scope > header");
  li.classList.add("l13a-u-other");
  buildHeader(message, li, { title: head?.textContent?.trim() ?? "" });
}

/* -------------------------------------------- */
/*  Render                                       */
/* -------------------------------------------- */

function decorate(feature, message, html) {
  const li = html instanceof HTMLElement ? html : html?.[0];
  if (!li || li.classList.contains("lucd20-13a")) return;
  const card = li.querySelector(".archmage.chat-card");
  const own = card ? null : li.querySelector(".lucd20-am-turn, .lucd20-am-summary");
  if (!card && !own) return;
  li.classList.add("l13a", "lucd20-13a");
  if (card) card.classList.add("l13a-card");
  if (own) decorateOwn(message, li, own);
  else if (card.classList.contains("item-card")) decoratePower(feature, message, li, card);
  else decorateOther(message, li, card);
}

defineFeature({
  id: "archmageCards",
  category: "archmage",
  systems: ["archmage"],
  scope: "world",
  defaultEnabled: true,
  settings: {
    damageStep: { kind: "boolean", default: true }
  },

  enable(feature) {
    const itemClass = CONFIG.Item?.documentClass;
    if (typeof itemClass?.prototype?._rollRender === "function") {
      feature.wrap(itemClass.prototype, "_rollRender", function (original, ...args) {
        return wrapRender(feature, original, ...args);
      });
    }
    feature.on("renderChatMessageHTML", (message, html) => {
      try {
        decorate(feature, message, html);
      } catch (err) {
        error("archmageCards: card failed.", err);
      }
    });
    const hpChanged = change => foundry.utils.getProperty(change, "system.attributes.hp") !== undefined;
    feature.on("updateActor", (actor, change) => { if (hpChanged(change)) refreshPreviews(actor); });
    feature.on("updateActorDelta", (delta, change) => { if (hpChanged(change)) refreshPreviews(delta?.parent?.actor); });
    redrawCards();
    feature.onCleanup(redrawCards);
  },

  onSettingChange() {
    // damageStep is read at roll time; nothing to redo.
  }
});
