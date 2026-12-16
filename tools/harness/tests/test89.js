const { chromium } = require("playwright");
const assert = require("assert");

/** v0.99.0 (PLAN §32 D7, D8): D&D 4e flanking (opposite sides, both adjacent, able to act), its squares,
 *  Combat Advantage in the attack window, and the overlay timer shared with the cover lines. */
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const errors = [];
  page.on("pageerror", e => errors.push(`${e.message} ${e.stack?.split("\n")[1] ?? ""}`));
  page.on("console", m => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  await page.goto("http://localhost:8765/index.html?gm=0&system=dnd4e");
  await page.waitForFunction(() => window.__done, null, { timeout: 15000 });
  const r = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 80) => new Promise(res => setTimeout(res, ms));
    CONST.GRID_TYPES = { GRIDLESS: 0, SQUARE: 1 };
    CONST.TOKEN_DISPOSITIONS ??= { SECRET: -2, HOSTILE: -1, NEUTRAL: 0, FRIENDLY: 1 };
    const token = (id, col, row, disposition, statuses = []) => {
      const t = { id, name: id, visible: true, isOwner: true, actor: { name: id, statuses: new Set(statuses), system: { attributes: { hp: { value: 10 } } }, type: "Player Character" } };
      t.document = { id, x: col * 100, y: row * 100, width: 1, height: 1, disposition, hidden: false };
      Object.defineProperty(t, "center", { get: () => ({ x: t.document.x + 50, y: t.document.y + 50 }) });
      return t;
    };
    const fighter = token("fighter", 2, 3, 1), rogue = token("rogue", 4, 3, 1), orc = token("orc", 3, 3, -1);
    const dazedAlly = token("cleric", 3, 4, 1, ["dazed"]);
    Object.assign(canvas, { ready: true, grid: { size: 100, type: 1 }, interface: new PIXI.Container(), tokens: { placeables: [fighter, rogue, orc, dazedAlly], controlled: [fighter] } });
    canvas.controls = canvas.interface;
    game.user.targets = new Set([orc]);
    const fl = await import(`/modules/${M}/scripts/systems/dnd4e/flanking.mjs`);
    const ov = await import(`/modules/${M}/scripts/core/tactical-overlay.js`);
    await game.settings.set(M, "dnd4eFlanking_enabled", true);
    await game.settings.set(M, "dnd4eCover_enabled", true);
    await game.settings.set(M, "dnd4eCover_previewSeconds", 1);
    await settle();
    const out = {};
    out.flanks = fl.flankingAllies(fighter, orc).map(t => t.id);
    // Diagonal corners flank too; side-by-side does not.
    rogue.document.x = 400; rogue.document.y = 400; fighter.document.x = 200; fighter.document.y = 200;
    out.corners = fl.flankingAllies(fighter, orc).map(t => t.id);
    fighter.document.x = 400; fighter.document.y = 200;
    out.sameSide = fl.flankingAllies(fighter, orc).map(t => t.id);
    // A dazed ally doesn't flank: fighter at (3,2) above the orc, only the dazed cleric below.
    rogue.document.x = 900; rogue.document.y = 900; fighter.document.x = 300; fighter.document.y = 200;
    out.dazed = fl.flankingAllies(fighter, orc).map(t => t.id);
    // The squares to flank from, with the rogue back at (4,3): only (2,2)… no: the one opposite, (2,3), and its corners (2,2) and (2,4) per the line test.
    rogue.document.x = 400; rogue.document.y = 300;
    out.squares = fl.flankSquares(fighter, orc).map(s => [s.x / 100, s.y / 100]);
    // Combat Advantage ticked when flanking.
    fighter.document.x = 200; fighter.document.y = 300;
    const bonuses = { comAdv: { shouldApply: false } };
    fl.onEvaluateCommonAttackBonuses({}, fighter, orc, { bonuses });
    out.ca = bonuses.comAdv.shouldApply;
    await game.settings.set(M, "dnd4eFlanking_combatAdvantage", false);
    const off = { comAdv: { shouldApply: false } };
    fl.onEvaluateCommonAttackBonuses({}, fighter, orc, { bonuses: off });
    out.caOff = off.comAdv.shouldApply;
    // The overlay: shown for 1 s after show(), then gone.
    ov.show();
    await settle(120);
    const drawn = () => canvas.interface.children.find(c => c.name === `${M}-flanking-4e`)?.children.length ?? 0;
    out.during = drawn();
    await settle(1100);
    out.after = drawn();
    out.seconds = ov.seconds();
    return out;
  });
  console.log(JSON.stringify(r));
  assert.deepStrictEqual(r.flanks, ["rogue"], "opposite sides: flanking");
  assert.deepStrictEqual(r.corners, ["rogue"], "opposite corners: flanking");
  assert.deepStrictEqual(r.sameSide, [], "both on the same side: not flanking");
  assert.deepStrictEqual(r.dazed, [], "a dazed ally doesn't flank");
  assert.ok(r.squares.some(([x, y]) => x === 2 && y === 3), "the square opposite the rogue is offered");
  assert.ok(!r.squares.some(([x, y]) => x === 3 && y === 4), "not the cleric's square");
  assert.ok(!r.squares.some(([x, y]) => x === 4), "not on the rogue's side");
  assert.strictEqual(r.ca, true, "Combat Advantage ticked when flanking");
  assert.strictEqual(r.caOff, false, "option off: not ticked");
  assert.ok(r.during > 0 && r.after === 0, "shown for the set seconds, then gone");
  assert.strictEqual(r.seconds, 1, "the 4e Cover card's seconds");
  assert.deepStrictEqual(errors, [], "no page errors");
  console.log("PHASE 89 CHECKS PASSED");
  await browser.close();
})().catch(err => { console.error(err); process.exit(1); });
