const { chromium } = require("playwright");
const assert = require("assert");
const path = require("path");

/**
 * Phase 104: height while a PF2e effect area is placed (PLAN §34, ledger 20c). Foundry's placeRegion and PF2e 8.7.2's
 * coverage (areaCoverage, measureDistanceOnGrid) are mocked as written in PF2e's source; the map is drawn with PIXI.
 */
const GS = 60;

/** Runs in the page: the mock map. Returns helpers on window.M. */
function setup({ GS, player }) {
  const M = (window.M = {});
  const grid = { size: GS, type: 1, isSquare: true, distance: 5, units: "ft", getTopLeftPoint: ({ i, j }) => ({ x: j * GS, y: i * GS }), getOffset: ({ x, y }) => ({ i: Math.floor(y / GS), j: Math.floor(x / GS) }) };
  const app = new PIXI.Application({ width: 1280, height: 800, backgroundColor: 0x3d4538, preserveDrawingBuffer: true });
  Object.assign(app.view.style, { position: "fixed", inset: 0, zIndex: 0 });
  document.body.append(app.view);
  const under = new PIXI.Graphics(), toks = new PIXI.Container(), controls = new PIXI.Container();
  app.stage.addChild(under, toks, controls);
  Object.assign(canvas, { ready: true, app, grid, dimensions: { size: GS, distance: 5 }, scene: { grid: { distance: 5, units: "ft" } }, controls, interface: controls, level: { id: "l", elevation: { bottom: null, top: null } }, walls: { placeables: [] }, mousePosition: { x: 0, y: 0 } });
  Object.assign(CONST, { GRID_TYPES: { SQUARE: 1 } });
  const count = (dx, dy) => { const a = Math.ceil(Math.abs(dx / GS)), b = Math.ceil(Math.abs(dy / GS)), lo = Math.min(a, b), hi = Math.max(a, b); return Math.floor(lo * 1.5 + (hi - lo)); };
  const contains = (s) => { // PF2e's areaCoverage
    const rad = (s.rotation ?? 0) * Math.PI / 180, ux = Math.cos(rad), uy = Math.sin(rad), sg = v => Math.sign(Math.round(v * 100)) * GS / 2;
    if (s.type === "circle") return { o: s, test: p => count(p.x - s.x, p.y - s.y) <= s.radius / GS };
    if (s.type === "cone") {
      const o = { x: s.x % GS ? s.x + sg(ux) : s.x, y: s.y % GS ? s.y + sg(uy) : s.y };
      return { o, test: p => { let d = Math.atan2(p.y - o.y, p.x - o.x) - rad; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d) <= Math.PI / 4 + 1e-9 && count(p.x - o.x, p.y - o.y) <= s.radius / GS; } };
    }
    const o = { x: s.x % GS ? s.x - sg(ux) : s.x, y: s.y % GS ? s.y - sg(uy) : s.y };
    return { o, test: p => { const a = (p.x - o.x) * ux + (p.y - o.y) * uy, b = (p.x - o.x) * -uy + (p.y - o.y) * ux + 0.001; return a >= 0 && a <= s.length && b > -s.width / 2 && b <= s.width / 2; } };
  };
  class Doc {
    constructor(data) { Object.assign(this, structuredClone(data)); this.tokens = new Set(); this.polygonTree = { testPoint: p => this.inside(p) }; }
    inside(p) { const s = this.shapes[0]; if (s.type === "rectangle") return p.x > s.x && p.x < s.x + s.width && p.y > s.y && p.y < s.y + s.height;
      const b = s.base, w = b.width * GS, h = b.height * GS, dx = Math.max(b.x - p.x, 0, p.x - b.x - w), dy = Math.max(b.y - p.y, 0, p.y - b.y - h); return Math.hypot(dx, dy) <= s.radius; }
    getCoverage() {
      const s = this.shapes[0]; if (!["circle", "cone", "line"].includes(s.type)) return null;
      const { test } = contains(s), covered = [], keys = new Set();
      for (let i = 0; i < 40; i++) for (let j = 0; j < 60; j++) if (test({ x: (j + 0.5) * GS, y: (i + 0.5) * GS })) { covered.push({ i, j }); keys.add(`${i},${j}`); }
      return { covered, blocked: [], covers: o => keys.has(`${o.i},${o.j}`) };
    }
    updateSource(u) { for (const [k, v] of Object.entries(u)) { const p = k.split("."), last = p.pop(); let o = this; for (const q of p) o = o[q] ??= {}; o[last] = v; } }
    async delete() { M.deleted = this; }
  }
  // Region placeable: its fill, as PF2e's _getCoveredGridSpaceOffsets.
  class RegionObj { constructor(doc) { this.document = doc; doc.object = this; this.visible = true; this.renderFlags = { set: () => { M.refreshed = (M.refreshed ?? 0) + 1; M.paint(); } }; }
    _getCoveredGridSpaceOffsets() { return this.document.getCoverage()?.covered ?? M.flat(this.document); } }
  M.flat = (doc) => { const out = []; for (let i = 0; i < 40; i++) for (let j = 0; j < 60; j++) if (doc.inside({ x: (j + 0.5) * GS, y: (i + 0.5) * GS })) out.push({ i, j }); return out; };
  class Layer { placeRegion(data, options = {}) {
    const doc = new Doc(data), preview = new RegionObj(doc); M.current = preview; M.options = options;
    return new Promise(resolve => { M.finish = (ok) => {
      if (!ok) { M.current = null; M.paint(); return resolve(null); }
      const made = new Doc({ shapes: doc.shapes, flags: doc.flags, name: doc.name });
      Hooks.call("preCreateRegion", made, data, {}, game.user.id);
      const obj = new RegionObj(new Doc({ id: `r${++M.n}`, shapes: made.shapes, flags: made.flags, name: made.name }));
      obj.document.tokens = new Set(canvas.tokens.placeables.map(t => t.document).filter(d => obj.document.inside && !["circle", "cone", "line"].includes(made.shapes[0].type) && obj.document.inside({ x: d.x + d.width * GS / 2, y: d.y + d.height * GS / 2 })));
      canvas.regions.placeables = [obj]; M.current = null; Hooks.callAll("createRegion", obj.document, {}, game.user.id); M.paint(); resolve(obj.document);
    }; }); } }
  M.n = 0;
  CONFIG.Canvas.layers = { regions: { layerClass: Layer } };
  CONFIG.Region = { objectClass: RegionObj, documentClass: Doc };
  canvas.regions = Object.assign(new Layer(), { placeables: [] });
  // Moves the pointer (map px) and the shape as Foundry / PF2e do: kind "drop" moves the origin, "aim" turns it.
  M.move = async (x, y, kind = "drop") => {
    canvas.mousePosition = { x, y };
    if (M.current) { const s = M.current.document.shapes[0]; const o = s.base ?? s;
      if (kind === "aim") s.rotation = Math.atan2(y - s.y, x - s.x) * 180 / Math.PI; else { o.x = x; o.y = y; }
      M.options.onChange?.({ preview: M.current, document: M.current.document, shape: s }); }
    app.view.dispatchEvent(new PointerEvent("pointermove")); await M.wait(40); M.paint();
  };
  M.wait = ms => new Promise(r => setTimeout(r, ms));
  M.key = async (k, target = document.body) => { target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })); await M.wait(40); };
  M.paint = () => {
    under.clear(); under.lineStyle(1, 0x000000, 0.25);
    for (let x = 0; x <= 1280; x += GS) under.moveTo(x, 0).lineTo(x, 800);
    for (let y = 0; y <= 800; y += GS) under.moveTo(0, y).lineTo(1280, y);
    const r = M.current ?? canvas.regions.placeables[0]; if (!r) return;
    under.lineStyle(0);
    for (const { i, j } of r._getCoveredGridSpaceOffsets()) under.beginFill(0x3f8fe0, 0.4).drawRect(j * GS, i * GS, GS, GS).endFill();
  };
  const caster = { uuid: "Actor.caster", alliance: "party", isOfType: () => true };
  const item = { uuid: "Item.spell", system: { range: { value: "60 feet" }, description: { value: "<p><strong>Area</strong> 5-foot radius, 40-foot-tall cylinder</p>" } } };
  window.fromUuidSync = u => (u === "Actor.caster" ? caster : u === "Item.spell" ? item : null);
  canvas.tokens = { placeables: [], controlled: [] };
  M.token = (name, j, i, elevation = 0, o = {}) => {
    const w = o.w ?? 1, doc = { id: name, uuid: `Token.${name}`, name, x: j * GS, y: i * GS, width: w, height: w, depth: 1, elevation, hidden: !!o.hidden, playersCanSeeName: o.named ?? true, actor: o.actor ?? { uuid: `Actor.${name}`, alliance: o.alliance ?? "opposition", isDead: !!o.dead, isOfType: () => true } };
    canvas.tokens.placeables.push({ document: doc, visible: o.visible ?? true });
    if (!doc.hidden && o.visible !== false) { const g = new PIXI.Graphics(); g.beginFill(doc.actor.alliance === "party" ? 0x2a7f7f : 0x8e2f2f).lineStyle(2, 0x111111).drawCircle(doc.x + w * GS / 2, doc.y + w * GS / 2, w * GS * 0.44).endFill(); toks.addChild(g);
      const t = new PIXI.Text(`${name}${elevation ? `\n${elevation} ft` : ""}`, { fontFamily: "sans-serif", fontSize: 12, fill: 0xffffff, align: "center", stroke: 0, strokeThickness: 3 }); t.anchor.set(0.5); t.position.set(doc.x + w * GS / 2, doc.y + w * GS / 2); toks.addChild(t); }
    return doc;
  };
  M.reset = () => { canvas.tokens.placeables.length = 0; toks.removeChildren(); canvas.regions.placeables = []; };
  M.caster = (j, i, el = 0, o = {}) => M.token("Kael", j, i, el, { actor: caster, alliance: "party", ...o });
  M.data = (areaShape, shape, name = "Fireball") => ({ name, shapes: [shape], flags: { pf2e: { areaShape, origin: { actor: "Actor.caster", uuid: "Item.spell" } } } });
  M.panel = () => { const el = document.querySelector(".lucd20-areaheight"); if (!el) return null; const tx = q => el.querySelector(q)?.textContent ?? "";
    const side = el.querySelector(".ah-side"); return { lbl: tx(".ah-lbl"), z: tx(".ah-z"), count: tx(".ah-count"), side: side.hidden ? null : { head: side.querySelector(".ah-head span").textContent, rows: [...side.querySelectorAll(".ah-row")].map(r => `${r.querySelector(".nm").textContent}|${r.querySelector(".at").textContent}|${r.querySelector(".st").textContent}`), note: side.querySelector(".ah-note")?.textContent ?? "", warn: !!side.querySelector(".ah-note.warn") }, off: [...el.querySelectorAll("button")].map(b => b.disabled) }; };
  if (player) game.user.isGM = false;
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const open = async (gm) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.on("pageerror", e => errors.push(`${e.message} ${e.stack?.split("\n")[1] ?? ""}`));
    page.on("console", m => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
    await page.goto(`http://localhost:8765/index.html?${gm ? "gm=1&" : ""}system=pf2e`);
    await page.waitForFunction(() => window.__done, null, { timeout: 15000 });
    await page.evaluate(setup, { GS, player: !gm });
    // The feature starts with the mocks in place.
    await page.evaluate(async () => {
      document.querySelector("#settings, .window-app, .application")?.remove();
      const set = (k, v) => game.settings.set("lucd20-automations", k, v);
      await set("pf2eAreas_reach", false); await set("pf2eAreas_enabled", false); await set("pf2eAreas_enabled", true);
      foundry.applications.api.DialogV2.wait = async () => null;
    });
    return page;
  };
  const page = await open(true);

  // The rules, without the interface.
  const g = await page.evaluate(async ({ GS }) => {
    const A = await import("/modules/lucd20-automations/scripts/systems/pf2e/area-height.js"), out = {};
    const Doc = CONFIG.Region.documentClass, c = o => ({ x: (o.j + 0.5) * GS, y: (o.i + 0.5) * GS });
    const doc = (type, shape) => new Doc({ shapes: [shape], flags: { pf2e: { areaShape: type } } });
    const flat = d => d.getCoverage()?.covered ?? M.flat(d);
    const low = (d, h, k = 0) => { const st = A.areaState(d.shapes[0], d.flags.pf2e.areaShape, h, GS); return flat(d).filter(o => A.covers(st, c(o), k)).length; };
    // On its own level an area is exactly PF2e's squares, whatever its size or direction.
    const same = [];
    for (let r = 1; r <= 12; r++) same.push(["burst", doc("burst", { type: "circle", x: 20 * GS, y: 20 * GS, radius: r * GS })]);
    for (let r = 1; r <= 12; r++) same.push(["emanation", doc("emanation", { type: "emanation", radius: r * GS, base: { x: 20 * GS, y: 20 * GS, width: 2, height: 2 } })]);
    for (const rot of [0, 45, 90, 135, 180, 225, 270, 315]) for (const [x, y] of [[20, 20], [20, 20.5], [20.5, 20], [20.5, 20.5]]) for (const r of [3, 6, 12]) same.push(["cone", doc("cone", { type: "cone", x: x * GS, y: y * GS, radius: r * GS, angle: 90, rotation: rot })]);
    for (const rot of [0, 25, 45, 90, 200]) same.push(["line", doc("line", { type: "line", x: 20 * GS, y: 20.5 * GS, length: 12 * GS, width: GS, rotation: rot })]);
    out.differ = same.filter(([, d]) => low(d, { z: 0 }) !== flat(d).length).map(([n, d]) => `${n} ${JSON.stringify(d.shapes[0])}`);
    out.below = same.filter(([n, d]) => n === "burst" && low(d, { z: 0 }, -1) !== flat(d).length).length;
    out.burst = [0, 1, 2, 3, 4, 5].map(z => low(same[3][1], { z }));
    out.counts = [A.count(1, 1), A.count(2, 2), A.count(3, 1, 2), A.count(4, 4, 4)];
    out.tall = ["5-foot radius, 80-foot-tall cylinder", "5-foot radius, 40-foot tall cylinder", "10 feet high", "20-foot burst"].map(A.tallInText);
    out.layers = [{ width: 3, height: 3, depth: 1 }, { width: 0.5, height: 0.5, depth: 0.5 }, { width: 1, height: 1, depth: 2 }].map(A.layersOf);
    // The side view never contradicts the rules: a hit touches the area, a miss doesn't.
    let bad = 0, n = 0;
    for (const [type, d] of [same[3], same[15], same[32], same[33], ["cube", doc("cube", { type: "rectangle", x: 20 * GS, y: 20 * GS, width: 4 * GS, height: 4 * GS })]]) for (const z of [0, 3]) for (const slope of type === "cone" ? [0, -0.5] : [0]) {
      const st = A.areaState(d.shapes[0], type, { z, slope }, GS);
      for (const o of flat(d)) for (const k of [0, 2, 5, 9]) {
        const v = A.verdict(st, { z: k, size: 1, centers: [c(o)] }), [b] = A.sideBoxes(st, [{ name: "x", z: k, size: 1, w: 1, ...v }]);
        n++; if (A.slice(st, b.x, k) !== (v.status === "hit")) bad++;
      }
    }
    out.side = [bad, n];
    out.nan = same.slice(0, 40).some(([t, d]) => A.sideViewHtml(A.areaState(d.shapes[0], t, { z: 2, slope: t === "cone" ? -0.3 : 0 }, GS), { words: { up: z => `${z}`, more: String } }).includes("NaN"));
    return out;
  }, { GS });
  console.log(JSON.stringify(g));
  assert.deepStrictEqual(g.differ, [], "on its own level an area covers exactly PF2e's squares");
  assert.strictEqual(g.below, 0, "a burst's lower middle layer too");
  assert.deepStrictEqual(g.counts, [1, 3, 4, 7], "PF2e's distances");
  assert.ok(g.burst[0] === g.burst[1] && g.burst[1] > g.burst[2] && g.burst[2] > g.burst[3] && g.burst[4] > 0 && g.burst[5] === 0, `a 20-ft burst covers less ground the higher it is (${g.burst})`);
  assert.deepStrictEqual(g.tall, [80, 40, 10, null]);
  assert.deepStrictEqual(g.layers, [3, 1, 2], "a Huge creature is 3 squares tall though its depth is 1");
  assert.ok(g.side[0] / g.side[1] < 0.02, `the picture agrees with the rules (${g.side})`);
  assert.strictEqual(g.nan, false);

  // A burst, raised with E.
  const b = await page.evaluate(async ({ GS }) => {
    const out = {}, ar = await import("/modules/lucd20-automations/scripts/systems/pf2e/area.js");
    M.caster(3, 6); M.token("Goblin", 9, 4); M.token("Ogre", 11, 7, 0, { w: 2 }); M.token("Harpy", 10, 5, 30); M.token("Ghost", 9, 6, 30, { hidden: true }); M.token("Mira", 8, 7, 0, { alliance: "party" });
    M.done = canvas.regions.placeRegion(M.data("burst", { type: "circle", x: 0, y: 0, radius: 4 * GS }));
    await M.move(10 * GS, 6 * GS);
    out.ground = M.panel(); out.fill0 = M.current._getCoveredGridSpaceOffsets().length;
    const input = document.createElement("input"); document.body.append(input);
    await M.key("e", input); out.typing = M.panel().z; input.remove();
    for (let i = 0; i < 4; i++) await M.key("e");
    out.up4 = M.panel(); out.fill4 = M.current._getCoveredGridSpaceOffsets().length;
    await M.key("q"); document.querySelector("[data-ah='1']").click(); await M.wait(40);
    out.again = M.panel().z;
    return out;
  }, { GS });
  await page.screenshot({ path: path.join(__dirname, "test104-burst.png") });
  const spot = await page.evaluate(() => { const q = s => document.querySelector(`.lucd20-areaheight ${s}`).getBoundingClientRect(), a = q(".ah-bar"), b = q(".ah-side"); return b.left >= a.right && b.right <= innerWidth && b.bottom <= innerHeight; });
  assert.ok(spot, "the side view is beside the bar, off the middle of the map");
  const b2 = await page.evaluate(async ({ GS }) => {
    const out = {}, ar = await import("/modules/lucd20-automations/scripts/systems/pf2e/area.js");
    M.finish(true); const doc = await M.done; await M.wait(80);
    out.flag = doc.flags["lucd20-automations"].height; const pl = await import("/modules/lucd20-automations/scripts/systems/pf2e/area-place.js"); out.gone = !document.querySelector(".lucd20-areaheight") && !pl._test.marks() && !pl._test.session();
    const ids = c => ar._test.chooseTargets(doc, c).map(d => d.id).sort();
    out.enemies = ids({ targets: "enemies" }); out.placedFill = doc.object._getCoveredGridSpaceOffsets().length;
    canvas.tokens.placeables.find(t => t.document.name === "Goblin").document.elevation = 25; out.flown = ids({ targets: "enemies" });
    canvas.tokens.placeables.find(t => t.document.name === "Goblin").document.elevation = 0;
    await game.settings.set("lucd20-automations", "pf2eAreas_height", false); out.off = ids({ targets: "enemies" });
    await game.settings.set("lucd20-automations", "pf2eAreas_height", true);
    const flag = doc.flags["lucd20-automations"]; delete doc.flags["lucd20-automations"]; out.old = ids({ targets: "enemies" }); doc.flags["lucd20-automations"] = flag;
    return out;
  }, { GS });
  console.log(JSON.stringify({ b, b2 }));
  assert.strictEqual(b.ground.z, "ground");
  assert.ok(b.ground.side?.rows.some(r => r === "Harpy|30 ft up|Above"), "a flyer over a burst on the ground is above it");
  assert.ok(b.ground.count === "3 in it · 1 above", b.ground.count);
  assert.strictEqual(b.typing, "ground", "Q and E are left alone while typing");
  assert.strictEqual(b.up4.z, "20 ft up"); assert.strictEqual(b.again, "20 ft up", "Q, then the button");
  assert.ok(b.fill4 < b.fill0 && b.fill4 > 0, "the filled squares shrink");
  assert.ok(b.up4.side.rows.some(r => r === "Harpy|30 ft up|In it") && b.up4.side.rows.some(r => /Goblin.*Below|Mira.*Below/.test(r)), JSON.stringify(b.up4.side.rows));
  assert.ok(!JSON.stringify(b).includes("Ghost"), "a hidden creature isn't hinted at");
  assert.ok(/^Distance 35 of 60 ft \(30 across, 15 up\)$/.test(b.up4.side.note), b.up4.side.note);
  assert.deepStrictEqual(b2.flag, { z: 4, tall: null, slope: 0 });
  assert.strictEqual(b2.gone, true, "the bar and the marks go");
  assert.strictEqual(b2.placedFill, b.fill4, "the placed area keeps its fill");
  assert.ok(b2.enemies.includes("Harpy") && !b2.enemies.includes("Goblin"), "targets: only whom the height reaches");
  assert.ok(b2.flown.includes("Goblin"), "a creature that flies up is in it");
  assert.deepStrictEqual(b2.off, ["Goblin", "Harpy", "Ogre"], "height off: as before");
  assert.deepStrictEqual(b2.old, ["Goblin", "Harpy", "Ogre"], "an area without the flag: as before");

  // A dragon in the air: its cone and line.
  const c = await page.evaluate(async ({ GS }) => {
    const out = {}; M.reset();
    M.caster(1, 5, 30, { w: 2 }); M.token("Knight", 8, 5); M.token("Squire", 4, 5); M.token("Hawk", 9, 6, 30);
    const cone = () => canvas.regions.placeRegion(M.data("cone", { type: "cone", x: 3 * GS, y: 6 * GS, radius: 12 * GS, angle: 90, rotation: 0 }, "Breath Weapon"));
    let done = cone();
    await M.move(3 * GS, 6 * GS); out.start = M.panel();
    M.current.document.shapes[0].rotation = 0; await M.move(12.5 * GS, 5.5 * GS, "none"); 
    return out;
  }, { GS });
  const c2 = await page.evaluate(async ({ GS }) => {
    const out = {};
    // "none" moved the origin (the mock's drop): put it back, pointer kept.
    const s = M.current.document.shapes[0]; Object.assign(s, { x: 3 * GS, y: 6 * GS, rotation: 0 }); await M.wait(20);
    const point = async (x, y) => { canvas.mousePosition = { x, y }; M.options.onChange({ preview: M.current, document: M.current.document, shape: s }); await M.wait(40); M.paint(); };
    await point(12.5 * GS, 5.5 * GS); out.level = M.panel();
    await point(8.5 * GS, 5.5 * GS); out.knight = M.panel();
    M.finish(false); out.cancelled = !document.querySelector(".lucd20-areaheight"); await M.wait(30); out.cancelled = !document.querySelector(".lucd20-areaheight");
    const l = M.data("line", { type: "line", x: 3 * GS, y: 5.5 * GS, length: 12 * GS, width: GS, rotation: 0 }, "Lightning Bolt");
    const done = canvas.regions.placeRegion(l), t = M.current.document.shapes[0];
    const aim = async (x, y) => { canvas.mousePosition = { x, y }; M.options.onChange({ preview: M.current, document: M.current.document, shape: t }); await M.wait(40); M.paint(); };
    await aim(12.5 * GS, 5.5 * GS); out.lineLevel = M.panel();
    await aim(8.5 * GS, 5.5 * GS); out.lineAt = M.panel();
    return out;
  }, { GS });
  await page.screenshot({ path: path.join(__dirname, "test104-line.png") });
  const c3 = await page.evaluate(async () => { await M.key("e"); const up = M.panel(); M.finish(true); return { up }; });
  console.log(JSON.stringify({ c, c2, c3 }));
  assert.strictEqual(c.start.lbl, "Aim at"); assert.strictEqual(c.start.z, "30 ft up", "a flyer's cone starts at its own height");
  assert.ok(c2.level.side.rows.includes("Squire|ground|Below"), "level: the creature right under the dragon is below the cone");
  assert.ok(c2.level.side.rows.some(r => r.startsWith("Knight|ground|")) && c2.level.side.rows.includes("Hawk|30 ft up|In it"));
  assert.ok(c2.knight.side.rows.includes("Knight|ground|In it") && c2.knight.z === "ground", "pointed at the knight: aimed at the ground");
  assert.ok(c2.cancelled, "cancelled: the bar goes");
  assert.ok(c2.lineLevel.side.rows.includes("Knight|ground|Below"), "a level line passes over the knight");
  assert.ok(c2.lineAt.side.rows.includes("Knight|ground|In it") && c2.lineAt.side.rows.includes("Squire|ground|Below"), JSON.stringify(c2.lineAt.side.rows));
  assert.strictEqual(c3.up.z, "5 ft up", "E goes on from the height it was aimed at");

  // An emanation stays at its creature's height; a cylinder stands on the ground, as tall as its spell says.
  const d = await page.evaluate(async ({ GS }) => {
    const out = {}; M.reset(); await M.wait(80);
    M.caster(6, 5, 15); M.token("Goblin", 8, 5); M.token("Bat", 7, 6, 20); M.token("Roc", 5, 4, 60);
    canvas.regions.placeRegion(M.data("emanation", { type: "emanation", radius: 3 * GS, base: { type: "token", x: 0, y: 0, width: 1, height: 1 } }, "Bless"));
    await M.move(6 * GS, 5 * GS); out.on = M.panel(); await M.key("e"); out.still = M.panel().z;
    await M.move(2 * GS, 1 * GS); out.away = M.panel().z; M.finish(false); await M.wait(30);
    canvas.regions.placeRegion(M.data("cylinder", { type: "circle", x: 0, y: 0, radius: 3 * GS }, "Flame Vortex"));
    await M.move(7 * GS, 5 * GS); out.cyl = M.panel(); M.finish(true); await M.wait(80); out.flag = canvas.regions.placeables[0].document.flags["lucd20-automations"].height;
    return out;
  }, { GS });
  console.log(JSON.stringify(d));
  assert.strictEqual(d.on.z, "Kael: 15 ft up"); assert.strictEqual(d.still, "Kael: 15 ft up"); assert.deepStrictEqual(d.on.off, [true, true]);
  assert.ok(d.on.side.rows.includes("Bat|20 ft up|In it") && d.on.side.rows.includes("Roc|60 ft up|Above"), JSON.stringify(d.on.side.rows));
  assert.strictEqual(d.away, "ground", "off its creature it is placed by hand");
  assert.ok(d.cyl.side.rows.includes("Roc|60 ft up|Above") && d.cyl.side.rows.includes("Bat|20 ft up|In it"), JSON.stringify(d.cyl.side.rows));
  assert.strictEqual(d.flag.tall, 8);

  // Switched off: Foundry's own methods back, nothing left on the map.
  const off = await page.evaluate(async ({ GS }) => {
    await game.settings.set("lucd20-automations", "pf2eAreas_enabled", false);
    canvas.regions.placeRegion(M.data("burst", { type: "circle", x: 0, y: 0, radius: 4 * GS })); await M.move(10 * GS, 6 * GS);
    const r = { panel: !!M.panel(), onChange: !!M.options.onChange }; M.finish(false); return r;
  }, { GS });
  assert.deepStrictEqual(off, { panel: false, onChange: false });

  // A player: no unseen creature, no hidden name.
  const pl = await open(false);
  const p = await pl.evaluate(async ({ GS }) => {
    M.caster(3, 6); M.token("Secret Lich", 9, 4, 0, { named: false }); M.token("Stalker", 10, 5, 100, { visible: false }); M.token("Corpse", 9, 7, 0, { dead: true });
    canvas.regions.placeRegion(M.data("burst", { type: "circle", x: 0, y: 0, radius: 4 * GS }));
    await M.move(10 * GS, 6 * GS); await M.key("e"); const out = M.panel(); out.html = document.querySelector(".lucd20-areaheight").innerHTML;
    for (let i = 0; i < 40; i++) document.querySelector("[data-ah='1']").click(); await M.wait(40); out.top = M.panel().z; M.finish(false); return out;
  }, { GS });
  assert.deepStrictEqual(p.side.rows, ["A creature|ground|In it"]);
  assert.ok(!/Lich|Stalker|Corpse/.test(p.html), "neither names nor marks of what the player doesn't see");
  assert.strictEqual(p.top, "100 ft up", "how high it goes doesn't tell of an unseen flyer");

  assert.deepStrictEqual(errors, []);
  console.log("PHASE 104 CHECKS PASSED");
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
