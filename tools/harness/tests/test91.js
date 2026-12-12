const { chromium } = require("playwright");
const assert = require("assert");

/** v0.100.0 (PLAN §32.6, D10 / D11): the "Outline" look of the 4e movement picker (one tinted area, one outline,
 *  brackets and a ring on the square under the pointer) and the reach shown while dragging your token in
 *  combat (this move action outlined, a second one dotted; creatures you can't see don't block). */
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", e => errors.push(`${e.message} ${e.stack?.split("\n")[1] ?? ""}`));
  page.on("console", m => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  await page.goto("http://localhost:8765/index.html?gm=0&system=dnd4e");
  await page.waitForFunction(() => window.__done, null, { timeout: 15000 });
  const r = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 80) => new Promise(res => setTimeout(res, ms));
    const out = {};
    for (const el of document.querySelectorAll(".lucd20-hub, #core-config")) el.style.display = "none";
    CONST.GRID_TYPES = { GRIDLESS: 0, SQUARE: 1 };
    CONST.TOKEN_DISPOSITIONS ??= { SECRET: -2, HOSTILE: -1, NEUTRAL: 0, FRIENDLY: 1 };
    foundry.utils.escapeHTML ??= v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
    foundry.utils.mergeObject ??= (a, b) => ({ ...a, ...b, used: { ...a.used, ...(b.used ?? {}) } });
    await game.settings.set(M, "dnd4eClickMovement_enabled", true);
    await game.settings.set(M, "dnd4eClickMovement_dragReach", true);

    // A map to see the look on: a stone floor and a grid, drawn by a real PIXI app.
    const S = 60;
    const app = new PIXI.Application({ width: 1000, height: 700, background: 0x6f6a62, antialias: true });
    Object.assign(app.view.style, { position: "fixed", left: 0, top: 0, zIndex: 50 });
    document.body.append(app.view);
    const floor = new PIXI.Graphics();
    for (let i = 0; i < 12; i++) for (let j = 0; j < 17; j++) floor.beginFill((i * 7 + j * 3) % 5 ? 0x77726a : 0x857f75, 0.6).drawRect(j * S, i * S, S, S).endFill();
    floor.lineStyle(1, 0x000000, 0.28);
    for (let j = 0; j <= 17; j++) floor.moveTo(j * S, 0).lineTo(j * S, 720);
    for (let i = 0; i <= 12; i++) floor.moveTo(0, i * S).lineTo(1020, i * S);
    app.stage.addChild(floor);
    const tokensLayer = new PIXI.Container();
    const ui = new PIXI.Container();
    app.stage.addChild(ui, tokensLayer);

    const token = (id, col, row, disposition, { visible = true, walk = 6 } = {}) => {
      const t = { id, name: id, visible, isOwner: disposition === 1, actor: { name: id, statuses: new Set(), system: { attributes: { hp: { value: 10 } }, movement: { walk: { value: walk }, shift: { value: 1 } } }, type: "Player Character" } };
      t.document = { id, uuid: `Scene.s.Token.${id}`, name: id, x: col * S, y: row * S, width: 1, height: 1, disposition, hidden: false, isOwner: true, object: t, async move() {} };
      Object.defineProperty(t, "center", { get: () => ({ x: t.document.x + S / 2, y: t.document.y + S / 2 }) });
      const g = new PIXI.Graphics().lineStyle(3, disposition === 1 ? 0xd9c48d : 0xb5483c).beginFill(disposition === 1 ? 0x51688f : 0x8a4a3a).drawCircle(0, 0, S * 0.36).endFill();
      g.position.set(t.center.x, t.center.y); g.visible = visible; tokensLayer.addChild(g); t.g = g;
      return t;
    };
    const hero = token("hero", 4, 5, 1, { walk: 3 }), orc = token("orc", 5, 5, -1), goblin = token("goblin", 4, 4, -1), ally = token("ally", 7, 7, 1);
    const unseen = token("lurker", 2, 5, -1, { visible: false });
    Object.assign(canvas, { ready: true, grid: { size: S, type: 1 }, dimensions: { size: S }, interface: ui, scene: { id: "s" },
      tokens: { placeables: [hero, orc, goblin, ally, unseen], controlled: [hero], preview: { children: [] }, get(id) { return this.placeables.find(t => t.id === id); } },
      app: { view: app.view }, canvasCoordinatesFromClient: p => ({ x: p.x, y: p.y }), animatePan() {} });
    canvas.controls = ui;

    // 1 · The picker: a shift of 2 between two goblins (the Outline look).
    const { pickMovement } = await import(`/modules/${M}/scripts/systems/dnd4e/movement/picker.mjs`);
    let result = "pending";
    pickMovement({ token: hero, mode: "shift", squares: 2, power: "Tumble" }).then(v => { result = v; });
    await settle(150);
    const layer = ui.children.find(c => c.name === `${M}-move-picker`);
    out.picker = !!layer;
    out.fillDrawn = layer?.children[0]?.geometry?.graphicsData?.length ?? 0;
    app.view.dispatchEvent(new PointerEvent("pointermove", { clientX: 2 * S + 30, clientY: 7 * S + 30, bubbles: true }));
    await settle(120);
    out.routeDrawn = layer?.children[1]?.geometry?.graphicsData?.length ?? 0;
    app.render();
    window.__shot1 = true;
    await settle(50);
    return out;
  });
  await page.screenshot({ path: `${__dirname}/test91-shift.png` });
  assert.ok(r.picker, "the picker draws");
  // One tint per square and the outline edges, no box per square: far fewer shapes than a box per square would need.
  assert.ok(r.fillDrawn > 0, "the area is drawn");
  assert.ok(r.routeDrawn > 0, "the route and the brackets are drawn");

  const r2 = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 80) => new Promise(res => setTimeout(res, ms));
    const out = {};
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle(100);
    const S = canvas.grid.size;
    const hero = canvas.tokens.get("hero");
    const dr = await import(`/modules/${M}/scripts/systems/dnd4e/movement/drag-reach.mjs`);
    // Not in combat: nothing.
    canvas.tokens.preview.children = [{ id: "hero", isPreview: true, document: { x: 6 * S, y: 5 * S } }];
    dr.drawDragReach();
    const layer = () => canvas.interface.children.find(c => c.name === `${M}-drag-reach`)?.children[0];
    out.outOfCombat = layer()?.geometry?.graphicsData?.length ?? 0;
    // In combat, on its turn, 1 of 3 squares of the move action already used: 2 now, then 3 more.
    const combat = { started: true, combatant: { id: "c1" } };
    hero.combatant = { id: "c1", combat, getFlag: () => ({ movement: { mode: "walk", used: 1, budget: 3 } }) };
    out.budget = dr.moveBudget(hero);
    dr.drawDragReach();
    out.drawn = layer()?.geometry?.graphicsData?.length ?? 0;
    const sets = dr.reachSets(hero);
    const has = (list, i, j) => list.some(p => p.i === i && p.j === j);
    out.first = sets.first.length; out.second = sets.second.length;
    out.twoAway = has(sets.first, 5, 6);            // 2 squares east: this move action
    out.fourAway = has(sets.second, 5, 8);          // 4 squares east: the second one
    out.pastOrc = has(sets.first, 5, 5);             // the orc's own square: never
    out.unseenFree = has(sets.first, 5, 2);          // the lurker this player can't see doesn't block
    // A GM sees it: it blocks.
    game.user.isGM = true;
    out.gmUnseen = has(dr.reachSets(hero).first, 5, 2);
    game.user.isGM = false;
    // Not its turn: a whole move action.
    combat.combatant = { id: "other" };
    out.offTurn = dr.moveBudget(hero);
    combat.combatant = { id: "c1" };
    dr.drawDragReach();
    canvas.app.view.__pixi?.render?.();
    return out;
  });
  await page.evaluate(() => new Promise(res => requestAnimationFrame(() => res())));
  await page.screenshot({ path: `${__dirname}/test91-drag.png` });
  console.log(JSON.stringify(r2));
  assert.strictEqual(r2.outOfCombat, 0, "out of combat: nothing while dragging");
  assert.deepStrictEqual(r2.budget, { first: 2, speed: 3 }, "on its turn: what is left of the move action");
  assert.ok(r2.drawn > 0, "in combat: drawn");
  assert.deepStrictEqual([r2.twoAway, r2.fourAway, r2.pastOrc], [true, true, false], "this move action, the next one, an enemy's square");
  assert.strictEqual(r2.unseenFree, true, "a creature the player can't see doesn't show by blocking");
  assert.strictEqual(r2.gmUnseen, false, "for the GM it blocks");
  assert.deepStrictEqual(r2.offTurn, { first: 3, speed: 3 }, "not its turn: a whole move action");

  const r3 = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const dr = await import(`/modules/${M}/scripts/systems/dnd4e/movement/drag-reach.mjs`);
    await game.settings.set(M, "dnd4eClickMovement_dragReach", false);
    dr.drawDragReach();
    const a = canvas.interface.children.find(c => c.name === `${M}-drag-reach`)?.children[0]?.geometry?.graphicsData?.length ?? 0;
    await game.settings.set(M, "dnd4eClickMovement_dragReach", true);
    canvas.tokens.preview.children = [];
    dr.drawDragReach();
    const b = canvas.interface.children.find(c => c.name === `${M}-drag-reach`)?.children[0]?.geometry?.graphicsData?.length ?? 0;
    return [a, b];
  });
  assert.deepStrictEqual(r3, [0, 0], "the option off, or the drag over: cleared");
  assert.deepStrictEqual(errors, [], "no page errors");
  await browser.close();
  console.log("PHASE 91 CHECKS PASSED");
})().catch(err => {
  console.error(err);
  process.exit(1);
});
