const { chromium } = require("playwright");
const assert = require("assert");

/** v0.99.0 (PLAN §32 D3): a ranged power with a shift before the attack (Nimble Strike) waits for the shift
 *  before the opportunity check; shifting away = no card. */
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
    const { shiftPicks } = await import(`/modules/${M}/scripts/systems/dnd4e/actions/free-shift.mjs`);
    const nimble = { name: "Nimble Strike", actor: hero.actor, system: { attack: { isAttack: true }, rangeType: "weapon", weaponType: "ranged" } };
    const out = {};
    // 1. The shift picker is open: no card yet. The ranger shifts away (2,2) → (2,1)... still next to the wolf? (3,2) vs (1,2): moves to (1,2).
    let resolve;
    shiftPicks.set(hero.actor.uuid, new Promise(res => { resolve = res; }));
    const done = onUsePower(nimble);
    await settle(80);
    out.whilePicking = cards.length;
    hero.document.x = 100; // arrived at column 1, row 2
    resolve({ moved: true, squares: 1, path: [{ i: 2, j: 1 }] });
    await done;
    out.afterShiftAway = cards.length;
    // 2. Skipped the shift (shift after the attack instead): still adjacent → the card.
    hero.document.x = 200;
    shiftPicks.set(hero.actor.uuid, Promise.resolve({ moved: false }));
    await onUsePower({ ...nimble });
    out.afterSkip = cards.length;
    // 3. A melee power leaves no stale choice behind for the next ranged power.
    shiftPicks.set(hero.actor.uuid, Promise.resolve({ moved: true, path: [{ i: 9, j: 9 }] }));
    await onUsePower({ name: "Melee", actor: hero.actor, system: { attack: { isAttack: true }, rangeType: "weapon", weaponType: "melee" } });
    out.stale = shiftPicks.has(hero.actor.uuid);
    return out;
  });
  console.log(JSON.stringify(r), errors);
  assert.strictEqual(r.whilePicking, 0, "no opportunity card while the shift is being chosen");
  assert.strictEqual(r.afterShiftAway, 0, "shifted away first: no card");
  assert.strictEqual(r.afterSkip, 1, "no shift: the card");
  assert.strictEqual(r.stale, false, "no stale shift choice");
  assert.deepStrictEqual(errors, [], "no page errors");
  console.log("PHASE 88 CHECKS PASSED");
  await browser.close();
})().catch(err => { console.error(err); process.exit(1); });
