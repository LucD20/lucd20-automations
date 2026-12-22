const { chromium } = require("playwright");
const assert = require("assert");

/** Phase 95: 13th Age (archmage) — Engagement and Opportunity Attacks (PLAN §33). */
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(`${e.message} ${e.stack?.split("\n")[1] ?? ""}`));
  page.on("console", m => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  await page.goto("http://localhost:8765/index.html?gm=1&system=archmage");
  await page.waitForFunction(() => window.__done, null, { timeout: 15000 });
  const r = await page.evaluate(async () => {
    const M = "lucd20-automations";
    const settle = (ms = 60) => new Promise(res => setTimeout(res, ms));
    CONST.GRID_TYPES = { GRIDLESS: 0, SQUARE: 1 };
    CONFIG.ARCHMAGE = { is2e: true };
    game.settings.register("core", "globalInterfaceVolume", { scope: "client", config: false, type: Number, default: 0 });
    game.user.isActiveGM = true;
    const flagged = () => ({ flags: {}, getFlag(ns, k) { return this.flags[ns]?.[k]; }, async setFlag(ns, k, v) { (this.flags[ns] ??= {})[k] = v; } });
    let mid = 0;
    game.messages = Object.assign([], { get(id) { return this.find(m => m.id === id); } });
    window.ChatMessage = { create: async d => { const m = { id: `m${++mid}`, ...flagged(), ...d, flags: d.flags ?? {} }; m.getFlag = flagged().getFlag; m.setFlag = flagged().setFlag; game.messages.push(m); return m; } };
    game.users = Object.assign([{ id: "gm", isGM: true }, { id: "p1", isGM: false }], { get(id) { return this.find(u => u.id === id); } });
    game.user.id = "gm";
    const registry = {};
    window.fromUuidSync = u => registry[u];

    const combatants = [];
    const token = (id, name, col, row, disposition, { hp = 20, statuses = [], hidden = false, visible = true, owner = null, items = [], type = "npc" } = {}) => {
      const actor = { name, type, uuid: `Actor.${id}`, statuses: new Set(statuses), items, system: { attributes: { hp: { value: hp } } },
        testUserPermission: u => u.id === owner };
      const c = { id: `c-${id}`, tokenId: id, defeated: false, ...flagged() };
      combatants.push(c);
      const doc = { id, uuid: `Scene.s.Token.${id}`, name, displayName: 50, actor, x: col * 100, y: row * 100, width: 1, height: 1, disposition, hidden, combatant: c };
      const t = { id, name, actor, visible, document: doc, setTarget() { window.__targeted = id; } };
      doc.object = t;
      registry[doc.uuid] = doc;
      return t;
    };
    const claw = { type: "action", name: "Claw", async roll() { window.__rolled = "Claw"; Hooks.callAll("createChatMessage", window.__clawCard = { id: "claw", isAuthor: true, flags: { archmage: { actor: "Actor.orc" } }, async setFlag(ns, k, v) { (this.flags[ns] ??= {})[k] = v; } }); } };
    const bow = { type: "action", name: "R: Shortbow", system: { range: { value: "" } } };
    const hero = token("hero", "Hero", 2, 2, 1, { type: "character", owner: "p1" });
    const orc = token("orc", "Orc", 3, 2, -1, { items: [bow, claw] });          // engaged with the hero
    const stunned = token("stun", "Stunned Orc", 2, 3, -1, { statuses: ["stunned"] });
    const unseen = token("unseen", "Unseen Orc", 1, 2, -1, { visible: false, hidden: true });
    const far = token("far", "Far Orc", 6, 2, -1);
    const scene = { id: "s" };
    for (const t of [hero, orc, stunned, unseen, far]) t.document.parent = scene;
    Object.assign(canvas, { ready: true, scene, grid: { size: 100, type: 1 }, interface: new PIXI.Container(),
      tokens: { placeables: [hero, orc, stunned, unseen, far], get(id) { return this.placeables.find(t => t.id === id); } } });
    canvas.controls = canvas.interface;
    game.combat = { started: true, round: 1, turn: 0, combatants: Object.assign(combatants, { get(id) { return this.find(c => c.id === id); } }), ...flagged() };
    game.combat.combatant = combatants[0]; // the hero's turn
    await game.settings.set(M, "archmageEngagement_enabled", false);
    await game.settings.set(M, "archmageEngagement_enabled", true);

    const mod = await import("/modules/lucd20-automations/scripts/systems/archmage/engagement.js");
    const marks = () => (canvas.interface.children.at(-1)?.children.length ?? 0) / 3;
    const plan = async (path, asGM = true) => {
      game.user.isGM = asGM;
      await mod._test.onPath(hero, { result: path.map(([c, rr, action = "walk"]) => ({ x: c * 100, y: rr * 100, action })) });
      game.user.isGM = true;
      return marks();
    };
    const out = {};
    out.engaged = mod.engagedWith(hero).map(t => t.name).sort();
    out.away = await plan([[2, 2], [2, 1], [2, 0]]);        // leaves the Orc and the hidden Orc (the stunned one can't)
    out.awayPlayer = await plan([[2, 2], [2, 1], [2, 0]], false);
    out.slide = await plan([[2, 2], [2, 1]]);                // still next to the Orc at (2,1): no provocation from it
    out.teleport = await plan([[2, 2], [2, 0, "blink"]]);
    // Elevation, 5 ft squares: one up is still next to it, two aren't; up out of reach is a move away.
    canvas.grid.distance = 5;
    const at = (doc, el) => { doc.elevation = el; const names = mod.engagedWith(hero).map(t => t.name); doc.elevation = 0; return names.includes("Orc"); };
    out.height = [0, 5, 10, -10].map(el => at(orc.document, el));
    orc.document.width = orc.document.height = 2; // two squares tall: reaches down only from its feet, up from its top
    out.tall = [at(hero.document, 10), at(hero.document, 15), at(orc.document, 10)];
    orc.document.width = orc.document.height = 1;
    const fly = (...points) => mod.provokedAlong(hero, { x: 200, y: 200, elevation: points[0][2] }, points.slice(1).map(([c, rr, elevation]) => ({ x: c * 100, y: rr * 100, elevation, action: "fly" }))).has(orc);
    out.fly = [fly([2, 2, 0], [2, 2, 5]), fly([2, 2, 0], [2, 2, 10]), fly([2, 2, 20], [5, 2, 20], [5, 0, 20]), fly([2, 2, 20], [2, 2, 0], [2, 0, 0]), fly([2, 2, 0], [2, 1, undefined], [2, 0, undefined])];
    out.pastFar = await plan([[2, 2], [2, 1], [5, 1], [5, 0]]); // passes next to the Far Orc and leaves it too
    mod._test.clear();

    // The move happens: a card to the Orc's controllers (the GM), once per turn.
    const move = path => mod._test.onMoveToken(hero.document, { origin: { x: 200, y: 200 }, passed: { waypoints: path.map(([c, rr]) => ({ x: c * 100, y: rr * 100, action: "walk" })) } }, {});
    move([[3, 1], [3, 0]]);
    await settle();
    const cards = () => game.messages.filter(m => m.flags[M]?.amOpportunity);
    out.cards = cards().map(m => [m.speaker.alias, m.whisper, m.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()]);
    move([[3, 1], [3, 0]]);
    await settle();
    out.again = cards().length;

    // The card's Attack button: targets the hero, rolls the Orc's first melee action (not the bow), marks it no-trigger.
    const card = cards().find(m => m.speaker.alias === "Orc");
    const el = document.createElement("div");
    el.innerHTML = card.content;
    Hooks.callAll("renderChatMessageHTML", card, el);
    el.querySelector('[data-lucd20-oa="attack"]').click();
    await settle();
    out.attack = [window.__rolled, window.__targeted, card.flags[M].amOpportunity.done];
    out.noTrigger = !!window.__clawCard.flags[M]?.noTrigger;

    // Next turn: the hero shoots while engaged → the Orc may attack (ranged provokes in 2e); a close-quarters spell does not.
    game.combat.turn = 1;
    const shot = { uuid: "Item.shot", type: "power", name: "Ranged Basic Attack", system: { range: { value: "Ranged attack" } } };
    const cq = { uuid: "Item.cq", type: "power", name: "Shocking Grasp", system: { range: { value: "Close-quarters spell" } } };
    registry["Item.shot"] = shot; registry["Item.cq"] = cq;
    await mod._test.onMessage({ speaker: { token: "hero" }, flags: { archmage: { item: "Item.cq" } } });
    out.afterCQ = cards().length;
    await mod._test.onMessage({ speaker: { token: "hero" }, flags: { archmage: { item: "Item.shot" } } });
    out.afterRanged = cards().length;
    out.rangedText = cards().at(-1).content.includes("attacked at range");

    // A successful disengage frees the hero from the Orc for this turn.
    game.combat.turn = 2;
    await mod._test.onMessage({ speaker: { token: "hero" }, content: "<h3>Disengage</h3>", rolls: [{ total: 13 }] });
    out.disengaged = combatants[0].flags[M]?.amDisengaged?.from;
    out.afterDisengage = await plan([[2, 2], [2, 1], [2, 0]]);
    mod._test.clear();

    // The hint before the check: a player hears only of the enemies they can see.
    const said = [];
    const info = ui.notifications.info;
    ui.notifications.info = t => said.push(Number(String(t).match(/\d+/)?.[0]));
    CONFIG.Actor = { documentClass: class { rollDisengage() {} } };
    await game.settings.set(M, "archmageEngagement_enabled", false);
    await game.settings.set(M, "archmageEngagement_enabled", true);
    const roller = Object.assign(new CONFIG.Actor.documentClass(), { getActiveTokens: () => [canvas.tokens.placeables.find(t => t.id === "hero")] });
    roller.rollDisengage();
    game.user.isGM = false;
    roller.rollDisengage();
    game.user.isGM = true;
    ui.notifications.info = info;
    out.hint = said;

    // Off: nothing.
    await game.settings.set(M, "archmageEngagement_enabled", false);
    out.off = (Hooks._h.lucd20MovementPath ?? []).length;
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  assert.deepStrictEqual(errors, []);
  assert.deepStrictEqual(r.engaged, ["Orc", "Stunned Orc", "Unseen Orc"]);
  assert.strictEqual(r.away, 2, "the Orc and the hidden Orc (GM)");
  assert.strictEqual(r.awayPlayer, 1, "a player is not shown the hidden Orc");
  assert.strictEqual(r.slide, 0);
  assert.strictEqual(r.teleport, 0);
  assert.strictEqual(r.pastFar, 3);
  assert.strictEqual(r.cards.length, 2, "the Orc and the hidden Orc");
  const orcCard = r.cards.find(c => c[0] === "Orc");
  assert.deepStrictEqual(orcCard.slice(0, 2), ["Orc", ["gm"]]);
  assert.ok(/Orc may make an opportunity attack against Hero, who moved away/.test(orcCard[2]));
  assert.strictEqual(r.again, 2, "once per pair per turn");
  assert.deepStrictEqual(r.height, [true, true, false, false]);
  assert.deepStrictEqual(r.tall, [true, false, false]);
  assert.deepStrictEqual(r.fly, [false, true, false, true, true]);
  assert.deepStrictEqual(r.attack, ["Claw", "hero", true]);
  assert.strictEqual(r.noTrigger, true);
  assert.strictEqual(r.afterCQ, 2);
  assert.strictEqual(r.afterRanged, 4, "the Orc and the hidden Orc (the stunned one can't)");
  assert.strictEqual(r.rangedText, true);
  assert.deepStrictEqual(r.disengaged?.sort(), ["orc", "stun", "unseen"]);
  assert.strictEqual(r.afterDisengage, 0);
  assert.deepStrictEqual(r.hint, [3, 2], "the hidden one is not counted for the player");
  assert.strictEqual(r.off, 0);
  await browser.close();
  console.log("PHASE 95 CHECKS PASSED");
})().catch(e => { console.error(e); process.exit(1); });
