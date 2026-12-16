const { chromium } = require("playwright");
const assert = require("assert");

/** v0.99.0 (PLAN §32 D3, D6): a ranged power with a shift before the attack (Nimble Strike) waits for the shift
 *  before the opportunity check; shifting away = no card. Click to roll waits for it too; damage on a hit. */
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const errors = [];
  page.on("pageerror", e => errors.push(`${e.message} ${e.stack?.split("\n")[1] ?? ""}`));
  page.on("console", m => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  await page.goto("http://localhost:8765/index.html?gm=1&system=dnd4e");
  await page.waitForFunction(() => window.__done, null, { timeout: 15000 });
  const r = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 30) => new Promise(res => setTimeout(res, ms));
    CONST.GRID_TYPES = { GRIDLESS: 0, SQUARE: 1 };
    CONST.TOKEN_DISPOSITIONS ??= { SECRET: -2, HOSTILE: -1, NEUTRAL: 0, FRIENDLY: 1 };
    foundry.utils.mergeObject ??= (a, b) => ({ ...a, ...b, used: { ...a.used, ...(b.used ?? {}) } });
    await game.settings.set(M, "dnd4eOpportunity_enabled", true);
    await settle();
    const combatants = new Map();
    const token = (name, col, row, disposition) => {
      const actor = { name, uuid: `Actor.${name}`, statuses: new Set(), system: { attributes: { hp: { value: 10 } } }, type: "NPC", testUserPermission: () => true, getActiveTokens: () => [t] };
      const combatant = { id: name, getFlag: () => ({ used: { opportunity: 0 } }) };
      combatants.set(actor, combatant);
      const t = { name, id: name, scene: { id: "s" }, actor, visible: true, document: { id: name, x: col * 100, y: row * 100, width: 1, height: 1, disposition, hidden: false } };
      return t;
    };
    const hero = token("Ranger", 2, 2, 1), wolf = token("Wolf", 3, 2, -1);
    Object.assign(canvas, { ready: true, grid: { size: 100, type: 1 }, tokens: { placeables: [hero, wolf], controlled: [] } });
    game.combat = { started: true, combatant: { id: "Ranger" }, getCombatantsByActor: actor => [combatants.get(actor)] };
    for (const c of combatants.values()) c.combat = game.combat;
    const cards = [];
    window.ChatMessage = { getSpeaker: () => ({}), create: async d => { cards.push(d.content.includes("d4ea-oa-card")); return { id: `m${cards.length}` }; } };
    game.messages ??= { has: () => true };
    game.users = Object.assign([{ id: "gm", isGM: true }], { get: () => null });
    window.addEventListener("unhandledrejection", e => console.error(`unhandled: ${e.reason?.message ?? e.reason}`));
    const { onUsePower } = await import(`/modules/${M}/scripts/systems/dnd4e/reactions/opportunity.mjs`);
    const nimble = { name: "Nimble Strike", actor: hero.actor, system: { attack: { isAttack: true }, rangeType: "weapon", weaponType: "ranged" } };
    const out = {};
    // 1. The shift picker is open: no card yet. The ranger shifts away (2,2) → (2,1)... still next to the wolf? (3,2) vs (1,2): moves to (1,2).
    let resolve;
    const done = onUsePower(nimble, new Promise(res => { resolve = res; }));
    await settle(80);
    out.whilePicking = cards.length;
    hero.document.x = 100; // arrived at column 1, row 2
    resolve({ moved: true, squares: 1, path: [{ i: 2, j: 1 }] });
    await done;
    out.afterShiftAway = cards.length;
    // 2. Skipped the shift (shift after the attack instead): still adjacent → the card.
    hero.document.x = 200;
    await onUsePower({ ...nimble }, Promise.resolve({ moved: false }));
    out.afterSkip = cards.length;
    // 3. Click to roll: the attack window opens after the shift, not before; damage on a hit when asked.
    const rolls = [];
    const power = { ...nimble, rollAttack: async () => rolls.push("attack"), rollDamage: async () => rolls.push("damage"), uuid: "Item.n" };
    window.fromUuidSync = u => (u === "Item.n" ? power : null);
    await game.settings.set(M, "dnd4eClickRoll_enabled", true);
    const cr = await import(`/modules/${M}/scripts/systems/dnd4e/click-roll.mjs`);
    let release;
    const rolled = cr.onUsePower(power, new Promise(res => { release = res; }));
    await settle(50);
    out.rollWhilePicking = rolls.length;
    release({ moved: false });
    await rolled;
    out.rollAfter = [...rolls];
    await cr.onAttackRolled({ uuid: "Item.n" }, { targetHit: [{}] }, hero.actor);
    out.damageOff = rolls.length;
    await game.settings.set(M, "dnd4eClickRoll_damageOnHit", true);
    await cr.onAttackRolled({ uuid: "Item.n" }, { targetHit: [] }, hero.actor);
    out.damageMiss = rolls.length;
    await cr.onAttackRolled({ uuid: "Item.n" }, { targetHit: [{}] }, hero.actor);
    out.damageHit = [...rolls];
    await game.settings.set(M, "dnd4eClickRoll_enabled", false);
    await cr.onUsePower(power);
    out.off = rolls.length;
    return out;
  });
  console.log(JSON.stringify(r), errors);
  assert.strictEqual(r.whilePicking, 0, "no opportunity card while the shift is being chosen");
  assert.strictEqual(r.afterShiftAway, 0, "shifted away first: no card");
  assert.strictEqual(r.afterSkip, 1, "no shift: the card");
  assert.strictEqual(r.rollWhilePicking, 0, "click to roll: no attack window while the shift is chosen");
  assert.deepStrictEqual(r.rollAfter, ["attack"], "then the attack window");
  assert.strictEqual(r.damageOff, 1, "damage on a hit: off by default");
  assert.strictEqual(r.damageMiss, 1, "a miss: no damage");
  assert.deepStrictEqual(r.damageHit, ["attack", "damage"], "a hit: the damage window");
  assert.strictEqual(r.off, 2, "card off: nothing opens");
  assert.deepStrictEqual(errors, [], "no page errors");
  console.log("PHASE 88 CHECKS PASSED");
  await browser.close();
})().catch(err => { console.error(err); process.exit(1); });
