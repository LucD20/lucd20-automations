const { chromium } = require("playwright");
const assert = require("assert");

/** v0.99.0 (PLAN §32 D12): D&D 4e sustain reminder: remembered on use, a line at the end of later turns,
 *  End removes the power's effects and areas (by time and origin / user). */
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
    const settle = (ms = 40) => new Promise(res => setTimeout(res, ms));
    foundry.utils.randomID ??= () => Math.random().toString(36).slice(2, 18);
    foundry.utils.escapeHTML ??= v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
    await game.settings.set(M, "dnd4eSustain_enabled", true);
    await settle();
    const mkActor = (name) => {
      const a = { name, uuid: `Actor.${name}`, isOwner: true, flags: {}, effects: [], testUserPermission: () => true,
        getFlag(scope, k) { return this.flags[scope]?.[k]; },
        async setFlag(scope, k, v) { (this.flags[scope] ??= {})[k] = v; },
        async unsetFlag(scope, k) { delete this.flags[scope]?.[k]; },
        async deleteEmbeddedDocuments(type, ids) { this.effects = this.effects.filter(e => !ids.includes(e.id)); } };
      return a;
    };
    const shaman = mkActor("Goblin Shaman"), hero = mkActor("Hero");
    const t0 = Date.now();
    const scene = { tokens: { contents: [{ actor: shaman }, { actor: hero }] }, regions: { contents: [] }, templates: { contents: [] },
      async deleteEmbeddedDocuments(kind, ids) { this.regions.contents = this.regions.contents.filter(d => !ids.includes(d.id)); } };
    canvas.scene = scene;
    const combatant = { id: "c1", actor: shaman };
    game.combat = { started: true, round: 1, turn: 0, combatants: { get: id => (id === "c1" ? combatant : null), [Symbol.iterator]: function* () { yield combatant; } } };
    const posted = [];
    window.ChatMessage = { getSpeaker: () => ({}), create: async d => { posted.push(d); return d; } };
    game.users = Object.assign([{ id: game.user.id, isGM: true }], { get(id) { return this.find(u => u.id === id); }, get activeGM() { return { isSelf: true }; } });
    window.fromUuidSync = u => (u === shaman.uuid ? shaman : null);
    const s = await import(`/modules/${M}/scripts/systems/dnd4e/sustain.mjs`);
    const out = {};
    out.detect = [
      s.sustainOf({ system: { sustain: { actionType: "minor" } } }),
      s.sustainOf({ system: { description: { value: "<p><b>Sustain Minor:</b> the cloud persists.</p>" } } }),
      s.sustainOf({ system: { description: { value: "<p>Sustentar Mínima: a nuvem continua.</p>" } } }),
      s.sustainOf({ system: { sustain: { actionType: "none" }, description: { value: "Hit: 1d6." } } })
    ];
    const hex = { name: "Hex Cloud", uuid: "Item.hex", actor: shaman, system: { sustain: { actionType: "minor" } } };
    await s.onUsePower(hex);
    out.stored = (shaman.flags[M]?.sustain ?? []).map(x => [x.name, x.action, x.turn]);
    // What the power made (in the window, by the shaman), and things it didn't.
    hero.effects.push({ id: "e1", origin: shaman.uuid, _stats: { createdTime: t0 + 500 } }, { id: "e2", origin: "Actor.Other", _stats: { createdTime: t0 + 500 } }, { id: "e3", origin: shaman.uuid, _stats: { createdTime: t0 + 10 * 60 * 1000 } });
    scene.regions.contents.push({ id: "r1", _stats: { createdTime: t0 + 800, lastModifiedBy: game.user.id } }, { id: "r2", _stats: { createdTime: t0 + 800, lastModifiedBy: "someoneElse" } });
    // End of the same turn: nothing yet. End of the next turn: one line.
    await s._test.onTurnChange(game.combat, { combatantId: "c1", round: 1, turn: 0 });
    out.sameTurn = posted.length;
    await s._test.onTurnChange(game.combat, { combatantId: "c1", round: 2, turn: 0 });
    out.nextTurn = posted.map(p => p.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
    const id = posted[0]?.flags?.[M]?.sustain?.id;
    out.end = await s._test.endSustain({ actor: shaman.uuid, id }, game.user.id);
    out.leftEffects = hero.effects.map(e => e.id);
    out.leftRegions = scene.regions.contents.map(d => d.id);
    out.forgotten = (shaman.flags[M]?.sustain ?? []).length;
    return out;
  });
  console.log(JSON.stringify(r));
  assert.deepStrictEqual(r.detect, ["minor", "minor", "minor", null], "sustain read from the field and the text (English, Portuguese)");
  assert.deepStrictEqual(r.stored.map(x => x.slice(0, 2)), [["Hex Cloud", "minor"]], "remembered on use");
  assert.strictEqual(r.sameTurn, 0, "no line at the end of the turn it was used");
  assert.ok(r.nextTurn.length === 1 && /Goblin Shaman/.test(r.nextTurn[0]) && /Hex Cloud/.test(r.nextTurn[0]), "a line at the end of the next turn");
  assert.deepStrictEqual([r.end.effects, r.end.areas], [1, 1], "End removes the power's effect and area");
  assert.deepStrictEqual(r.leftEffects, ["e2", "e3"], "not other creatures' effects, not later ones");
  assert.deepStrictEqual(r.leftRegions, ["r2"], "not another user's area");
  assert.strictEqual(r.forgotten, 0, "forgotten after End");
  assert.deepStrictEqual(errors, [], "no page errors");
  console.log("PHASE 90 CHECKS PASSED");
  await browser.close();
})().catch(err => { console.error(err); process.exit(1); });
