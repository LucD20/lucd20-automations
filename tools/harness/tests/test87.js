const { chromium } = require("playwright");
const assert = require("assert");

/** v0.99.0 (PLAN §32 D4): D&D 4e charge routes: fewest squares next to enemies left, then fewest turns. */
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
    CONST.GRID_TYPES = { GRIDLESS: 0, SQUARE: 1 };
    CONST.TOKEN_DISPOSITIONS ??= { SECRET: -2, HOSTILE: -1, NEUTRAL: 0, FRIENDLY: 1 };
    const { chargeDestinations } = await import(`/modules/${M}/scripts/systems/dnd4e/movement/reach.mjs`);
    const token = (id, col, row, disposition) => {
      const t = { name: id, actor: { name: id, statuses: new Set(), system: { attributes: { hp: { value: 10 } } } }, visible: true };
      t.document = { id, name: id, x: col * 100, y: row * 100, width: 1, height: 1, disposition, hidden: false, object: t };
      return t;
    };
    const hero = token("hero", 0, 0, 1), ogre = token("ogre", 7, 3, -1), goblin = token("goblin", 3, 0, -1);
    Object.assign(canvas, { ready: true, grid: { size: 100, type: 1 }, dimensions: { size: 100, sceneRect: { x: 0, y: 0, width: 1200, height: 800 } } });
    CONFIG.Canvas ??= {}; CONFIG.Canvas.polygonBackends = { move: { testCollision: () => false } };
    const turns = path => { let n = 0; for (let k = 2; k < path.length; k++) { const a = [path[k - 1].i - path[k - 2].i, path[k - 1].j - path[k - 2].j], b = [path[k].i - path[k - 1].i, path[k].j - path[k - 1].j]; if (a[0] !== b[0] || a[1] !== b[1]) n++; } return n; };
    const out = {};
    // Open floor: the route to the ogre has at most one turn.
    canvas.tokens = { placeables: [hero, ogre] };
    let res = chargeDestinations(hero, ogre, { speed: 8, reach: 1 });
    out.open = [...res.destinations.values()].map(e => ({ end: [e.pos.i, e.pos.j], path: e.path.map(p => [p.i, p.j]), turns: turns([{ i: 0, j: 0 }, ...e.path]), provokes: e.provokes }));
    // A goblin beside the straightest line: the route keeps clear of it when a route of the same length can.
    canvas.tokens = { placeables: [hero, ogre, goblin] };
    res = chargeDestinations(hero, ogre, { speed: 8, reach: 1 });
    out.goblin = [...res.destinations.values()].map(e => ({ path: e.path.map(p => [p.i, p.j]), provokes: e.provokes, turns: turns([{ i: 0, j: 0 }, ...e.path]) }));
    // Unavoidable: a goblin right on the way (every route passes next to it): the least, 1.
    canvas.tokens = { placeables: [hero, ogre, token("goblin2", 3, 1, -1)] };
    res = chargeDestinations(hero, ogre, { speed: 8, reach: 1 });
    out.unavoidable = [...res.destinations.values()].map(e => e.provokes);
    return out;
  });
  console.log(JSON.stringify(r));
  assert.ok(r.open.length >= 1, "a charge end square");
  for (const e of r.open) assert.ok(e.turns <= 1 && e.provokes === 0, `open floor: one straight leg or two (${JSON.stringify(e)})`);
  for (const e of r.goblin) {
    assert.strictEqual(e.provokes, 0, "keeps away from the goblin");
    assert.ok(!e.path.some(([i, j]) => Math.abs(i - 0) <= 1 && Math.abs(j - 3) <= 1), "no square next to the goblin");
  }
  assert.ok(r.unavoidable.length && r.unavoidable.every(n => n === 1), "unavoidable: one square next to the goblin, not more");
  assert.deepStrictEqual(errors, [], "no page errors");
  console.log("PHASE 87 CHECKS PASSED");
  await browser.close();
})().catch(err => { console.error(err); process.exit(1); });
