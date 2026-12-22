const { chromium } = require("playwright");
const assert = require("assert");

/** Phase 97: 13th Age (archmage) — Rally, Combat Assist, Fight in Spirit. */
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
    const out = {};
    CONFIG.ARCHMAGE = { is2e: true };
    game.user.isActiveGM = true;
    const registry = {};
    window.fromUuidSync = u => registry[u];
    const flagged = o => Object.assign(o, { getFlag(ns, k) { return this.flags?.[ns]?.[k]; }, async setFlag(ns, k, v) { ((this.flags ??= {})[ns] ??= {})[k] = v; } });
    let mid = 0;
    game.messages = Object.assign([], { get(id) { return this.find(m => m.id === id); } });
    window.ChatMessage = { getSpeaker: ({ token }) => ({ token: token?.id, actor: token?.actor?.id }), create: async d => { const m = flagged({ id: `m${++mid}`, flags: {}, whisper: [], ...d }); game.messages.push(m); return m; } };
    window.__dice = [];
    window.Roll = class {
      constructor(f) { this.formula = f; }
      async evaluate() { this.total = window.__dice.shift() ?? 10; this.dice = [{ faces: 20 }]; return this; }
    };
    const warnings = [];
    ui.notifications = { warn: m => warnings.push(m), error: m => warnings.push(m), info: () => {} };
    let eid = 0;
    const mk = (id, name, { statuses = [], hp = 30 } = {}) => {
      const actor = { id, uuid: `Actor.${id}`, name, type: "character", statuses: new Set(statuses), isOwner: true, effects: [], recoveries: 0,
        system: { attributes: { hp: { value: hp, max: 30 }, saves: { bonus: 0 } } },
        async rollRecovery() { this.recoveries++; },
        async createEmbeddedDocuments(t, list) { for (const e of list) this.effects.push({ id: `e${++eid}`, ...e }); },
        async deleteEmbeddedDocuments(t, ids) { this.effects = this.effects.filter(e => !ids.includes(e.id)); } };
      const doc = { id, uuid: `Scene.s.Token.${id}`, name, actor, hidden: false };
      const t = { id, name, actor, document: doc };
      doc.object = t;
      registry[doc.uuid] = doc;
      return t;
    };
    const rogue = mk("rogue", "Rogue");
    const paladin = mk("pal", "Paladin");
    const dead = mk("dead", "Wizard", { statuses: ["dead"], hp: -20 });
    canvas.tokens = { controlled: [rogue], placeables: [rogue, paladin, dead], get(id) { return this.placeables.find(t => t.id === id); } };
    const combatants = [rogue, paladin, dead].map(t => flagged({ id: `c${t.id}`, tokenId: t.id, actor: t.actor, flags: {} }));
    game.combat = flagged({ id: "cb", started: true, round: 1, flags: {}, combatants });
    game.user.targets = new Set();
    game.user.id ??= "u1";
    game.users = Object.assign([game.user], { get(id) { return this.find(u => u.id === id); } });
    await game.settings.set(M, "archmageRally_enabled", false);
    await game.settings.set(M, "archmageRally_enabled", true);
    const R = await import("/modules/lucd20-automations/scripts/systems/archmage/rally.js");
    const text = () => game.messages.at(-1).content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

    // Rally: the first is free; the second needs 11+ (rolls 7: fails); again this round: refused; next round 14: made.
    await R._test.onRally();
    out.first = [rogue.actor.recoveries, text()];
    window.__dice = [7];
    await R._test.onRally();
    out.failed = [rogue.actor.recoveries, text(), combatants[0].flags[M].amRally];
    await R._test.onRally();
    out.retry = warnings.at(-1);
    game.combat.round = 2;
    window.__dice = [14];
    await R._test.onRally();
    out.second = [rogue.actor.recoveries, text()];

    // The character sheet reads the same record and rallies through it.
    out.state = R.rallyState(rogue.actor);
    combatants[0].token = rogue.document;
    window.__dice = [5];
    out.viaSheet = [await R.rallyActor(rogue.actor), rogue.actor.recoveries, R.rallyState(rogue.actor)];
    out.notInFight = [R.rallyState({ uuid: "Actor.x" }), await R.rallyActor({ uuid: "Actor.x" })];

    // Combat assist: no target → warning; the Paladin targeted → +2 attack effect; a second → refused.
    await R._test.onAssist();
    out.noTarget = warnings.at(-1);
    game.user.targets = new Set([paladin]);
    await R._test.onAssist();
    out.assist = [paladin.actor.effects.map(e => [e.name, e.changes[0].key, e.changes[0].value]), text()];
    await R._test.onAssist();
    out.again = warnings.at(-1);
    // A card without a d20 keeps it; the Paladin's attack card spends it.
    await R._test.spendAssistOn({ speaker: { token: "pal" }, content: "<p>Recovery: 12</p>", rolls: [], flags: {} });
    out.kept = paladin.actor.effects.length;
    await R._test.spendAssistOn({ speaker: { token: "pal" }, content: `<a class="inline-result" data-roll="${encodeURIComponent(JSON.stringify({ terms: [{ faces: 20 }] }))}">17</a>`, flags: { archmage: {} } });
    out.spent = paladin.actor.effects.length;
    // takeAssist (Turn Automation saves): +2 once.
    await R._test.assist({ fromUuid: rogue.document.uuid, toUuid: paladin.document.uuid }, game.user.id);
    out.take = [await R.takeAssist(paladin.actor), await R.takeAssist(paladin.actor)];

    // Fight in spirit: the player whose Wizard is dead. First use: +2; again this round: refused; another round: +1.
    game.user.isGM = false;
    game.user.character = dead.actor;
    out.canDead = R.canFightInSpirit();
    game.user.character = rogue.actor;
    out.canAlive = R.canFightInSpirit();
    game.user.character = dead.actor;
    window.__dialogMode = "ac";
    await R._test.onSpirit();
    out.spirit1 = [paladin.actor.effects.map(e => [e.changes[0].key, e.changes[0].value]), text()];
    await R._test.onSpirit();
    out.spiritAgain = warnings.at(-1);
    game.combat.round = 3;
    await R._test.sweep(game.combat);
    out.swept = paladin.actor.effects.length;
    window.__dialogMode = "attack";
    await R._test.onSpirit();
    out.spirit2 = paladin.actor.effects.map(e => [e.changes[0].key, e.changes[0].value]);
    await R._test.sweep(game.combat, { all: true });
    out.ended = paladin.actor.effects.length;
    game.user.isGM = true;
    delete window.__dialogMode;
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  assert.deepStrictEqual(errors, []);
  assert.strictEqual(r.first[0], 1);
  assert.ok(/First rally this battle/.test(r.first[1]), r.first[1]);
  assert.strictEqual(r.failed[0], 1);
  assert.ok(/Rally save: 7, failed/.test(r.failed[1]), r.failed[1]);
  assert.deepStrictEqual(r.failed[2], { count: 1, failRound: 1 });
  assert.ok(/try again next round/.test(r.retry), r.retry);
  assert.strictEqual(r.second[0], 2);
  assert.ok(/Rally save: 14 \(11\+\), made.*Rallies this battle: 2/.test(r.second[1]), r.second[1]);
  assert.deepStrictEqual(r.state, { count: 2, free: false, failedThisRound: false });
  assert.deepStrictEqual(r.viaSheet, [true, 2, { count: 2, free: false, failedThisRound: true }]);
  assert.deepStrictEqual(r.notInFight, [null, false]);
  assert.ok(/Target one ally/.test(r.noTarget));
  assert.deepStrictEqual(r.assist[0], [["Combat Assist (Rogue)", "system.attributes.attackMod.value", "2"]]);
  assert.ok(/Paladin gets \+2/.test(r.assist[1]), r.assist[1]);
  assert.ok(/already has a combat assist/.test(r.again));
  assert.strictEqual(r.kept, 1);
  assert.strictEqual(r.spent, 0);
  assert.deepStrictEqual(r.take, [2, 0]);
  assert.strictEqual(r.canDead, true);
  assert.strictEqual(r.canAlive, false);
  assert.deepStrictEqual(r.spirit1[0], [["system.attributes.ac.value", "2"]]);
  assert.ok(/Paladin gets \+2 to AC/.test(r.spirit1[1]), r.spirit1[1]);
  assert.ok(/already fought in spirit/.test(r.spiritAgain));
  assert.strictEqual(r.swept, 0);
  assert.deepStrictEqual(r.spirit2, [["system.attributes.attackMod.value", "1"]]);
  assert.strictEqual(r.ended, 0);
  await browser.close();
  console.log("PHASE 97 CHECKS PASSED");
})().catch(e => { console.error(e); process.exit(1); });
