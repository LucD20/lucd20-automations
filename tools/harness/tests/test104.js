const { chromium } = require("playwright");
const assert = require("assert");

/**
 * Phase 104: 13th Age (archmage) — the audit's first batch (PLAN §33.22): writes that land after a while (as in
 * Foundry) with several mooks hit at once, two Apply requests at once, Undo by difference and with the mob's
 * overflow, "N hp or fewer after the damage", and turns stepped back and forward.
 */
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
    const settle = (ms = 80) => new Promise(res => setTimeout(res, ms));
    const wait = ms => new Promise(res => setTimeout(res, ms));
    const registry = {};
    window.fromUuidSync = uuid => registry[uuid];
    CONFIG.ARCHMAGE = { is2e: true };
    CONFIG.statusEffects = [{ id: "vulnerable", name: "Vulnerable" }, { id: "dazed", name: "Dazed" }, { id: "weakened", name: "Weakened" }];
    window.Roll = class { static fromJSON(json) { return Object.assign(new Roll(), JSON.parse(json)); } };
    const rollHTML = (total, natural, cls = "") => {
      const data = natural ? { formula: "d20+8", total, terms: [{ faces: 20, results: [{ result: natural, active: true }] }] }
        : { formula: String(total), total, terms: [{ class: "NumericTerm", number: total }] };
      return '<a class="inline-result ' + cls + '" data-roll="' + encodeURIComponent(JSON.stringify(data)) + '">' + total + '</a>';
    };
    game.user.isActiveGM = true;
    game.users = Object.assign([{ id: "u1", isGM: true }, { id: "p1", isGM: false }], { get(id) { return this.find(u => u.id === id); }, activeGM: null });
    let mid = 0, DELAY = 0;
    game.messages = Object.assign([], { get(id) { return this.find(m => m.id === id); } });
    const mkMsg = d => ({ id: "m" + (++mid), author: { id: "p1" }, isAuthor: false, flags: {}, whisper: [], ...d,
      getFlag(ns, k) { return this.flags[ns]?.[k]; },
      async setFlag(ns, k, v) { if (DELAY) await wait(DELAY); (this.flags[ns] ??= {})[k] = v; },
      async unsetFlag(ns, k) { if (DELAY) await wait(DELAY); delete this.flags[ns]?.[k]; },
      async update(u) { if (DELAY) await wait(DELAY); for (const [k, v] of Object.entries(u)) foundry.utils.setProperty(this, k, v); } });
    window.ChatMessage = { getSpeaker: () => ({}), create: async d => { const m = mkMsg(d); game.messages.push(m); return m; } };
    let eid = 0;
    const mkEffect = (actor, d) => ({ id: "e" + (++eid), active: true, ...structuredClone(d), statuses: new Set(d.statuses ?? []), parent: actor });
    const makeActor = (id, name, attrs, details = {}, statuses = []) => {
      const actor = { id, uuid: "Actor." + id, name, type: "npc",
        system: { attributes: { level: { value: 3 }, ...attrs }, details },
        effects: Object.assign([], { get(i) { return this.find(e => e.id === i); } }),
        get statuses() { return new Set(this.effects.filter(e => e.active).flatMap(e => [...e.statuses])); },
        async update(changes) {
          if (DELAY) await wait(DELAY);
          for (const [k, v] of Object.entries(changes)) {
            if (k === "system.attributes.hp.value" && !("system.attributes.hp.temp" in changes)) {
              const hp = this.system.attributes.hp; let delta = v - hp.value;
              if (delta < 0 && hp.temp) { const used = Math.min(hp.temp, -delta); hp.temp -= used; delta += used; }
              hp.value += delta;
            } else foundry.utils.setProperty(this, k, v);
          }
        },
        async createEmbeddedDocuments(_t, datas) { if (DELAY) await wait(DELAY); return datas.map(d => { const e = mkEffect(this, d); this.effects.push(e); return e; }); },
        async deleteEmbeddedDocuments(_t, ids) { for (const i of ids) this.effects.splice(this.effects.findIndex(e => e.id === i), 1); } };
      for (const s of statuses) actor.effects.push(mkEffect(actor, { name: s, statuses: [s] }));
      registry[actor.uuid] = actor;
      const token = { uuid: "Scene.s.Token." + id, name, actor, hidden: false };
      registry[token.uuid] = token;
      return { actor, token };
    };
    const hpOf = (v, max = 40) => ({ hp: { value: v, max, temp: 0 }, ac: { value: 16 }, pd: { value: 14 }, md: { value: 12 } });
    const hp = a => a.actor.system.attributes.hp.value;
    const A = await import("/modules/lucd20-automations/scripts/systems/archmage/apply.js");
    const S = await import("/modules/lucd20-automations/scripts/core/socket.js");
    const R = await import("/modules/lucd20-automations/scripts/core/registry.js");
    const out = {};
    const scene = { id: "s", tokens: [] };
    const mkToken = (id, name, actorId, x, { hpv = 9, role = "mook", hidden = false } = {}) => {
      const doc = { id, uuid: "Scene.s.Token." + id, name, actorId, actorLink: false, hidden, x, y: 0, parent: scene };
      const actor = { name, uuid: doc.uuid + ".Actor." + actorId, isToken: true, token: doc, effects: Object.assign([], { get() {} }),
        system: { attributes: { level: { value: 1 }, hp: { value: hpv, max: hpv, temp: 0 }, ac: { value: 16 } }, details: { role: { value: role } } },
        statuses: new Set(),
        async update(change) {
          if (DELAY) await wait(DELAY);
          const v = change["system.attributes.hp.value"];
          if (v === undefined || v === this.system.attributes.hp.value) return; // no change: no hook
          this.system.attributes.hp.value = v;
          if (v <= this.system.attributes.hp.max / 2) this.statuses.add("staggered"); else this.statuses.delete("staggered");
          if (v <= 0) this.statuses.add("dead"); else this.statuses.delete("dead");
          Hooks.callAll("updateActor", this, { system: { attributes: { hp: { value: v } } } });
        },
        async toggleStatusEffect(sid, { active }) { if (active) this.statuses.add(sid); else this.statuses.delete(sid); } };
      doc.actor = actor; scene.tokens.push(doc); registry[doc.uuid] = doc; registry[actor.uuid] = actor; return doc;
    };
    const start = async () => { canvas.scene = scene; await game.settings.set(M, "archmageMooks_enabled", false); await game.settings.set(M, "archmageMooks_enabled", true); await settle(); };
    const hps = list => list.map(t => t.actor.system.attributes.hp.value);
    const pc = makeActor("pc", "PC", hpOf(30));
    const attack = (targets, dmg) => { const c = mkMsg({ flags: { archmage: { actor: "Actor.pc", targets: targets.map(t => t.uuid) } }, content:
      '<div class="card-prop"><strong>Attack:</strong> ' + targets.map(() => rollHTML(22, 14)).join(" ") + ' vs. AC</div>'
      + '<div class="card-prop"><strong>Hit:</strong> ' + rollHTML(dmg) + ' damage</div>' }); game.messages.push(c); return c; };
    const cards = () => game.messages.filter(m => m.flags?.[M]?.archmageMooks).map(m => [m.speaker?.alias, m.whisper ?? [], m.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()]);

    const apply = (c, ...indices) => S.executeAsGM("archmageApplyTargets", { messageId: c.id, entries: indices.map(index => ({ index })) });
    const pool = list => hps(list).reduce((a, b) => a + Math.max(0, b), 0);
    let mobs = 0;
    const mob = async (n, opts) => {
      const id = `mob${++mobs}`;
      const list = Array.from({ length: n }, (_, i) => mkToken(`${id}-${i}`, `Goblin (${i + 1})`, id, (i + 1) * 100, opts));
      await start();
      return list;
    };

    // 1. An area attack hits two mooks of one mob of 5 for 15 each: 30 of 45 is dealt, whatever the delay.
    out.area = [];
    for (const delay of [0, 5, 20]) {
      DELAY = 0;
      const g = await mob(5);
      DELAY = delay;
      await apply(attack([g[0], g[1]], 15), 0, 1);
      await settle(delay * 15 + 100);
      out.area.push(pool(g));
      // The same two hits written at once by someone else (the system's damage menu).
      DELAY = 0;
      const h = await mob(5);
      DELAY = delay;
      await Promise.all([h[0], h[1]].map(t => t.actor.update({ "system.attributes.hp.value": -6 })));
      await settle(delay * 25 + 150);
      out.area.push(pool(h));
      // A smaller hit on the next mook while the overflow is on its way to it (4 of its 9, 6 carried over).
      DELAY = 0;
      const k = await mob(2);
      DELAY = delay;
      const first = k[0].actor.update({ "system.attributes.hp.value": -6 });
      const second = wait(delay * 1.5).then(() => k[1].actor.update({ "system.attributes.hp.value": hps(k)[1] - 2 }));
      await Promise.all([first, second]);
      await settle(delay * 25 + 100);
      out.area.push(pool(k));
    }

    // 2. Undo gives the whole mob its hit points back.
    DELAY = 5;
    const u = await mob(4);
    const cu = attack([u[0]], 25);
    await apply(cu, 0);
    out.overflow = hps(u);
    await A.undoTarget(cu.id, 0);
    await settle(100);
    out.overflowUndone = hps(u);

    // The last known HP is old (the base actor was edited; this GM was not the active one): the real HP counts.
    const w = await mob(3);
    for (const t of w) t.actor.system.attributes.hp.value = 12; // no update told for the tokens
    await w[0].actor.update({ "system.attributes.hp.value": -5 });
    await settle(100);
    out.baseEdited = hps(w);
    const x = await mob(3);
    game.user.isActiveGM = false;
    await x[1].actor.update({ "system.attributes.hp.value": 4 });
    game.user.isActiveGM = true;
    await x[0].actor.update({ "system.attributes.hp.value": -2 });
    await settle(100);
    out.takeover = hps(x);

    // 3. A hidden mook's damage stays its own, and no card tells of it.
    const v = await mob(3);
    const lurker = mkToken("lurk", "Goblin (9)", v[0].actorId, 50, { hidden: true });
    await start();
    const told = cards().length;
    await lurker.actor.update({ "system.attributes.hp.value": -11 });
    await settle(100);
    out.hiddenMook = [hps(v), cards().length - told];

    // 4. Two requests at once, a row and "Apply all", the GM and the player: applied once.
    const ogre = makeActor("ogre", "Ogre", hpOf(100, 100));
    const troll = makeActor("troll", "Troll", hpOf(100, 100));
    const c4 = attack([ogre.token, troll.token], 10);
    await Promise.all([apply(c4, 0), apply(c4, 0, 1), apply(c4, 1)]);
    out.together = [hp(ogre), hp(troll)];
    const c5 = attack([ogre.token], 10);
    const twice = await Promise.all([1, 2].map(() => S.executeAsGM("archmageApply", { messageId: c5.id })));
    out.buttonTwice = [hp(ogre), twice.map(x => x.ok), game.messages.filter(m => m.flags[M]?.archmageApplyUndo).length];

    // 5. Undo takes back its own damage only: later damage and healing stay; a second Undo does nothing.
    const c6 = attack([ogre.token], 20), c7 = attack([ogre.token], 5);
    await apply(c6, 0);
    await apply(c7, 0);
    await Promise.all([A.undoTarget(c6.id, 0), A.undoTarget(c6.id, 0)]);
    out.undoFirst = hp(ogre);                  // 90 - 20 - 5 + 20
    await A.undoTarget(c7.id, 0);
    out.undoBoth = hp(ogre);
    ogre.actor.system.attributes.hp.temp = 8;  // 8 of the damage is taken by the temp HP
    const c8 = attack([ogre.token], 20);
    await apply(c8, 0);
    const during = [hp(ogre), ogre.actor.system.attributes.hp.temp];
    await A.undoTarget(c8.id, 0);
    out.temp = [during, [hp(ogre), ogre.actor.system.attributes.hp.temp]];
    const c9 = attack([ogre.token], 20);
    await apply(c9, 0);
    ogre.actor.system.attributes.hp.temp = 0;
    ogre.actor.system.attributes.hp.value = 100; // healed to the maximum since
    await A.undoTarget(c9.id, 0);
    out.notOverMax = hp(ogre);
    out.noHPInFlags = !/"(hp|temp)"/.test(JSON.stringify(c9.flags) + JSON.stringify(c4.flags));
    DELAY = 0;

    // 6. "10 hp or fewer after the damage" in the Hit row is a rider: the attack works on everyone.
    const threshold = await import("/modules/lucd20-automations/scripts/systems/archmage/threshold.js");
    const html = (target, hit, more = "") => ({ content: `<div class="card-prop"><strong>Target:</strong> ${target}</div>
      <div class="card-prop"><strong>Attack:</strong> ${rollHTML(22, 14)} vs. AC</div><div class="card-prop"><strong>Hit:</strong> ${rollHTML(7)} damage${hit}</div>${more}`,
      flags: { archmage: { actor: "Actor.pc", targets: [troll.token.uuid] } } });
    const rider = mkMsg(html("One nearby enemy", ", and a target with 10 hp or fewer after the damage is stunned"));
    out.rider = [threshold.thresholdFor(rider), A.resolveAttack(rider).results.map(x => [x.outcome, x.damage])];
    // The star: the bard's table at the caster's level (3), never the printed number of level 1.
    const at = (...a) => threshold.thresholdFor(mkMsg(html(...a)));
    const feat = t => `<div class="tag tag--feat"><strong>Feat:</strong><div class="description">${t}</div></div>`;
    out.starNoTable = at("One nearby creature with 34* hp or fewer", "");
    await game.settings.set(M, "archmageThreshold_table", "34, 40, 52, 68");
    out.star = at("One nearby creature with 34* hp or fewer", "", feat("Raise your level by 1 for the spell's hit point threshold."));
    out.trigger = at("The triggering enemy", "", `<div class="card-prop"><strong>Trigger:</strong> A nearby enemy with 34* hp or fewer misses</div>`);
    out.featOnly = at("The triggering enemy", "", feat("Raise your level by 1 for the spell’s hit point threshold."));
    out.starRider = at("1d3 nearby enemies in a group", ", and dazed if it has 34* hp or fewer after your hit", feat("Raise the hit point threshold of the weakened effect by 5."));
    await game.settings.set(M, "archmageThreshold_table", "");
    out.monster = threshold.thresholdFor(mkMsg({ content: `<div class="card-prop"><strong>Attack:</strong> ${rollHTML(22, 14)} vs. MD (one nearby enemy with 40 hp or fewer)</div>`,
      flags: { archmage: { actor: "Actor.pc", targets: [troll.token.uuid] } } }));
    out.levelRow = threshold.thresholdFor(mkMsg(html("One nearby enemy", "", `<div class="card-prop"><strong>3rd Level Spell:</strong> Target with 52 hp or fewer</div>`)));

    // 7. Turns: each starts and ends once, whatever the GM clicks.
    const { onTurns } = await import("/modules/lucd20-automations/scripts/systems/pf2e/rules.js");
    const order = ["a", "b", "c"].map(id => ({ id, actor: {}, getFlag() {} }));
    const combat = { id: "turns", started: true, round: 0, turn: 0, turns: [...order],
      flags: {}, getFlag() {}, async setFlag() {},
      get combatants() { return Object.assign([...this.turns], { get(id) { return this.find(c => c.id === id); } }); }, get combatant() { return this.turns[this.turn]; } };
    game.combats = [];
    const log = [];
    onTurns({ id: "test", on: (h, fn) => Hooks.on(h, fn) }, { start: c => log.push(`+${c.id}`), end: c => log.push(`-${c.id}`) });
    const go = (round, turn) => { Object.assign(combat, { round, turn }); Hooks.callAll("updateCombat", combat, { round, turn }); return log.splice(0).join(" "); };
    out.turns = { begin: go(1, 0), next: go(1, 1), back: go(1, 0), again: go(1, 1), on: go(1, 2), round: go(2, 0), backRound: go(1, 2), roundAgain: go(2, 0) };
    combat.turns.unshift({ id: "new", actor: {}, getFlag() {} });       // joins above the current one
    out.turns.joined = go(2, 1);
    out.turns.afterJoin = go(2, 2);
    combat.turns.shift();                                  // and leaves: the current one moves up, no update told
    combat.turn = 1;
    out.turns.afterLeave = go(2, 2);
    combat.started = false;
    go(0, 0);
    combat.started = true;
    out.turns.restarted = go(1, 0);
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  assert.deepStrictEqual(errors, []);
  assert.deepStrictEqual(r.area, [15, 15, 1, 15, 15, 1, 15, 15, 1]);
  assert.deepStrictEqual(r.overflow, [0, 0, 2, 9]);
  assert.deepStrictEqual(r.overflowUndone, [9, 9, 9, 9]);
  assert.deepStrictEqual(r.baseEdited, [0, 7, 12]);
  assert.deepStrictEqual(r.takeover, [0, 2, 9]);
  assert.deepStrictEqual(r.hiddenMook, [[9, 9, 9], 0]);
  assert.deepStrictEqual(r.together, [90, 90]);
  assert.deepStrictEqual(r.buttonTwice, [80, [true, false], 1]);
  assert.strictEqual(r.undoFirst, 75);
  assert.strictEqual(r.undoBoth, 80);
  assert.deepStrictEqual(r.temp, [[68, 0], [80, 8]]);
  assert.strictEqual(r.notOverMax, 100);
  assert.strictEqual(r.noHPInFlags, true);
  assert.deepStrictEqual(r.rider, [null, [["hit", 7]]]);
  assert.strictEqual(r.starNoTable, null);
  assert.deepStrictEqual([r.star, r.trigger, r.featOnly], Array(3).fill({ kind: "table", max: 52 }));
  assert.strictEqual(r.starRider, null);
  assert.deepStrictEqual(r.monster, { kind: "number", max: 40 });
  assert.deepStrictEqual(r.levelRow, { kind: "number", max: 52 });
  assert.deepStrictEqual(r.turns, { begin: "+a", next: "-a +b", back: "", again: "", on: "-b +c", round: "-c +a", backRound: "", roundAgain: "",
    joined: "", afterJoin: "-a +b", afterLeave: "-b +c", restarted: "+a" });
  await browser.close();
  console.log("PHASE 104 CHECKS PASSED");
})().catch(e => { console.error(e); process.exit(1); });
