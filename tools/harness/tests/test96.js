const { chromium } = require("playwright");
const assert = require("assert");

/** Phase 96: 13th Age (archmage) — Conditions: shocked, hindered, stunned, charmed, stuck, confused, invisible, shooting into melee. */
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
    const out = {};
    CONST.GRID_TYPES = { GRIDLESS: 0, SQUARE: 1 };
    CONFIG.ARCHMAGE = { is2e: true };
    game.user.isActiveGM = true;
    const registry = {};
    window.fromUuidSync = u => registry[u];
    game.users = Object.assign([{ id: "u1", isGM: true }, { id: "p1", isGM: false }], { get(id) { return this.find(u => u.id === id); } });
    let mid = 0;
    const expand = v => {
      // As Foundry: keys with dots become nested objects (PLAN §26.6).
      if (Array.isArray(v)) return v.map(expand);
      if (!v || typeof v !== "object") return v;
      const o = {};
      for (const [k, x] of Object.entries(v)) foundry.utils.setProperty(o, k, expand(x));
      return o;
    };
    const flagged = o => Object.assign(o, { getFlag(ns, k) { return this.flags?.[ns]?.[k]; }, async setFlag(ns, k, v) { ((this.flags ??= {})[ns] ??= {})[k] = expand(v); } });
    game.messages = Object.assign([], { get(id) { return this.find(m => m.id === id); } });
    window.ChatMessage = { getSpeaker: () => ({}), create: async d => { const m = flagged({ id: `m${++mid}`, author: { id: "u1" }, flags: {}, whisper: [], ...d }); game.messages.push(m); return m; } };
    window.__dice = [];
    window.Roll = class {
      constructor(f) { this.formula = f; }
      async evaluate() { this.total = window.__dice.shift() ?? 10; this.terms = [{ faces: 20, results: [{ result: this.total, active: true }] }]; return this; }
      static fromJSON(j) { return Object.assign(new Roll(""), JSON.parse(j)); }
    };
    // The system's item class: roll() and the momentum step the attack text passes through.
    class ItemArchmage {
      constructor(d) { Object.assign(this, d); }
      async _handleFighterMomentum() {}
      async roll() { const copy = { system: { attack: { value: this.system?.attack?.value ?? "" } } }; await this._handleFighterMomentum(copy); window.__rolled = [this.name, copy.system.attack.value]; return true; }
    }
    CONFIG.Item = { documentClass: ItemArchmage };
    window.__confirm = false;
    foundry.applications.api.DialogV2 = { confirm: async o => { window.__asked = o.content; return window.__confirm; } };

    const scene = { id: "s" };
    const mk = (id, name, col, row, disposition, { statuses = [], type = "npc", hp = 20 } = {}) => {
      const actor = { uuid: `Actor.${id}`, name, type, statuses: new Set(statuses), items: [], system: { attributes: { hp: { value: hp, max: hp, temp: 0 }, ac: { value: 15 }, pd: { value: 13 }, md: { value: 12 }, level: { value: 2 } }, details: {} },
        async update(c) { for (const [k, v] of Object.entries(c)) foundry.utils.setProperty(this, k, v); } };
      const doc = { id, uuid: `Scene.s.Token.${id}`, name, actor, x: col * 100, y: row * 100, width: 1, height: 1, disposition, hidden: false, displayName: 50, parent: scene };
      const t = { id, name, actor, document: doc, visible: true };
      doc.object = t;
      registry[doc.uuid] = doc;
      return t;
    };
    const archer = mk("arc", "Archer", 0, 0, 1, { type: "character" });
    const fighter = mk("fig", "Fighter", 5, 5, 1, { type: "character" });
    const ogre = mk("ogre", "Ogre", 6, 5, -1);
    const ghost = mk("ghost", "Ghost", 2, 0, -1, { statuses: ["invisible"] });
    Object.assign(canvas, { ready: true, scene, grid: { size: 100, type: 1 }, tokens: { placeables: [archer, fighter, ogre, ghost], get(id) { return this.placeables.find(t => t.id === id); } } });
    await game.settings.set(M, "archmageConditions_enabled", false);
    await game.settings.set(M, "archmageConditions_enabled", true);
    const cond = await import("/modules/lucd20-automations/scripts/systems/archmage/conditions.js");
    const card = await import("/modules/lucd20-automations/scripts/systems/archmage/card.js");

    // Shocked: the attack text's d20s become 2d20kl, also 2d20kh; saves too.
    out.shockText = [cond.shockText("[[d20 + 7]] vs. AC"), cond.shockText("[[2d20kh + @std]] vs. PD"), cond.shockText("[[1d20+5]] and [[d20+5]]")];
    const sword = new ItemArchmage({ name: "Sword", type: "power", system: { attack: { value: "[[d20 + 7]] vs. AC" } } });
    sword.itemActor = archer.actor;
    archer.actor.statuses = new Set(["shocked"]);
    await sword.roll();
    out.shockedRoll = window.__rolled;
    out.saveD20 = cond.d20For(archer.actor);
    archer.actor.statuses = new Set();
    await sword.roll();
    out.plainRoll = window.__rolled;

    // Stunned: asks; refused → no roll.
    window.__rolled = null;
    archer.actor.statuses = new Set(["stunned"]);
    await sword.roll();
    out.stunned = [window.__rolled, /stunned/.test(window.__asked ?? "")];
    // Hindered: a basic attack goes through as no-trigger; a power asks.
    archer.actor.statuses = new Set(["hindered"]);
    const basic = new ItemArchmage({ name: "Ranged Basic Attack", type: "power", system: { attack: { value: "[[d20+4]] vs. AC" } } });
    basic.itemActor = archer.actor;
    window.__asked = null;
    await basic.roll();
    out.hinderedBasic = [window.__rolled?.[0], window.__asked, card.takeNoTrigger("Actor.arc")];
    await basic.roll(); // no card follows (called off): the mark is gone a second later
    await new Promise(res => setTimeout(res, 1100));
    out.calledOff = card.takeNoTrigger("Actor.arc");
    window.__rolled = null;
    await sword.roll();
    out.hinderedPower = [window.__rolled, /hindered/.test(window.__asked ?? "")];
    window.__confirm = true;
    await sword.roll();
    out.hinderedAnyway = window.__rolled?.[0];
    window.__confirm = false;
    // Charmed: an attack asks; a non-attack does not.
    archer.actor.statuses = new Set(["charmed"]);
    window.__rolled = null; window.__asked = null;
    await sword.roll();
    const heal = new ItemArchmage({ name: "Rally Cry", type: "power", system: { attack: { value: "" } } });
    heal.itemActor = archer.actor;
    await heal.roll();
    out.charmed = [window.__rolled?.[0], /charmed/.test(window.__asked ?? "")];
    archer.actor.statuses = new Set();

    // Charmed ends when an enemy rolls an attack at the creature, hit or miss; an ally's or neutral attack doesn't.
    let eid = 0;
    const charm = (t, statuses = ["charmed"]) => {
      const a = t.actor;
      a.effects ??= [];
      Object.defineProperty(a, "statuses", { configurable: true, get() { return new Set(this.effects.flatMap(e => [...e.statuses])); }, set(v) { this.effects = []; Object.defineProperty(this, "statuses", { value: v, writable: true, configurable: true }); } });
      a.deleteEmbeddedDocuments = async (_t, ids) => { a.effects = a.effects.filter(e => !ids.includes(e.id)); };
      const e = { id: `e${++eid}`, active: true, statuses: new Set(statuses), async update(c) { this.statuses = new Set(c.statuses); } };
      a.effects.push(e);
      return e;
    };
    const elf = mk("elf", "Elf", 9, 9, 1), troll = mk("troll", "Troll", 9, 8, -1), sage = mk("sage", "Sage", 9, 7, 0);
    for (const t of [elf, troll, sage]) registry[t.actor.uuid] = Object.assign(t.actor, { getActiveTokens: () => [t] });
    const d20 = n => `<a class="inline-result" data-roll="${encodeURIComponent(JSON.stringify({ total: n, terms: [{ faces: 20, results: [{ result: n, active: true }] }] }))}">${n}</a>`;
    const attackAt = async (from, targets, dice = [3], label = "Attack") => {
      const m = await ChatMessage.create({ speaker: {}, content: `<div class="card-prop"><strong>${label}:</strong> ${dice.map(d20).join(" ")} vs. AC</div>`, flags: { archmage: { actor: from.actor.uuid, targets: targets.map(t => t.document.uuid) } } });
      Hooks.callAll("createChatMessage", m);
      return m;
    };
    const said = () => game.messages.filter(m => /no longer charmed/.test(m.content));
    const is = t => t.actor.statuses.has("charmed");
    charm(troll);
    await attackAt(sage, [troll]); await settle();
    await attackAt(ogre, [troll]); await settle();
    await attackAt(elf, [troll], [3], "Effect"); await settle();
    out.charmStays = [is(troll), said().length];
    await attackAt(elf, [troll]); // a miss
    charm(troll); // what the attack itself puts on
    await settle();
    out.charmEnds = [troll.actor.effects.map(e => e.id), said().length, said().at(-1)?.whisper, said().at(-1)?.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()];
    // Only the target with a roll; Retarget looks at the new target only; an effect with more keeps the rest.
    troll.actor.effects = []; charm(troll);
    const other = mk("other", "Vampire", 9, 6, -1); other.document.displayName = 0; other.document.hidden = true;
    const both = charm(other, ["charmed", "dazed"]);
    const volley = await attackAt(elf, [troll, other]); await settle();
    out.charmRolled = [is(troll), is(other)];
    charm(troll);
    volley.content = volley.content.replace(" vs.", `${d20(9)} vs.`);
    Hooks.callAll("updateChatMessage", volley, { flags: { archmage: { targets: volley.flags.archmage.targets } } }, {}, "p1"); await settle();
    out.charmRetarget = [is(troll), [...both.statuses], said().at(-1).whisper, /Vampire/.test(said().at(-1).content + said().at(-1).speaker.alias)];
    const n = said().length;
    await Promise.all([attackAt(elf, [troll]), attackAt(elf, [troll])]); await settle();
    out.charmTwice = said().length - n; // two attacks at once: said once
    charm(troll);
    await game.settings.set(M, "archmageConditions_charmedEnds", false);
    await attackAt(elf, [troll]); await settle();
    out.charmOff = is(troll);
    await game.settings.set(M, "archmageConditions_charmedEnds", true);
    game.user.isActiveGM = false;
    await attackAt(elf, [troll]); await settle();
    out.charmOtherClient = is(troll);
    game.user.isActiveGM = true;

    // Stuck: a player can't move the token.
    game.user.isGM = false;
    archer.actor.statuses = new Set(["stuck"]);
    out.stuckMove = Hooks.call("preMoveToken", archer.document, {});
    archer.actor.statuses = new Set();
    out.freeMove = Hooks.call("preMoveToken", archer.document, {});
    game.user.isGM = true;

    // Confused: a random nearby ally is named. The Ogre has none nearby; the Fighter's ally is too far.
    fighter.actor.statuses = new Set(["confused"]);
    const near = mk("near", "Cleric", 5, 7, 1, { type: "character" });
    canvas.tokens.placeables.push(near);
    await cond._test.confusedTurn({ actor: fighter.actor, token: fighter.document, tokenId: "fig" });
    ogre.actor.statuses = new Set(["confused"]);
    await cond._test.confusedTurn({ actor: ogre.actor, token: ogre.document, tokenId: "ogre" });
    out.confused = game.messages.filter(m => m.flags[M]?.archmageConfused).map(m => m.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());

    // Invisible target: the 50% roll on the attacker's client, then Apply skips the target.
    const rollHTML = (total, natural) => `<a class="inline-result" data-roll="${encodeURIComponent(JSON.stringify(natural ? { total, terms: [{ faces: 20, results: [{ result: natural, active: true }] }] } : { total, terms: [] }))}">${total}</a>`;
    const content = `<div class="card-prop"><strong>Attack:</strong> ${rollHTML(25, 18)} vs. AC</div><div class="card-prop"><strong>Hit:</strong> ${rollHTML(8)} damage</div>`;
    const atk = flagged({ id: "atk", isAuthor: true, author: { id: "p1" }, content, flags: { archmage: { actor: "Actor.arc", item: "Item.bow", targets: [ghost.document.uuid] } }, speaker: { token: "arc" } });
    game.messages.push(atk);
    window.__dice = [37];
    await cond._test.invisibleCheck(atk);
    out.invisibleFlag = atk.flags[M]?.amInvisible;
    const apply = await import("/modules/lucd20-automations/scripts/systems/archmage/apply.js");
    out.invisibleResult = apply.resolveAttack(atk).results.map(x => [x.outcome, x.damage, x.notes.join("|")]);

    // Shooting into melee: the archer rolls a natural 1 with a bow at the Ogre, engaged with the Fighter only.
    registry["Item.bow"] = { name: "Bow", type: "power", system: { range: { value: "Ranged attack" } } };
    const shot = flagged({ id: "shot", isAuthor: true, author: { id: "p1" }, speaker: { token: "arc" },
      content: `<div class="card-prop"><strong>Attack:</strong> <a class="inline-result dc-fail" data-roll="${encodeURIComponent(JSON.stringify({ total: 6, terms: [{ faces: 20, results: [{ result: 1, active: true }] }] }))}">6</a> vs. AC</div><div class="card-prop"><strong>Hit:</strong> ${rollHTML(11)} damage</div>`,
      flags: { archmage: { actor: "Actor.arc", item: "Item.bow", targets: [ogre.document.uuid] } } });
    game.messages.push(shot);
    const { executeAsGM } = await import("/modules/lucd20-automations/scripts/core/socket.js");
    await executeAsGM("archmageApply", { messageId: "shot" });
    out.friendlyFire = [fighter.actor.system.attributes.hp.value, ogre.actor.system.attributes.hp.value];
    const summary = game.messages.at(-1);
    out.summary = summary.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  assert.deepStrictEqual(errors, []);
  assert.deepStrictEqual(r.shockText, ["[[2d20kl + 7]] vs. AC", "[[2d20kl + @std]] vs. PD", "[[2d20kl+5]] and [[2d20kl+5]]"]);
  assert.deepStrictEqual(r.shockedRoll, ["Sword", "[[2d20kl + 7]] vs. AC"]);
  assert.strictEqual(r.saveD20, "2d20kl");
  assert.deepStrictEqual(r.plainRoll, ["Sword", "[[d20 + 7]] vs. AC"]);
  assert.deepStrictEqual(r.stunned, [null, true]);
  assert.deepStrictEqual(r.hinderedBasic, ["Ranged Basic Attack", null, true]);
  assert.strictEqual(r.calledOff, false);
  assert.deepStrictEqual(r.hinderedPower, [null, true]);
  assert.strictEqual(r.hinderedAnyway, "Sword");
  assert.deepStrictEqual(r.charmStays, [true, 0]);
  assert.deepStrictEqual(r.charmEnds, [["e2"], 1, [], "Charmed ends Troll was attacked by an enemy and is no longer charmed."]);
  assert.deepStrictEqual(r.charmRolled, [false, true]);
  assert.deepStrictEqual(r.charmRetarget, [true, ["dazed"], ["u1"], false]);
  assert.strictEqual(r.charmTwice, 1);
  assert.deepStrictEqual([r.charmOff, r.charmOtherClient], [true, true]);
  assert.deepStrictEqual(r.charmed, ["Rally Cry", true]);
  assert.strictEqual(r.stuckMove, false);
  assert.strictEqual(r.freeMove, true);
  assert.ok(/Fighter moves to Cleric/.test(r.confused[0]), r.confused[0]);
  assert.ok(/Ogre has no ally nearby/.test(r.confused[1]), r.confused[1]);
  assert.deepStrictEqual(r.invisibleFlag, [{ target: "Scene.s.Token.ghost", roll: 37, missed: true }]);
  assert.deepStrictEqual(r.invisibleResult, [["invisible", 0, "invisible: misses outright (d100 37)"]]);
  assert.deepStrictEqual(r.friendlyFire, [14, 20]);
  assert.ok(/Fighter hit by a friend .*6 damage .*shooting into melee at Ogre/.test(r.summary), r.summary);
  await browser.close();
  console.log("PHASE 96 CHECKS PASSED");
})().catch(e => { console.error(e); process.exit(1); });
