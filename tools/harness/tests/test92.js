const { chromium } = require("playwright");
const assert = require("assert");

/** v0.100.0 (PLAN §32.6, D10): D&D 4e mark badges as pennants: one per mark from a rod above the token's top
 *  edge, right to left, the kind's colour and symbol, the applier's face as the pin; off → gone. */
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 900, height: 420 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on("pageerror", e => errors.push(`${e.message} ${e.stack?.split("\n")[1] ?? ""}`));
  page.on("console", m => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  await page.goto("http://localhost:8765/index.html?gm=0&system=dnd4e");
  await page.waitForFunction(() => window.__done, null, { timeout: 15000 });
  const r = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 80) => new Promise(res => setTimeout(res, ms));
    for (const el of document.querySelectorAll(".lucd20-hub, #core-config")) el.style.display = "none";
    await game.settings.set(M, "dnd4eTokenBadges_enabled", true);
    foundry.canvas ??= {};
    foundry.canvas.loadTexture = async src => { const t = await PIXI.Assets.load(src); return t; };
    window.fromUuidSync ??= () => null;
    const app = new PIXI.Application({ width: 900, height: 420, background: 0x5f7d45, antialias: true });
    Object.assign(app.view.style, { position: "fixed", left: 0, top: 0, zIndex: 50 });
    document.body.append(app.view);
    const grid = new PIXI.Graphics().lineStyle(1, 0x000000, 0.28);
    for (let x = 0; x <= 900; x += 100) grid.moveTo(x, 0).lineTo(x, 420);
    for (let y = 20; y <= 420; y += 100) grid.moveTo(0, y).lineTo(900, y);
    app.stage.addChild(grid);
    const { refreshBadges } = await import(`/modules/${M}/scripts/systems/dnd4e/badges.mjs`);
    const fx = (kind, portrait) => ({ id: kind, disabled: false, flags: { [M]: { kind, portrait } }, statuses: new Set() });
    const tokens = [];
    const make = async (x, y, size, art, effects) => {
      const t = new PIXI.Container();
      t.position.set(x, y);
      t.w = t.h = size;
      const tex = await PIXI.Assets.load(art);
      const s = new PIXI.Sprite(tex); s.width = s.height = size; t.addChild(s);
      t.actor = { effects };
      app.stage.addChild(t);
      await refreshBadges(t);
      tokens.push(t);
      return t;
    };
    const one = await make(60, 120, 100, "/icons/goblin.webp", [fx("quarry", "/icons/valeros.webp")]);
    const three = await make(260, 120, 100, "/icons/goblin.webp", [fx("mark", "/icons/valeros.webp"), fx("curse", "/icons/ezren.webp"), fx("quarry", "/icons/valeros.webp")]);
    const large = await make(500, 120, 200, "/icons/boss-actor.png", [fx("curse", "/icons/ezren.webp"), fx("mark", `modules/${M}/assets/dnd4e/mark.svg`)]);
    await settle(150);
    const box = c => c.getChildByName(`${M}-badges`);
    const out = {};
    out.counts = tokens.map(t => box(t)?.children.filter(c => c.name?.startsWith("pennant-")).length ?? 0);
    out.order = box(three).children.filter(c => c.name?.startsWith("pennant-")).map(c => c.name.slice(8));
    // Right to left, and above the top edge: the first pennant's right end is near the token's right edge.
    const b = box(three).children[1].getLocalBounds();
    out.first = [Math.round(b.right), Math.round(b.top)];
    out.portraits = box(three).children[1].children.some(c => c instanceof PIXI.Sprite);
    out.noPortrait = box(large).children[2].children.some(c => c instanceof PIXI.Sprite); // the default icon: no face
    // Off: the pennants go.
    await game.settings.set(M, "dnd4eTokenBadges_enabled", false);
    await refreshBadges(one);
    out.off = !!box(one);
    await game.settings.set(M, "dnd4eTokenBadges_enabled", true);
    await refreshBadges(one);
    out.back = !!box(one);
    return out;
  });
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${__dirname}/test92-pennants.png` });
  console.log(JSON.stringify(r));
  assert.deepStrictEqual(r.counts, [1, 3, 2], "one pennant per mark");
  assert.deepStrictEqual(r.order, ["mark", "curse", "quarry"], "in the order of the effects, from the right");
  assert.ok(r.first[0] <= 95 && r.first[0] >= 85 && r.first[1] < 0, `the first hangs at the right, over the top edge (${r.first})`);
  assert.strictEqual(r.portraits, true, "the applier's face as the pin");
  assert.strictEqual(r.noPortrait, false, "no face known: a plain pin");
  assert.deepStrictEqual([r.off, r.back], [false, true], "off and on again");
  assert.deepStrictEqual(errors, [], "no page errors");
  await browser.close();
  console.log("PHASE 92 CHECKS PASSED");
})().catch(err => {
  console.error(err);
  process.exit(1);
});
